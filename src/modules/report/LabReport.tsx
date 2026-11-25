import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { FileDown, Printer } from 'lucide-react';
import { useApp, type ModuleId } from '../../store/app';
import { useRDKit } from '../molecule/useRDKit';
import { computeDescriptors, molSvg } from '../../lib/chem/rdkit';
import { pubchemUrl } from '../../lib/chem/pubchem';
import { SNAPSHOT_KEY } from '../lab/types';
import { Button, cx, downloadBlob } from '../../components/ui';
import { Formula } from '../../components/Formula';

type Section = 'compound' | 'spectrum' | 'apparatus' | 'process' | 'notes';
const SECTIONS: { id: Section; label: string }[] = [
  { id: 'compound', label: 'Compound' },
  { id: 'spectrum', label: 'Spectrum' },
  { id: 'apparatus', label: 'Apparatus' },
  { id: 'process', label: 'Process economics' },
  { id: 'notes', label: 'Observations' },
];

const META_KEY = 'chemlab-report-meta';
interface Meta {
  title: string;
  author: string;
  notes: string;
  include: Record<Section, boolean>;
}
const DEFAULT_META: Meta = { title: 'Lab report', author: '', notes: '', include: { compound: true, spectrum: true, apparatus: true, process: true, notes: true } };

function loadMeta(): Meta {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) ?? 'null') as Partial<Meta> | null;
    return m ? { ...DEFAULT_META, ...m, include: { ...DEFAULT_META.include, ...m.include } } : DEFAULT_META;
  } catch {
    return DEFAULT_META;
  }
}

function loadSnapshot(): { svg: string; at: number; count: number; dark?: boolean } | null {
  try {
    return JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? 'null');
  } catch {
    return null;
  }
}

const n = (v: number | undefined, d = 2) => (v === undefined || !Number.isFinite(v) ? 'n/a' : v.toFixed(d));

/** The sheet is always light, it previews the printed page. */
function H({ no, children }: { no: number; children: ReactNode }) {
  return (
    <h2 className="mt-7 mb-2.5 flex items-baseline gap-2 border-b border-neutral-300 pb-1 text-[14px] font-semibold text-neutral-900 break-after-avoid">
      <span className="font-mono text-[12px] text-neutral-400">{no}</span>
      {children}
    </h2>
  );
}

function Missing({ text, go, module }: { text: string; go: (m: ModuleId) => void; module: ModuleId }) {
  return (
    <p className="text-[12px] text-neutral-500">
      {text}{' '}
      <button className="text-cyan-700 underline underline-offset-2 print:hidden" onClick={() => go(module)}>
        Open module
      </button>
    </p>
  );
}

const th = 'border-b border-neutral-300 py-1 pr-3 text-left text-[11px] font-semibold tracking-wide text-neutral-500 uppercase';
const td = 'border-b border-neutral-200 py-1 pr-3 align-top';

