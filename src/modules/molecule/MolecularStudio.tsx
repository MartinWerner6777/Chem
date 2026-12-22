import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Download, ExternalLink, Loader2, PenLine } from 'lucide-react';
import { useApp, type ActiveMolecule, type ModuleId } from '../../store/app';
import { useRDKit } from './useRDKit';
import { loadSmiles, lookup } from './actions';
import { SearchBar } from './SearchBar';
import { molSvg, molblock2D, canonicalSmiles, countMatches, computeDescriptors } from '../../lib/chem/rdkit';
import { FUNCTIONAL_GROUPS } from '../../lib/chem/functionalGroups';
import { pubchemUrl } from '../../lib/chem/pubchem';
import { rdkitSnippet } from '../../lib/chem/python';
import { EXAMPLE_MOLECULES } from '../../data/examples';
import { Boundary, Button, CopyButton, Dialog, Empty, Fact, Input, Loading, Menu, Section, Segmented, Suggestions, cx, downloadBlob } from '../../components/ui';
import { Formula } from '../../components/Formula';

const Sketcher = lazy(() => import('./Sketcher'));
const Viewer3D = lazy(() => import('./Viewer3D'));

type View = 'both' | '2d' | '3d' | 'draw';

export default function MolecularStudio() {
  const { R, error: rdError } = useRDKit();
  const { molecule, intent, consumeIntent, toast } = useApp();
  const [view, setView] = useState<View>(() => (window.innerWidth >= 1280 ? 'both' : '2d'));
  const [highlight, setHighlight] = useState<string | undefined>();
  const png = useRef<(() => string) | null>(null);

  useEffect(() => {
    const i = consumeIntent('smiles');
    if (i) loadSmiles(i.smiles, i.name, 'example').catch((e: Error) => toast(e.message, 'err'));
  }, [intent, consumeIntent, toast]);

  // The 3D model is not stored, so a compound from the last visit fetches it again.
  // Structures that were never on PubChem stay local.
  useEffect(() => {
    const m = useApp.getState().molecule;
    if (m && m.lookup === undefined) {
      if (m.cid || m.source === 'example') void lookup();
      else useApp.getState().patchMolecule({ lookup: 'not-asked' });
    }
  }, [molecule?.smiles]);

  useEffect(() => setHighlight(undefined), [molecule?.smiles]);

  const svg = useMemo(() => {
    if (!R || !molecule) return '';
    try {
      return molSvg(R, molecule.smiles, 560, 440, highlight);
    } catch {
      return '';
    }
  }, [R, molecule, highlight]);

  const groups = useMemo(() => {
    if (!R || !molecule) return [];
    return FUNCTIONAL_GROUPS.map((g) => {
      try {
        return { g, n: countMatches(R, molecule.smiles, g.smarts).length };
      } catch {
        return { g, n: 0 };
      }
    }).filter((x) => x.n > 0);
  }, [R, molecule]);

  const onSketch = (s: string) => {
    if (!R) return;
    try {
      const can = canonicalSmiles(R, s);
      if (can !== useApp.getState().molecule?.smiles) loadSmiles(can, undefined, 'sketch').catch((e: Error) => toast(e.message, 'err'));
    } catch {
      /* intermediate drawing states can be invalid */
    }
  };

  const formula = molecule?.descriptors?.formula ?? molecule?.pubchem?.formula;
  const mw = molecule?.descriptors?.mw ?? molecule?.pubchem?.mw;

  return (
    <div className="flex h-full flex-col overflow-y-auto lg:overflow-hidden">
      <div className="shrink-0 border-b border-line px-4 py-3 md:px-6"><SearchBar /></div>
      {rdError && <Empty title="The chemistry engine did not load" hint={rdError}><Button onClick={() => location.reload()}>Reload the page</Button></Empty>}
      {!rdError && !molecule && view !== 'draw' && (
        <Empty title="No compound yet" hint="Search above, draw a structure or begin with an example.">
          <Button variant="primary" icon={<PenLine size={16} />} onClick={() => setView('draw')}>Draw a structure</Button>
          <div className="mt-2 w-full"><div className="flex justify-center"><Suggestions label="Examples" items={EXAMPLE_MOLECULES.slice(0, 4).map((m) => ({ label: m.name, value: m.smiles }))} onPick={(s) => loadSmiles(s, undefined, 'example')} /></div></div>
        </Empty>
      )}
      {!rdError && (molecule || view === 'draw') && (
        <div className={cx('min-h-0 flex-1 lg:grid', view !== 'draw' && 'lg:grid-cols-[minmax(0,1fr)_340px]')}>
          <div className="flex min-h-0 flex-col">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 pt-5 pb-3 md:px-6">
              <div className="min-w-0">
                {molecule ? <Name molecule={molecule} /> : <h1 className="text-2xl font-semibold tracking-tight">New structure</h1>}
                {formula && <p className="text-lg text-muted"><Formula f={formula} />{mw && <span className="ml-4">{mw.toFixed(2)} g/mol</span>}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Segmented<View>
                  label="View"
                  value={view}
                  onChange={setView}
                  items={[...(window.innerWidth >= 1024 ? [{ id: 'both' as const, label: 'Both' }] : []), { id: '2d', label: '2D' }, { id: '3d', label: '3D' }, { id: 'draw', label: 'Draw' }]}
                />
                {molecule && <ExportMenu molecule={molecule} svg={svg} png={png} />}
              </div>
            </div>
            {view === 'draw' ? (
              <div className="h-[70vh] min-h-[420px] shrink-0 border-t border-line lg:h-auto lg:min-h-0 lg:flex-1 lg:shrink">
                <Boundary label="The structure editor">
                  <Suspense fallback={<Loading label="Loading the structure editor, about 7 MB on first use" />}>
                    <Sketcher smiles={molecule && molecule.source !== 'sketch' ? molecule.smiles : null} onChange={onSketch} onError={(m) => toast(m, 'err')} />
                  </Suspense>
                </Boundary>
              </div>
            ) : (
              <div className={cx('min-h-0 flex-1', view === 'both' && 'grid grid-cols-2 divide-x divide-line border-t border-line')}>
                {view !== '3d' && (
                  <div className="relative h-[46vh] min-h-72 lg:h-full">
                    {!R && <Loading label="Drawing the structure" />}
                    <div role="img" aria-label={`Structure of ${molecule?.name}`} className="mol-svg absolute inset-4 flex items-center justify-center [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
                  </div>
                )}
                {view !== '2d' && molecule && <div className="h-[56vh] min-h-80 lg:h-full lg:min-h-0"><Model molecule={molecule} png={png} /></div>}
              </div>
            )}
          </div>
          {molecule && view !== 'draw' && <Facts molecule={molecule} groups={groups} highlight={highlight} setHighlight={setHighlight} />}
        </div>
      )}
    </div>
  );
}

/** Drawn structures start with their formula as name, so the name can be changed in place. */
function Name({ molecule }: { molecule: ActiveMolecule }) {
  const [editing, setEditing] = useState(false);
  const rename = useApp((s) => s.renameMolecule);
  return (
    <div className="flex items-center gap-1">
      <h1 className="min-w-0 truncate text-2xl font-semibold tracking-tight">{molecule.name === molecule.descriptors?.formula ? <Formula f={molecule.name} /> : molecule.name}</h1>
      <Button size="icon" variant="ghost" className="h-8 w-8 text-muted" title="Rename" icon={<PenLine size={15} />} onClick={() => setEditing(true)} />
      {editing && (
        <Dialog title="Rename compound" onClose={() => setEditing(false)}>
          <form onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('name')).trim(); if (v) rename(v); setEditing(false); }}>
            <Input name="name" autoFocus defaultValue={molecule.name} aria-label="Name" />
            <div className="mt-4 flex justify-end gap-2"><Button onClick={() => setEditing(false)}>Cancel</Button><Button type="submit" variant="primary">Rename</Button></div>
          </form>
        </Dialog>
      )}
    </div>
  );
}

