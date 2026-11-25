import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Atom, Beaker, Bot, Calculator, Download, ExternalLink, FlaskConical, History, Loader2, Sparkles } from 'lucide-react';
import { useApp } from '../../store/app';
import { useRDKit } from './useRDKit';
import { loadSmiles } from './actions';
import { SearchBar } from './SearchBar';
import { Viewer3D } from './Viewer3D';
import { molSvg, molblock2D, canonicalSmiles, countMatches } from '../../lib/chem/rdkit';
import { FUNCTIONAL_GROUPS } from '../../lib/chem/functionalGroups';
import { pubchemUrl } from '../../lib/chem/pubchem';
import { rdkitSnippet } from '../../lib/chem/python';
import { EXAMPLE_MOLECULES } from '../../data/examples';
import { Badge, Button, CopyButton, Empty, Input, Loading, Panel, Select, SoftBoundary, Stat, Tabs, cx, downloadBlob } from '../../components/ui';
import { Formula } from '../../components/Formula';

const Sketcher = lazy(() => import('./Sketcher'));

export default function MolecularStudio() {
  const { R, error: rdError } = useRDKit();
  const molecule = useApp((s) => s.molecule);
  const history = useApp((s) => s.history);
  const intent = useApp((s) => s.intent);
  const consumeIntent = useApp((s) => s.consumeIntent);
  const toast = useApp((s) => s.toast);
  const [view2d, setView2d] = useState<'editor' | 'depiction'>('editor');
  const [smilesInput, setSmilesInput] = useState('');
  const [highlight, setHighlight] = useState<string | undefined>();
  const pngRef = useRef<(() => string) | null>(null);

  // First load or intents from the command palette
  useEffect(() => {
    if (!R) return;
    const i = consumeIntent('smiles');
    if (i) {
      loadSmiles(i.smiles, i.name, 'example').catch((e) => toast(e.message, 'err'));
    } else if (!useApp.getState().molecule) {
      loadSmiles(EXAMPLE_MOLECULES[0].smiles, EXAMPLE_MOLECULES[0].name, 'example').catch(() => undefined);
    } else if (useApp.getState().molecule && useApp.getState().molecule!.sdf3d === undefined) {
      // restored from storage without 3D data
      const m = useApp.getState().molecule!;
      loadSmiles(m.smiles, m.name, m.source === 'pubchem' ? 'smiles' : (m.source as 'smiles'), true).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [R, intent]);

  useEffect(() => {
    if (molecule) setSmilesInput(molecule.smiles);
    setHighlight(undefined);
  }, [molecule?.smiles]); // eslint-disable-line react-hooks/exhaustive-deps

  const flatMol = useMemo(() => {
    if (!R || !molecule || molecule.sdf3d) return null;
    try {
      return molblock2D(R, molecule.smiles);
    } catch {
      return null;
    }
  }, [R, molecule]);

  const svg = useMemo(() => {
    if (!R || !molecule) return '';
    try {
      return molSvg(R, molecule.smiles, 520, 380, highlight);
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
      if (can === useApp.getState().molecule?.smiles) return;
      loadSmiles(can, undefined, 'sketch').catch((e) => toast(e.message, 'err'));
    } catch {
      /* intermediate drawing states can be invalid */
    }
  };

  const loading3d = molecule && molecule.sdf3d === undefined;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <SearchBar />
        <Select
          className="h-8 max-w-40"
          value=""
          onChange={(e) => {
            const ex = [...EXAMPLE_MOLECULES, ...history].find((m) => m.smiles === e.target.value);
            if (ex) loadSmiles(ex.smiles, ex.name, 'example').catch((er) => toast(er.message, 'err'));
          }}
          aria-label="Examples and history"
        >
          <option value="">Examples…</option>
          <optgroup label="Examples">
            {EXAMPLE_MOLECULES.map((m) => <option key={m.name} value={m.smiles}>{m.name}</option>)}
          </optgroup>
          {history.length > 0 && (
            <optgroup label="Recent">
              {history.filter((h) => !EXAMPLE_MOLECULES.some((e) => e.smiles === h.smiles)).map((m) => <option key={m.smiles} value={m.smiles}>{m.name}</option>)}
            </optgroup>
          )}
        </Select>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 overflow-auto p-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_310px] xl:overflow-hidden">
        <Panel
          className="min-h-[480px] xl:min-h-0"
          bodyClass="relative min-h-0 flex-1 flex flex-col"
          title={<span className="flex items-center gap-2"><Atom size={13} className="text-accent" />2D structure</span>}
          actions={<Tabs value={view2d} onChange={setView2d} items={[{ id: 'editor', label: 'Editor' }, { id: 'depiction', label: 'Depiction' }]} />}
        >
          <form
            className="flex shrink-0 items-center gap-1.5 border-b border-line px-2 py-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (smilesInput.trim()) loadSmiles(smilesInput.trim(), undefined, 'smiles').catch((er) => toast(er.message, 'err'));
            }}
          >
            <span className="font-mono text-[10.5px] text-faint">SMILES</span>
            <Input value={smilesInput} onChange={(e) => setSmilesInput(e.target.value)} className="h-6 font-mono text-[11.5px]" spellCheck={false} aria-label="SMILES" />
            <Button size="sm" type="submit">Load</Button>
            {molecule && <CopyButton text={molecule.smiles} />}
          </form>
          <div className="relative min-h-0 flex-1">
            {rdError && <Empty title="RDKit failed to load" hint={rdError} />}
            {view2d === 'editor' ? (
              <SoftBoundary label="Ketcher editor">
                <Suspense fallback={<Loading label="Loading Ketcher editor" />}>
                  <Sketcher smiles={molecule && molecule.source !== 'sketch' ? molecule.smiles : null} onChange={onSketch} onError={(m) => toast(m, 'err')} />
                </Suspense>
              </SoftBoundary>
            ) : (
              <div className="flex h-full flex-col">
                <div className="mol-svg flex min-h-0 flex-1 items-center justify-center p-2 [&_svg]:max-h-full [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />
                {groups.length > 0 && (
                  <div className="flex shrink-0 flex-wrap gap-1 border-t border-line p-2">
                    <span className="mr-1 text-[11px] text-faint">Highlight</span>
                    {groups.map(({ g, n }) => (
                      <button key={g.id} onClick={() => setHighlight(highlight === g.smarts ? undefined : g.smarts)} className={cx('rounded border px-1.5 text-[11px]', highlight === g.smarts ? 'border-accent/60 text-accent' : 'border-line text-muted hover:text-fg')}>
                        {g.name} {n > 1 && <span className="text-faint">×{n}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </Panel>

        <Panel
          className="min-h-[420px] xl:min-h-0"
          bodyClass="min-h-0 flex-1"
          title={<span className="flex items-center gap-2"><Beaker size={13} className="text-accent" />3D viewer {molecule?.sdf3d && <Badge tone="ok">PubChem conformer</Badge>}{loading3d && <Loader2 size={12} className="animate-spin text-faint" />}</span>}
        >
          <Viewer3D data={molecule?.sdf3d ?? flatMol} format={molecule?.sdf3d ? 'sdf' : 'mol'} flat={!molecule?.sdf3d && !!flatMol && molecule?.sdf3d === null} onViewer={(f) => (pngRef.current = f)} />
        </Panel>

        <PropertiesPanel svg={svg} pngRef={pngRef} groups={groups} />
      </div>
    </div>
  );
}

function PropertiesPanel({ svg, pngRef, groups }: { svg: string; pngRef: React.MutableRefObject<(() => string) | null>; groups: { g: (typeof FUNCTIONAL_GROUPS)[number]; n: number }[] }) {
  const { molecule, setModule, sendToStoich, sendLabel, setAi, toast } = useApp();
  const { R } = useRDKit();
  const [tab, setTab] = useState<'props' | 'groups' | 'export'>('props');
  if (!molecule) return <Panel title="Properties"><Empty icon={<History size={20} />} title="No molecule" hint="Search PubChem, load an example, or start drawing." /></Panel>;
  const d = molecule.descriptors;
  const pc = molecule.pubchem;
  const fname = (molecule.name || 'molecule').replace(/[^\w-]+/g, '_');

  const exportSdf = () => {
    const data = molecule.sdf3d ?? (R ? molblock2D(R, molecule.smiles) + '\n$$$$\n' : '');
    downloadBlob(data, `${fname}.sdf`, 'chemical/x-mdl-sdfile');
  };
  const exportMol = () => R && downloadBlob(molblock2D(R, molecule.smiles), `${fname}.mol`, 'chemical/x-mdl-molfile');
  const exportSvg = () => downloadBlob(svg, `${fname}.svg`, 'image/svg+xml');
  const exportPng2D = async () => {
    const img = new Image();
    const text = svg.replace(/<rect[^>]*style='opacity:1.0;fill:#FFFFFF[^>]*><\/rect>/, '');
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(text)));
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width * 3;
    c.height = img.height * 3;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((b) => b && downloadBlob(b, `${fname}-2d.png`, 'image/png'));
  };
  const exportPng3D = () => {
    const uri = pngRef.current?.();
    if (!uri) return toast('3D viewer not ready', 'err');
    const a = document.createElement('a');
    a.href = uri;
    a.download = `${fname}-3d.png`;
    a.click();
  };

  return (
    <Panel
      className="min-h-[420px] xl:min-h-0"
      bodyClass="min-h-0 flex-1 overflow-y-auto p-3"
      title={
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">{molecule.name}</span>
        </span>
      }
      actions={<Tabs value={tab} onChange={setTab} items={[{ id: 'props', label: 'Data' }, { id: 'groups', label: 'Groups' }, { id: 'export', label: 'Export' }]} />}
    >
      {tab === 'props' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[17px]">{d ? <Formula f={d.formula} /> : pc ? <Formula f={pc.formula} /> : null}</span>
            {molecule.cid && (
              <a href={pubchemUrl(molecule.cid)} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-mono text-[11px] text-accent hover:underline">
                CID {molecule.cid} <ExternalLink size={11} />
              </a>
            )}
          </div>
          {pc?.iupacName && <div className="text-[11.5px] break-words text-muted">{pc.iupacName}</div>}
          <div>
            <div className="mb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase">Physicochemical</div>
            <Stat label="Molecular weight" value={(pc?.mw ?? d?.mw)?.toFixed(3) ?? '–'} unit="g/mol" />
            <Stat label="Exact mass" value={(pc?.exactMass ?? d?.exactMass)?.toFixed(5) ?? '–'} unit="Da" />
            {pc?.xlogp !== undefined && <Stat label="XLogP3 (PubChem)" value={pc.xlogp.toFixed(1)} />}
            {d && <Stat label="Crippen logP (RDKit)" value={d.logP.toFixed(2)} />}
            <Stat label="TPSA" value={(pc?.tpsa ?? d?.tpsa)?.toFixed(1) ?? '–'} unit="Å²" />
            <Stat label="H-bond donors" value={pc?.hbd ?? d?.hbd ?? '–'} />
            <Stat label="H-bond acceptors" value={pc?.hba ?? d?.hba ?? '–'} />
            <Stat label="Rotatable bonds" value={pc?.rotatable ?? d?.rotatableBonds ?? '–'} />
            {pc?.complexity !== undefined && <Stat label="Complexity" value={pc.complexity} />}
            {d && <Stat label="ESOL log S" value={d.logS.toFixed(2)} unit="mol/L" />}
            {d && <Stat label="Lipinski" value={d.lipinskiViolations === 0 ? 'pass' : `${d.lipinskiViolations} violation${d.lipinskiViolations > 1 ? 's' : ''}`} tone={d.druglike ? 'ok' : 'err'} />}
          </div>
          <div>
            <div className="mb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase">Identifiers</div>
            <Ident label="SMILES" value={molecule.smiles} />
            {pc?.smiles && pc.smiles !== molecule.smiles && <Ident label="PubChem SMILES" value={pc.smiles} />}
            <Ident label="InChIKey" value={pc?.inchikey || d?.inchikey || ''} />
            <Ident label="InChI" value={pc?.inchi || d?.inchi || ''} />
          </div>
          <div>
            <div className="mb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase">Send to</div>
            <div className="grid grid-cols-2 gap-1">
              <Button size="sm" icon={<Sparkles size={12} />} onClick={() => setModule('predict')}>PyMolPredict</Button>
              <Button size="sm" icon={<Calculator size={12} />} onClick={() => d && sendToStoich(d.formula.replace(/[+-]\d*$/, ''), d.mw)}>Stoichiometry</Button>
              <Button size="sm" icon={<FlaskConical size={12} />} onClick={() => { sendLabel(molecule.name); toast(`Label “${molecule.name}” added to Lab Designer`, 'ok'); }}>Lab label</Button>
              <Button size="sm" icon={<Bot size={12} />} onClick={() => setAi(true)}>Ask assistant</Button>
            </div>
          </div>
          <p className="text-[11px] text-faint">Source {molecule.source === 'pubchem' ? 'PubChem' : molecule.source}. Descriptors computed locally with RDKit {molecule.cid ? 'and cross-checked against PubChem' : ''}.</p>
        </div>
      )}
      {tab === 'groups' && (
        <div className="space-y-2">
          {groups.length === 0 && <p className="text-muted">No functional groups from the library matched.</p>}
          {groups.map(({ g, n }) => (
            <div key={g.id} className="rounded-md border border-line p-2">
              <div className="flex items-center justify-between">
                <span className="font-medium">{g.name}</span>
                <Badge>×{n}</Badge>
              </div>
              <div className="mt-1 space-y-0.5">
                {g.ir.map((b, i) => (
                  <div key={i} className="flex justify-between text-[11.5px]">
                    <span className="text-muted">{b.label}</span>
                    <span className="tabular font-mono">{b.min}–{b.max} cm⁻¹</span>
                  </div>
                ))}
                {g.hnmr && <div className="flex justify-between text-[11.5px]"><span className="text-muted">¹H NMR</span><span className="tabular font-mono">{g.hnmr[0]}–{g.hnmr[1]} ppm</span></div>}
              </div>
              <div className="mt-1 truncate font-mono text-[10.5px] text-faint" title={g.smarts}>{g.smarts}</div>
            </div>
          ))}
          {groups.length > 0 && <p className="text-[11px] text-faint">These bands are overlaid in SpectraMatch when this molecule is active.</p>}
        </div>
      )}
      {tab === 'export' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1">
            <Button size="sm" icon={<Download size={12} />} onClick={exportPng2D}>PNG 2D</Button>
            <Button size="sm" icon={<Download size={12} />} onClick={exportSvg}>SVG 2D</Button>
            <Button size="sm" icon={<Download size={12} />} onClick={exportPng3D}>PNG 3D</Button>
            <Button size="sm" icon={<Download size={12} />} onClick={exportSdf}>SDF {molecule.sdf3d ? '3D' : '2D'}</Button>
            <Button size="sm" icon={<Download size={12} />} onClick={exportMol}>MOL</Button>
            <Button size="sm" icon={<Download size={12} />} onClick={() => downloadBlob(JSON.stringify({ name: molecule.name, cid: molecule.cid, smiles: molecule.smiles, descriptors: d, pubchem: pc }, null, 2), `${fname}.json`, 'application/json')}>JSON</Button>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10.5px] font-semibold tracking-wider text-faint uppercase">Python / RDKit</span>
              <CopyButton text={rdkitSnippet([molecule.smiles])} label="Copy" />
            </div>
            <pre className="max-h-72 overflow-auto rounded-md border border-line bg-bg p-2 font-mono text-[10.5px] leading-relaxed text-muted">{rdkitSnippet([molecule.smiles])}</pre>
          </div>
        </div>
      )}
    </Panel>
  );
}

function Ident({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="group border-b border-line/70 py-1.5 last:border-0">
      <div className="flex items-center justify-between">
        <span className="text-muted">{label}</span>
        <CopyButton text={value} />
      </div>
      <div className="font-mono text-[11px] break-all text-fg">{value}</div>
    </div>
  );
}