export default function LabReport() {
  const molecule = useApp((s) => s.molecule);
  const spectrum = useApp((s) => s.spectrum);
  const notes = useApp((s) => s.moduleNotes);
  const setModule = useApp((s) => s.setModule);
  const { R } = useRDKit();
  const [meta, setMeta] = useState<Meta>(loadMeta);
  const [snapshot] = useState(loadSnapshot);
  const [now] = useState(() => new Date());

  useEffect(() => {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(meta));
    } catch {
      /* not persisted */
    }
  }, [meta]);

  const desc = useMemo(() => {
    if (!molecule) return null;
    if (molecule.descriptors) return molecule.descriptors;
    if (!R) return null;
    try {
      return computeDescriptors(R, molecule.smiles);
    } catch {
      return null;
    }
  }, [molecule, R]);

  const structure = useMemo(() => {
    if (!R || !molecule) return '';
    try {
      return molSvg(R, molecule.smiles, 300, 220);
    } catch {
      return '';
    }
  }, [R, molecule]);

  const inc = meta.include;
  const stamp = now.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
  let no = 0;

  const markdown = () => {
    const L: string[] = [`# ${meta.title}`, '', `${meta.author ? `${meta.author}, ` : ''}${stamp}`, ''];
    if (inc.compound && molecule) {
      L.push('## Compound', '', `| Property | Value |`, `|---|---|`, `| Name | ${molecule.name} |`, `| SMILES | \`${molecule.smiles}\` |`);
      if (desc)
        L.push(
          `| Formula | ${desc.formula} |`,
          `| Molar mass | ${n(desc.mw, 3)} g/mol |`,
          `| Exact mass | ${n(desc.exactMass, 4)} |`,
          `| logP (Crippen) | ${n(desc.logP)} |`,
          `| TPSA | ${n(desc.tpsa, 1)} Å² |`,
          `| HBD / HBA | ${desc.hbd} / ${desc.hba} |`,
          `| ESOL logS | ${n(desc.logS)} (${desc.solubilityClass}) |`,
          `| Lipinski violations | ${desc.lipinskiViolations} |`,
          `| InChIKey | ${desc.inchikey} |`,
        );
      if (molecule.cid) L.push(`| PubChem CID | ${molecule.cid} |`);
      L.push('');
    }
    if (inc.spectrum && spectrum?.peaks.length) {
      L.push(`## Spectrum`, '', `${spectrum.name} (${spectrum.kind})`, '', '| Position | Height | Area | Candidate assignment |', '|---|---|---|---|');
      spectrum.peaks.forEach((p) => L.push(`| ${p.x} | ${p.y} | ${p.area ?? ''} | ${p.assignment ?? ''} |`));
      L.push('');
    }
    if (inc.process && notes.process) L.push('## Process economics', '', ...notes.process.split('\n').map((l) => `- ${l}`), '');
    if (inc.notes && meta.notes.trim()) L.push('## Observations', '', meta.notes.trim(), '');
    L.push('---', 'Generated with ChemLab Studio. Descriptors computed with RDKit, identifiers from PubChem where shown.');
    return L.join('\n');
  };

  return (
    <div className="h-full overflow-auto bg-bg print:h-auto print:overflow-visible print:bg-white">
      {/* toolbar */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-panel/95 px-4 py-2 backdrop-blur print:hidden">
        <span className="text-[12px] text-muted">Include</span>
        {SECTIONS.map((s) => (
          <label key={s.id} className={cx('flex h-6 cursor-pointer items-center gap-1.5 rounded-full border px-2 text-[11.5px]', inc[s.id] ? 'border-accent/50 bg-accent-soft text-accent' : 'border-line text-muted')}>
            <input type="checkbox" className="sr-only" checked={inc[s.id]} onChange={(e) => setMeta({ ...meta, include: { ...inc, [s.id]: e.target.checked } })} />
            {s.label}
          </label>
        ))}
        <div className="ml-auto flex gap-2">
          <Button icon={<FileDown size={13} />} onClick={() => downloadBlob(markdown(), 'lab-report.md', 'text/markdown')}>
            Markdown
          </Button>
          <Button variant="primary" icon={<Printer size={13} />} onClick={() => window.print()}>
            Print or save PDF
          </Button>
        </div>
      </div>

      {/* sheet */}
      <article className="mx-auto my-6 w-full max-w-[210mm] bg-white px-[16mm] py-[14mm] text-[12.5px] leading-relaxed text-neutral-800 shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_8px_30px_rgba(0,0,0,0.25)] print:my-0 print:max-w-none print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-2 border-neutral-900 pb-3">
          <div className="min-w-0 flex-1">
            <input
              value={meta.title}
              onChange={(e) => setMeta({ ...meta, title: e.target.value })}
              className="w-full bg-transparent text-[22px] font-semibold tracking-tight text-neutral-900 outline-none placeholder:text-neutral-300"
              placeholder="Report title"
              aria-label="Report title"
            />
            <input
              value={meta.author}
              onChange={(e) => setMeta({ ...meta, author: e.target.value })}
              className="mt-0.5 w-full bg-transparent text-[12.5px] text-neutral-600 outline-none placeholder:text-neutral-400 print:placeholder:text-transparent"
              placeholder="Author, group, course"
              aria-label="Author"
            />
          </div>
          <div className="shrink-0 text-right font-mono text-[11px] text-neutral-500">
            <div>{stamp}</div>
            <div>ChemLab Studio</div>
          </div>
        </header>

        {inc.compound && (
          <section className="break-inside-avoid">
            <H no={++no}>Compound</H>
            {!molecule ? (
              <Missing text="No active molecule." go={setModule} module="molecule" />
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)_220px] gap-5 max-sm:grid-cols-1">
                <table className="w-full border-collapse text-[12px]">
                  <tbody>
                    {[
                      ['Name', molecule.name],
                      ['Formula', desc && <Formula f={desc.formula} />],
                      ['Molar mass', desc && `${n(desc.mw, 3)} g/mol`],
                      ['Exact mass', desc && n(desc.exactMass, 4)],
                      ['SMILES', <code className="font-mono text-[11px] break-all">{molecule.smiles}</code>],
                      ['logP (Crippen)', desc && n(desc.logP)],
                      ['TPSA', desc && `${n(desc.tpsa, 1)} Å²`],
                      ['HBD / HBA', desc && `${desc.hbd} / ${desc.hba}`],
                      ['Rotatable bonds', desc?.rotatableBonds],
                      ['ESOL logS', desc && `${n(desc.logS)} (${desc.solubilityClass})`],
                      ['Lipinski', desc && (desc.lipinskiViolations === 0 ? 'no violations' : `${desc.lipinskiViolations} violation${desc.lipinskiViolations > 1 ? 's' : ''}`)],
                      ['InChIKey', desc && <code className="font-mono text-[11px] break-all">{desc.inchikey}</code>],
                      ['PubChem', molecule.cid ? <a href={pubchemUrl(molecule.cid)} className="text-cyan-700 underline underline-offset-2">CID {molecule.cid}</a> : undefined],
                    ]
                      .filter(([, v]) => v !== undefined && v !== null && v !== '')
                      .map(([k, v]) => (
                        <tr key={String(k)}>
                          <td className={cx(td, 'w-36 text-neutral-500')}>{k}</td>
                          <td className={td}>{v}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                <figure className="self-start rounded border border-neutral-200 p-1">
                  {structure ? <div className="[&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: structure }} /> : <div className="flex h-40 items-center justify-center text-[11px] text-neutral-400">Rendering structure</div>}
                  <figcaption className="pt-1 text-center text-[10.5px] text-neutral-500">Structure rendered with RDKit</figcaption>
                </figure>
              </div>
            )}
          </section>
        )}

        {inc.spectrum && (
          <section>
            <H no={++no}>Spectrum</H>
            {!spectrum?.peaks.length ? (
              <Missing text="No processed spectrum with peaks." go={setModule} module="spectra" />
            ) : (
              <>
                <p className="mb-2 text-[12px] text-neutral-600">
                  {spectrum.name}, {spectrum.peaks.length} peaks detected after baseline correction and smoothing.
                </p>
                <table className="w-full border-collapse text-[12px]">
                  <thead>
                    <tr>
                      <th className={th}>Position</th>
                      <th className={cx(th, 'text-right')}>Height</th>
                      <th className={cx(th, 'text-right')}>Area</th>
                      <th className={th}>Candidate assignment</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono text-[11.5px]">
                    {spectrum.peaks.map((p, i) => (
                      <tr key={i} className="break-inside-avoid">
                        <td className={td}>{p.x}</td>
                        <td className={cx(td, 'text-right')}>{p.y}</td>
                        <td className={cx(td, 'text-right')}>{p.area ?? ''}</td>
                        <td className={cx(td, 'font-sans text-neutral-600')}>{p.assignment || '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-1.5 text-[10.5px] text-neutral-500">Assignments come from correlation tables and need confirmation by the analyst.</p>
              </>
            )}
          </section>
        )}

        {inc.apparatus && (
          <section className="break-inside-avoid">
            <H no={++no}>Apparatus</H>
            {!snapshot ? (
              <Missing text="No lab setup saved yet." go={setModule} module="lab" />
            ) : (
              <figure>
                <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(snapshot.svg)}`} alt="Lab setup diagram" style={snapshot.dark ? { filter: 'invert(1) hue-rotate(180deg)' } : undefined} className="mx-auto max-h-[110mm] max-w-full rounded border border-neutral-200" />
                <figcaption className="pt-1 text-center text-[10.5px] text-neutral-500">
                  Setup with {snapshot.count} items, last edited {new Date(snapshot.at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}
                </figcaption>
              </figure>
            )}
          </section>
        )}

        {inc.process && (
          <section className="break-inside-avoid">
            <H no={++no}>Process economics</H>
            {!notes.process ? (
              <Missing text="No cost scenario this session." go={setModule} module="process" />
            ) : (
              <ul className="list-disc space-y-0.5 pl-5 text-[12px]">
                {notes.process.split('\n').map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            )}
          </section>
        )}

        {inc.notes && (
          <section>
            <H no={++no}>Observations</H>
            <textarea
              value={meta.notes}
              onChange={(e) => setMeta({ ...meta, notes: e.target.value })}
              placeholder="Procedure, observations, yield, sources of error"
              className="min-h-28 w-full resize-y rounded border border-neutral-200 bg-neutral-50 p-2 text-[12.5px] text-neutral-800 outline-none placeholder:text-neutral-400 focus:border-cyan-600 print:hidden"
              aria-label="Observations"
            />
            <div className="hidden whitespace-pre-wrap print:block">{meta.notes || '–'}</div>
          </section>
        )}

        <footer className="mt-8 border-t border-neutral-300 pt-2 text-[10.5px] text-neutral-500">
          Descriptors computed in the browser with RDKit. Identifiers from PubChem where a CID is shown. ESOL after Delaney (2004). Peak assignments and cost figures are screening estimates.
        </footer>
      </article>
    </div>
  );
}