function Model({ molecule, png }: { molecule: ActiveMolecule; png: React.RefObject<(() => string) | null> }) {
  if (molecule.sdf3d)
    return (
      <Boundary label="The 3D view">
        <Suspense fallback={<Loading label="Loading the 3D view" />}><Viewer3D data={molecule.sdf3d} onViewer={(f) => (png.current = f)} /></Suspense>
      </Boundary>
    );
  switch (molecule.lookup) {
    case 'not-asked':
      return <Empty title="No 3D model yet" hint="PubChem can provide one if it knows this structure. This sends the structure to the NIH in the USA, so leave it out for unpublished work."><Button variant="primary" onClick={() => void lookup()}>Look up on PubChem</Button></Empty>;
    case 'failed':
      return <Empty title="PubChem cannot be reached" hint="The 3D model comes from there. Everything else works without it."><Button onClick={() => void lookup()}>Try again</Button></Empty>;
    case 'none':
    case 'found':
      return <Empty title="No 3D model available" hint={molecule.lookup === 'none' ? 'PubChem does not know this structure.' : 'PubChem has no 3D conformer for this compound. Large molecules, salts and mixtures often lack one.'} />;
    default:
      return <Loading label="Fetching the 3D model" />;
  }
}

function ExportMenu({ molecule, svg, png }: { molecule: ActiveMolecule; svg: string; png: React.RefObject<(() => string) | null> }) {
  const { R } = useRDKit();
  const toast = useApp((s) => s.toast);
  const file = (molecule.name || 'molecule').replace(/[^\w-]+/g, '_');
  const png2D = async () => {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width * 3;
    c.height = img.height * 3;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((b) => b && downloadBlob(b, `${file}-2d.png`, 'image/png'));
  };
  const png3D = async () => {
    const uri = png.current?.();
    if (!uri) return toast('Open the 3D view first', 'info');
    downloadBlob(await (await fetch(uri)).blob(), `${file}-3d.png`, 'image/png');
  };
  return (
    <Menu
      label="Export"
      icon={<Download size={16} />}
      items={[
        { label: 'Drawing', hint: 'PNG', onSelect: () => void png2D(), disabled: !svg },
        { label: 'Drawing', hint: 'SVG', onSelect: () => downloadBlob(svg, `${file}.svg`, 'image/svg+xml'), disabled: !svg },
        { label: '3D view', hint: 'PNG', onSelect: () => void png3D(), disabled: !molecule.sdf3d },
        { label: '3D structure', hint: 'SDF', onSelect: () => downloadBlob(molecule.sdf3d!, `${file}-3d.sdf`, 'chemical/x-mdl-sdfile'), disabled: !molecule.sdf3d },
        { label: '2D structure', hint: 'MOL', onSelect: () => R && downloadBlob(molblock2D(R, molecule.smiles), `${file}.mol`, 'chemical/x-mdl-molfile'), disabled: !R },
        { label: 'All data', hint: 'JSON', onSelect: () => downloadBlob(JSON.stringify({ name: molecule.name, cid: molecule.cid, smiles: molecule.smiles, descriptors: molecule.descriptors, pubchem: molecule.pubchem }, null, 2), `${file}.json`, 'application/json') },
        { label: 'RDKit script', hint: 'Python', onSelect: () => downloadBlob(rdkitSnippet([molecule.smiles]), `${file}.py`, 'text/x-python') },
      ]}
    />
  );
}

