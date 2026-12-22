import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download, Printer } from 'lucide-react';
import { useApp, type ModuleId } from '../../store/app';
import { useRDKit } from '../molecule/useRDKit';
import { computeDescriptors, molSvg } from '../../lib/chem/rdkit';
import { pubchemUrl } from '../../lib/chem/pubchem';
import { LAB_SNAPSHOT, REPORT_META } from '../../lib/workspace';
import { Button, Checkbox, Menu, Page, Section, cx, downloadBlob } from '../../components/ui';
import { Formula } from '../../components/Formula';

type Part = 'compound' | 'spectrum' | 'apparatus' | 'process' | 'notes';
const SECTIONS: { id: Part; label: string }[] = [
  { id: 'compound', label: 'Compound' },
  { id: 'spectrum', label: 'Spectrum' },
  { id: 'apparatus', label: 'Apparatus' },
  { id: 'process', label: 'Process cost' },
  { id: 'notes', label: 'Observations' },
];

interface Meta {
  title: string;
  author: string;
  notes: string;
  include: Record<Part, boolean>;
}
const DEFAULT_META: Meta = { title: 'Lab report', author: '', notes: '', include: { compound: true, spectrum: true, apparatus: true, process: true, notes: true } };

function loadMeta(): Meta {
  try {
    const m = JSON.parse(localStorage.getItem(REPORT_META) ?? 'null') as Partial<Meta> | null;
    return m ? { ...DEFAULT_META, ...m, include: { ...DEFAULT_META.include, ...m.include } } : DEFAULT_META;
  } catch {
    return DEFAULT_META;
  }
}

function loadSnapshot(): { svg: string; at: number; count: number; dark?: boolean } | null {
  try {
    return JSON.parse(localStorage.getItem(LAB_SNAPSHOT) ?? 'null');
  } catch {
    return null;
  }
}

const n = (v: number | undefined, d = 2) => (v === undefined || !Number.isFinite(v) ? 'n/a' : v.toFixed(d));

/** The sheet is always light because it previews the printed page. */
const H = ({ children }: { children: ReactNode }) => <h2 className="mt-8 mb-2 text-lg font-semibold text-neutral-900 break-after-avoid">{children}</h2>;

const Missing = ({ text, module, label }: { text: string; module: ModuleId; label: string }) => (
  <p className="rounded-md bg-neutral-100 px-3 py-2 text-neutral-600 print:hidden">
    {text}{' '}
    <button type="button" className="font-medium text-[#12406e] underline underline-offset-4" onClick={() => useApp.getState().setModule(module)}>{label}</button>
  </p>
);

const th = 'border-b border-neutral-400 py-1.5 pr-4 text-left font-medium text-neutral-900';
const td = 'border-b border-neutral-200 py-1 pr-4 align-top';