type GroupHit = { g: (typeof FUNCTIONAL_GROUPS)[number]; n: number };

function Facts({ molecule, groups, highlight, setHighlight }: { molecule: ActiveMolecule; groups: GroupHit[]; highlight?: string; setHighlight: (s?: string) => void }) {
  const { setModule, sendToStoich, sendLabel } = useApp();
  const { R } = useRDKit();
  // Descriptors of a compound restored from an older version are calculated again
  const d = useMemo(() => {
    if (molecule.descriptors || !R) return molecule.descriptors;
    try {
      return computeDescriptors(R, molecule.smiles);
    } catch {
      return undefined;
    }
  }, [R, molecule]);
  const pc = molecule.pubchem;
  const next: { label: string; run: () => void; module?: ModuleId }[] = [
    { label: 'See all properties', run: () => setModule('predict') },
    { label: 'Compare with a spectrum', run: () => setModule('spectra') },
    ...(d ? [{ label: 'Prepare a solution', run: () => sendToStoich(d.formula.replace(/\^?\d*[+-]$/, ''), d.mw) }] : []),
    { label: 'Label the apparatus with it', run: () => sendLabel(molecule.name) },
  ];
  return (
    <aside className="space-y-7 border-t border-line px-4 py-5 md:px-6 lg:overflow-y-auto lg:border-t-0 lg:border-l">
      <Section title="Key facts">
        <dl>
          <Fact label="Molar mass" value={(pc?.mw ?? d?.mw)?.toFixed(3) ?? 'unknown'} unit="g/mol" />
          {d && <Fact label="Lipophilicity, logP" value={d.logP.toFixed(2)} />}
          {d && <Fact label="Solubility in water" value={d.solubilityClass.toLowerCase()} />}
          <Fact label="Polar surface area" value={(pc?.tpsa ?? d?.tpsa)?.toFixed(1) ?? 'unknown'} unit="Å²" />
          <Fact label="H-bond donors, acceptors" value={`${pc?.hbd ?? d?.hbd ?? '?'}, ${pc?.hba ?? d?.hba ?? '?'}`} />
          {d && <Fact label="Rule of five" value={d.lipinskiViolations === 0 ? 'no violations' : `${d.lipinskiViolations} violated`} tone={d.druglike ? undefined : 'warn'} />}
        </dl>
      </Section>
      {groups.length > 0 && (
        <Section title="Functional groups" hint="Select one to mark it in the drawing">
          <ul className="divide-y divide-line">
            {groups.map(({ g, n }) => {
              const on = highlight === g.smarts;
              return (
                <li key={g.id}>
                  <button type="button" aria-pressed={on} onClick={() => setHighlight(on ? undefined : g.smarts)} className={cx('control flex min-h-9 w-full items-center justify-between text-left hover:text-accent', on && 'font-semibold text-accent')}>
                    {g.name}<span className="text-muted">{n > 1 && `${n} times`}</span>
                  </button>
                  {on && (
                    <div className="pb-2 text-sm text-muted">
                      {g.ir.map((b) => <div key={b.label} className="flex justify-between gap-3"><span>{b.label}</span><span>{b.min}–{b.max} cm⁻¹</span></div>)}
                      {g.hnmr && <div className="flex justify-between"><span>¹H NMR</span><span>{g.hnmr[0]}–{g.hnmr[1]} ppm</span></div>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      <Section title="Identifiers">
        {pc?.iupacName && <Ident label="IUPAC name" value={pc.iupacName} />}
        <Ident label="SMILES" value={molecule.smiles} mono />
        <Ident label="InChIKey" value={pc?.inchikey || d?.inchikey || ''} mono />
        <Ident label="InChI" value={pc?.inchi || d?.inchi || ''} mono />
        {molecule.cid && <a href={pubchemUrl(molecule.cid)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 font-medium text-accent hover:underline">PubChem {molecule.cid} <ExternalLink size={14} aria-hidden /></a>}
        {molecule.lookup === 'pending' && <p className="mt-2 flex items-center gap-2 text-sm text-muted"><Loader2 size={13} className="animate-spin" />Looking up on PubChem</p>}
      </Section>
      <Section title="Continue with this compound">
        <ul>{next.map((n) => <li key={n.label}><button type="button" onClick={n.run} className="control min-h-8 text-left font-medium text-accent hover:underline">{n.label}</button></li>)}</ul>
      </Section>
    </aside>
  );
}

function Ident({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  if (!value) return null;
  return (
    <div className="flex items-start justify-between gap-2 border-b border-line py-1.5 last:border-0">
      <div className="min-w-0">
        <div className="text-sm text-muted">{label}</div>
        <div className={cx('line-clamp-3 break-all', mono && 'font-mono text-sm')} title={value}>{value}</div>
      </div>
      <CopyButton text={value} title={`Copy ${label}`} />
    </div>
  );
}