export default function LabReport() {
  const molecule = useApp((s) => s.molecule);
  const spectrum = useApp((s) => s.spectrum);
  const notes = useApp((s) => s.moduleNotes);
  const { R } = useRDKit();
  const [meta, setMeta] = useState<Meta>(loadMeta);
  const saved = useRef(meta);
  const [snapshot] = useState(loadSnapshot);
  const [now] = useState(() => new Date());

  useEffect(() => {
    if (meta === saved.current) return; // reading is not editing
    try {
      localStorage.setItem(REPORT_META, JSON.stringify(meta));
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
      L.push(`## Spectrum`, '', `${spectrum.name} (${spectrum.kind})`, '', '| Position | Height | Area | Suggested assignment |', '|---|---|---|---|');
      spectrum.peaks.forEach((p) => L.push(`| ${p.x} | ${p.y} | ${p.area ?? ''} | ${p.assignment ?? ''} |`));
      L.push('');
    }
    if (inc.process && notes.process) L.push('## Process cost', '', ...notes.process.split('\n').map((l) => `- ${l}`), '');
    if (inc.notes && meta.notes.trim()) L.push('## Observations', '', meta.notes.trim(), '');
    L.push('---', 'Written with CHEMLAB X. Properties calculated with RDKit, identifiers from PubChem where shown.');
    return L.join('\n');
  };

  const has: Record<Part, boolean> = { compound: !!molecule, spectrum: !!spectrum?.peaks.length, apparatus: !!snapshot, process: !!notes.process, notes: !!meta.notes.trim() };
  const file = meta.title.trim().replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'report';

  return (
    <Page
      title="Report"
      meta={<span className="max-sm:hidden">Collected from the other pages. Title, names and observations can be edited on the sheet.</span>}
      actions={
        <>
          <Menu label="Export" icon={<Download size={16} />} items={[{ label: 'Text file', hint: 'Markdown', onSelect: () => downloadBlob(markdown(), `${file}.md`, 'text/markdown') }]} />
          <Button variant="primary" icon={<Printer size={16} />} onClick={() => window.print()}>Print or save as PDF</Button>
        </>
      }
    >
      <div className="min-h-full bg-sunken lg:grid lg:grid-cols-[minmax(0,1fr)_248px] print:block print:bg-white">
        <aside className="border-b border-line bg-panel px-4 py-4 md:px-6 lg:order-2 lg:border-b-0 lg:border-l lg:px-5 lg:py-6 print:hidden">
          <Section title="Contents">
            <div className="flex flex-wrap gap-x-6 lg:flex-col">
              {SECTIONS.map((s) => (
                <Checkbox key={s.id} checked={inc[s.id]} onChange={(on) => setMeta({ ...meta, include: { ...inc, [s.id]: on } })}>
                  {s.label}{!has[s.id] && <span className="text-sm text-muted">empty</span>}
                </Checkbox>
              ))}
            </div>
          </Section>
        </aside>

        <div className="min-w-0 md:p-6 lg:order-1 lg:p-8 print:p-0">
          <article className="mx-auto w-full max-w-[210mm] border-line bg-white px-5 py-8 text-neutral-800 md:border md:px-[16mm] md:py-[16mm] print:max-w-none print:border-0 print:p-0">
            <header className="border-b-2 border-neutral-900 pb-3">
              <input value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} className="-mx-1.5 w-[calc(100%+12px)] rounded-sm bg-transparent px-1.5 text-2xl! font-semibold tracking-tight text-neutral-900 placeholder:text-neutral-500 hover:bg-neutral-100 print:hover:bg-transparent" placeholder="Title of the report" aria-label="Title of the report" />
              <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-6">
                <input value={meta.author} onChange={(e) => setMeta({ ...meta, author: e.target.value })} className="-mx-1.5 min-w-40 flex-1 rounded-sm bg-transparent px-1.5 placeholder:text-neutral-500 hover:bg-neutral-100 print:placeholder:text-transparent" placeholder="Names, group, course" aria-label="Names, group, course" />
                <span className="text-neutral-600">{stamp}</span>
              </div>
            </header>

            {inc.compound && (
              <section className="break-inside-avoid">
                <H>Compound</H>
                {!molecule ? (
                  <Missing text="No compound chosen." module="molecule" label="Find one" />
                ) : (
                  <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_200px] print:grid-cols-[minmax(0,1fr)_200px]">
                    <table className="w-full border-collapse">
                      <tbody>
                        {([
                          ['Name', molecule.name],
                          ['Formula', desc && <Formula f={desc.formula} />],
                          ['Molar mass', desc && `${n(desc.mw, 3)} g/mol`],
                          ['Lipophilicity, logP', desc && n(desc.logP)],
                          ['Polar surface area', desc && `${n(desc.tpsa, 1)} Å²`],
                          ['Solubility, log S', desc && `${n(desc.logS)}, ${desc.solubilityClass.toLowerCase()}`],
                          ['SMILES', <span className="break-all">{molecule.smiles}</span>],
                          ['InChIKey', desc && <span className="break-all">{desc.inchikey}</span>],
                          ['PubChem', molecule.cid ? <a href={pubchemUrl(molecule.cid)} className="text-[#12406e] underline underline-offset-4">CID {molecule.cid}</a> : undefined],
                        ] as [string, ReactNode][])
                          .filter(([, v]) => v !== undefined && v !== null && v !== '')
                          .map(([k, v]) => (
                            <tr key={k}>
                              <td className={cx(td, 'w-40 text-neutral-600')}>{k}</td>
                              <td className={td}>{v}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                    {structure && <div className="mx-auto w-full max-w-60 self-start [&_svg]:h-auto [&_svg]:w-full" role="img" aria-label={`Structure of ${molecule.name}`} dangerouslySetInnerHTML={{ __html: structure }} />}
                  </div>
                )}
              </section>
            )}

            {inc.apparatus && (
              <section className="break-inside-avoid">
                <H>Apparatus</H>
                {!snapshot ? (
                  <Missing text="No setup drawn yet." module="lab" label="Draw one" />
                ) : (
                  <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(snapshot.svg)}`} alt={`Drawing of the setup with ${snapshot.count} items`} style={snapshot.dark ? { filter: 'invert(1) hue-rotate(180deg)' } : undefined} className="mx-auto max-h-[110mm] max-w-full" />
                )}
              </section>
            )}

            {inc.spectrum && (
              <section>
                <H>Spectrum</H>
                {!spectrum?.peaks.length ? (
                  <Missing text="No measurement with peaks opened yet." module="spectra" label="Open Spectra" />
                ) : (
                  <>
                    <p className="mb-2">{spectrum.name}, {spectrum.peaks.length} {spectrum.peaks.length === 1 ? 'peak' : 'peaks'}.</p>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse">
                        <thead>
                          <tr>
                            <th className={th}>Position</th>
                            <th className={cx(th, 'text-right')}>Height</th>
                            <th className={cx(th, 'text-right')}>Area</th>
                            {spectrum.peaks.some((p) => p.assignment) && <th className={th}>Suggested assignment</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {spectrum.peaks.map((p, i) => (
                            <tr key={i} className="break-inside-avoid">
                              <td className={td}>{p.x}</td>
                              <td className={cx(td, 'text-right')}>{p.y}</td>
                              <td className={cx(td, 'text-right')}>{p.area ?? ''}</td>
                              {spectrum.peaks.some((q) => q.assignment) && <td className={td}>{p.assignment || 'none'}</td>}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-2 text-sm text-neutral-600">Assignments come from correlation tables and have to be confirmed.</p>
                  </>
                )}
              </section>
            )}

            {inc.process && (
              <section className="break-inside-avoid">
                <H>Process cost</H>
                {!notes.process ? (
                  <Missing text="No cost scenario opened yet." module="process" label="Open Process cost" />
                ) : (
                  <ul className="list-disc space-y-1 pl-5">{notes.process.split('\n').map((l) => <li key={l}>{l}</li>)}</ul>
                )}
              </section>
            )}

            {inc.notes && (
              <section>
                <H>Observations</H>
                <textarea value={meta.notes} onChange={(e) => setMeta({ ...meta, notes: e.target.value })} placeholder="Procedure, observations, yield, sources of error" className="field-sizing-content min-h-32 w-full resize-y rounded-md border border-neutral-400 bg-white p-3 text-base placeholder:text-neutral-500 print:hidden" aria-label="Observations" />
                <div className="hidden whitespace-pre-wrap print:block">{meta.notes}</div>
              </section>
            )}

            <footer className="mt-10 border-t border-neutral-300 pt-2 text-sm text-neutral-600">
              Properties calculated with RDKit, solubility after Delaney 2004. Assignments and cost figures are estimates.
            </footer>
          </article>
        </div>
      </div>
    </Page>
  );
}
