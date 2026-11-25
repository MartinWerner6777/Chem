import { useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, BookOpen, Download, FlaskConical, ListChecks, Play, Sparkles } from 'lucide-react';
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, CartesianGrid, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis, ReferenceArea } from 'recharts';
import { useApp } from '../../store/app';
import { useRDKit } from '../molecule/useRDKit';
import { computeDescriptors, molSvg, type Descriptors } from '../../lib/chem/rdkit';
import { ESOL_COEFFS, lipinski } from '../../lib/chem/esol';
import { descriptorsToCsv, rdkitSnippet, DESCRIPTOR_COLUMNS } from '../../lib/chem/python';
import { EXAMPLE_MOLECULES } from '../../data/examples';
import { Badge, Button, CopyButton, Empty, ErrorNote, Field, Input, Loading, Panel, Stat, Tabs, cx, downloadBlob } from '../../components/ui';
import { Formula } from '../../components/Formula';

type Tab = 'single' | 'batch' | 'model';

export default function PyMolPredict() {
  const [tab, setTab] = useState<Tab>('single');
  const { R, error } = useRDKit();
  if (error) return <Empty title="RDKit failed to load" hint={error} />;
  if (!R) return <Loading label="Loading RDKit WebAssembly" />;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            { id: 'single', label: 'Single molecule', icon: <Sparkles size={12} /> },
            { id: 'batch', label: 'Batch screening', icon: <ListChecks size={12} /> },
            { id: 'model', label: 'Model card', icon: <BookOpen size={12} /> },
          ]}
        />
        <span className="ml-auto text-[11.5px] text-faint">RDKit {R.version()} · runs locally in WebAssembly</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {tab === 'single' && <Single />}
        {tab === 'batch' && <Batch />}
        {tab === 'model' && <ModelCard />}
      </div>
    </div>
  );
}

function Single() {
  const { R } = useRDKit();
  const molecule = useApp((s) => s.molecule);
  const [smiles, setSmiles] = useState(molecule?.smiles ?? EXAMPLE_MOLECULES[2].smiles);
  const [name, setName] = useState(molecule?.name ?? EXAMPLE_MOLECULES[2].name);
  useEffect(() => {
    if (molecule) {
      setSmiles(molecule.smiles);
      setName(molecule.name);
    }
  }, [molecule]);
  const { d, err } = useMemo(() => {
    try {
      return { d: computeDescriptors(R!, smiles), err: null };
    } catch (e) {
      return { d: null, err: (e as Error).message };
    }
  }, [R, smiles]);
  const svg = useMemo(() => (d ? molSvg(R!, d.smiles, 300, 200) : ''), [R, d]);

  return (
    <div className="grid gap-3 xl:grid-cols-[340px_minmax(0,1fr)_minmax(0,1fr)]">
      <Panel title="Input">
        <Field label="SMILES">
          <Input value={smiles} onChange={(e) => setSmiles(e.target.value)} className="font-mono" spellCheck={false} />
        </Field>
        <div className="mt-2 flex flex-wrap gap-1">
          {EXAMPLE_MOLECULES.slice(0, 6).map((m) => (
            <button key={m.name} onClick={() => { setSmiles(m.smiles); setName(m.name); }} className="rounded border border-line px-1.5 text-[11px] text-muted hover:text-fg">{m.name}</button>
          ))}
        </div>
        {err && <div className="mt-2"><ErrorNote>{err}</ErrorNote></div>}
        {d && (
          <>
            <div className="mol-svg mt-3 flex justify-center rounded-md border border-line bg-bg [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />
            <div className="mt-2 flex items-center justify-between">
              <span className="font-medium">{name}</span>
              <span className="text-[15px]"><Formula f={d.formula} /></span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-1">
              <Button size="sm" icon={<Download size={12} />} onClick={() => downloadBlob(JSON.stringify({ name, ...d }, null, 2), `${name || 'features'}.json`, 'application/json')}>Features JSON</Button>
              <Button size="sm" icon={<Download size={12} />} onClick={() => downloadBlob(descriptorsToCsv([{ ...d, name }]), `${name || 'features'}.csv`, 'text/csv')}>Features CSV</Button>
            </div>
          </>
        )}
      </Panel>
      {d && <DescriptorPanel d={d} />}
      {d && <InsightPanel d={d} />}
    </div>
  );
}

function DescriptorPanel({ d }: { d: Descriptors }) {
  const lip = lipinski({ mw: d.mw, logP: d.logP, hbd: d.hbd, hba: d.hba });
  return (
    <Panel title="Descriptors" actions={<Badge tone={d.druglike ? 'ok' : 'err'}>{d.druglike ? 'Drug-like' : 'Not drug-like'}</Badge>}>
      <Stat label="Molecular weight" value={d.mw.toFixed(3)} unit="g/mol" />
      <Stat label="Exact mass" value={d.exactMass.toFixed(5)} unit="Da" />
      <Stat label="logP (Wildman–Crippen)" value={d.logP.toFixed(3)} />
      <Stat label="Molar refractivity" value={d.mr.toFixed(2)} />
      <Stat label="TPSA (Ertl)" value={d.tpsa.toFixed(2)} unit="Å²" />
      <Stat label="H-bond donors / acceptors" value={`${d.hbd} / ${d.hba}`} />
      <Stat label="Rotatable bonds" value={d.rotatableBonds} />
      <Stat label="Heavy atoms / aromatic" value={`${d.heavyAtoms} / ${d.aromaticAtoms}`} />
      <Stat label="Rings / aromatic rings" value={`${d.rings} / ${d.aromaticRings}`} />
      <Stat label="Fraction sp³ carbon" value={d.fsp3.toFixed(3)} />
      <Stat label="Stereocenters" value={d.stereocenters} />
      <div className="mt-3 mb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase">Lipinski rule of five</div>
      {lip.rules.map((r) => (
        <div key={r.rule} className="flex items-center justify-between py-1">
          <span className="text-muted">{r.rule}</span>
          <span className={cx('tabular font-mono', r.pass ? 'text-ok' : 'text-err')}>{Number.isInteger(r.value) ? r.value : r.value.toFixed(2)} {r.pass ? '✓' : '✗'}</span>
        </div>
      ))}
      <div className="flex items-center justify-between py-1">
        <span className="text-muted">Veber (TPSA ≤ 140, RB ≤ 10)</span>
        <span className={cx('font-mono', d.veberPass ? 'text-ok' : 'text-err')}>{d.veberPass ? 'pass ✓' : 'fail ✗'}</span>
      </div>
    </Panel>
  );
}

/** Bioavailability radar ranges after Daina et al., SwissADME (Sci. Rep. 2017). */
const RADAR = [
  { axis: 'LIPO', label: 'logP', get: (d: Descriptors) => d.logP, lo: -0.7, hi: 5, min: -3, max: 8 },
  { axis: 'SIZE', label: 'MW', get: (d: Descriptors) => d.mw, lo: 150, hi: 500, min: 0, max: 800 },
  { axis: 'POLAR', label: 'TPSA', get: (d: Descriptors) => d.tpsa, lo: 20, hi: 130, min: 0, max: 200 },
  { axis: 'INSOLU', label: 'log S', get: (d: Descriptors) => -d.logS, lo: 0, hi: 6, min: -2, max: 10 },
  { axis: 'INSATU', label: 'Fsp³', get: (d: Descriptors) => 1 - d.fsp3, lo: 0, hi: 0.75, min: 0, max: 1 },
  { axis: 'FLEX', label: 'RB', get: (d: Descriptors) => d.rotatableBonds, lo: 0, hi: 9, min: 0, max: 15 },
];

function InsightPanel({ d }: { d: Descriptors }) {
  const norm = (v: number, min: number, max: number) => Math.max(0, Math.min(1, (v - min) / (max - min)));
  const data = RADAR.map((r) => ({ axis: r.axis, value: norm(r.get(d), r.min, r.max), lo: norm(r.lo, r.min, r.max), hi: norm(r.hi, r.min, r.max), raw: r.get(d), inRange: r.get(d) >= r.lo && r.get(d) <= r.hi }));
  const terms = [
    { label: 'Intercept', v: ESOL_COEFFS.intercept },
    { label: `−0.63 × logP (${d.logP.toFixed(2)})`, v: ESOL_COEFFS.logP * d.logP },
    { label: `−0.0062 × MW (${d.mw.toFixed(1)})`, v: ESOL_COEFFS.mw * d.mw },
    { label: `+0.066 × RB (${d.rotatableBonds})`, v: ESOL_COEFFS.rb * d.rotatableBonds },
    { label: `−0.74 × AP (${d.aromaticProportion.toFixed(2)})`, v: ESOL_COEFFS.ap * d.aromaticProportion },
  ];
  const maxAbs = Math.max(...terms.map((t) => Math.abs(t.v)), 0.5);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Panel title="Aqueous solubility (ESOL)" actions={<Badge tone="accent">{d.solubilityClass}</Badge>}>
        <div className="flex items-baseline gap-2">
          <span className="tabular font-mono text-[24px] text-accent">{d.logS.toFixed(2)}</span>
          <span className="text-muted">log S (mol/L)</span>
          <span className="ml-auto tabular font-mono text-[12px] text-muted">≈ {fmtSol(d.solubilityMgMl)} mg/mL</span>
        </div>
        <div className="mt-3 space-y-1">
          {terms.map((t) => (
            <div key={t.label} className="grid grid-cols-[minmax(0,1fr)_120px_52px] items-center gap-2 text-[11.5px]">
              <span className="truncate font-mono text-muted">{t.label}</span>
              <div className="relative h-3">
                <div className="absolute top-0 bottom-0 left-1/2 w-px bg-line-strong" />
                <div className={cx('absolute top-0.5 bottom-0.5 rounded-sm', t.v >= 0 ? 'bg-accent' : 'bg-accent-2')} style={t.v >= 0 ? { left: '50%', width: `${(t.v / maxAbs) * 50}%` } : { right: '50%', width: `${(-t.v / maxAbs) * 50}%` }} />
              </div>
              <span className="tabular text-right font-mono">{t.v >= 0 ? '+' : ''}{t.v.toFixed(3)}</span>
            </div>
          ))}
          <div className="grid grid-cols-[minmax(0,1fr)_120px_52px] gap-2 border-t border-line pt-1 text-[12px]">
            <span className="font-medium">log S</span>
            <span />
            <span className="tabular text-right font-mono text-accent">{d.logS.toFixed(3)}</span>
          </div>
        </div>
      </Panel>
      <Panel title="Bioavailability radar" actions={<span className="text-[11px] text-faint">shaded band is the optimal range</span>}>
        <div className="h-[230px]">
          <ResponsiveContainer>
            <RadarChart data={data} outerRadius="72%">
              <PolarGrid stroke="var(--c-border-strong)" />
              <PolarAngleAxis dataKey="axis" tick={{ fill: 'var(--c-muted)', fontSize: 11 }} />
              <PolarRadiusAxis domain={[0, 1]} tick={false} axisLine={false} />
              <Radar dataKey="hi" stroke="none" fill="var(--c-ok)" fillOpacity={0.12} isAnimationActive={false} />
              <Radar dataKey="value" stroke="var(--c-accent)" strokeWidth={2} fill="var(--c-accent)" fillOpacity={0.18} dot={{ r: 3, fill: 'var(--c-accent)' }} isAnimationActive={false} />
              <Tooltip content={({ payload }) => {
                const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
                if (!p) return null;
                const r = RADAR.find((x) => x.axis === p.axis)!;
                return <div className="rounded border border-line-strong bg-panel px-2 py-1 text-[11.5px]"><b>{p.axis}</b> {r.label} {p.raw.toFixed(2)} · optimal {r.lo}–{r.hi} {p.inRange ? '✓' : '✗'}</div>;
              }} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
        <div className="grid grid-cols-3 gap-1 text-[11px]">
          {data.map((x) => (
            <span key={x.axis} className={x.inRange ? 'text-ok' : 'text-warn'}>{x.inRange ? '✓' : '!'} {x.axis}</span>
          ))}
        </div>
      </Panel>
      <Panel title="Python / PyTorch export" actions={<CopyButton text={rdkitSnippet([d.smiles])} label="Copy" />}>
        <pre className="max-h-48 overflow-auto font-mono text-[10.5px] leading-relaxed text-muted">{rdkitSnippet([d.smiles])}</pre>
      </Panel>
    </div>
  );
}

const fmtSol = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(2) : v.toExponential(2));

const BATCH_DEFAULT = `CC(=O)OC1=CC=CC=C1C(=O)O aspirin
CC(C)CC1=CC=C(C=C1)C(C)C(=O)O ibuprofen
CN1C=NC2=C1C(=O)N(C(=O)N2C)C caffeine
CC(=O)NC1=CC=C(C=C1)O paracetamol
CC12CCC3C(C1CCC2O)CCC4=CC(=O)CCC34C testosterone
CN1CCC23C4C1CC5=C2C(=C(C=C5)O)OC3C(C=C4)O morphine
CC1(C(N2C(S1)C(C2=O)NC(=O)CC3=CC=CC=C3)C(=O)O)C penicillin_G
CCCCCCCCCCCCCCCCCC(=O)O stearic_acid
C1=CC=C2C(=C1)C=CC3=CC=CC=C32 phenanthrene
OC(=O)C1=CC=CC=C1O salicylic_acid
CC(C)NCC(COC1=CC=CC2=CC=CC=C21)O propranolol
CN(C)CCCN1C2=CC=CC=C2CCC3=CC=CC=C31 imipramine`;

type Row = Descriptors & { name: string; error?: undefined } | { name: string; smiles: string; error: string };

function Batch() {
  const { R } = useRDKit();
  const [text, setText] = useState(BATCH_DEFAULT);
  const [rows, setRows] = useState<Row[]>([]);
  const [onlyPass, setOnlyPass] = useState(false);
  const [sort, setSort] = useState<{ key: keyof Descriptors; dir: 1 | -1 }>({ key: 'mw', dir: 1 });
  const toast = useApp((s) => s.toast);

  const run = (silent = false) => {
    if (!R) return;
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    const out: Row[] = lines.map((l, i) => {
      const parts = l.includes(',') ? l.split(',') : l.split(/\s+/);
      const smi = parts[0].trim();
      const nm = (parts[1] ?? `mol_${i + 1}`).trim();
      try {
        return { ...computeDescriptors(R!, smi), name: nm };
      } catch (e) {
        return { name: nm, smiles: smi, error: (e as Error).message };
      }
    });
    setRows(out);
    if (!silent) toast(`Screened ${out.length} structures`, 'ok');
  };
  useEffect(() => run(true), [R]); // eslint-disable-line react-hooks/exhaustive-deps

  const ok = rows.filter((r): r is Descriptors & { name: string } => !r.error);
  const shown = ok.filter((r) => !onlyPass || r.druglike).sort((a, b) => {
    const x = a[sort.key];
    const y = b[sort.key];
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * sort.dir;
  });
  const failed = rows.filter((r) => r.error);
  const cols: { key: keyof Descriptors; label: string; d?: number }[] = [
    { key: 'mw', label: 'MW', d: 1 }, { key: 'logP', label: 'logP', d: 2 }, { key: 'tpsa', label: 'TPSA', d: 1 }, { key: 'hbd', label: 'HBD' }, { key: 'hba', label: 'HBA' },
    { key: 'rotatableBonds', label: 'RB' }, { key: 'logS', label: 'log S', d: 2 }, { key: 'lipinskiViolations', label: 'Ro5 viol.' },
  ];

  return (
    <div className="grid gap-3 xl:grid-cols-[380px_minmax(0,1fr)]">
      <div className="flex flex-col gap-3">
        <Panel title="Library" actions={<Button size="sm" variant="primary" icon={<Play size={12} />} onClick={() => run()}>Screen</Button>}>
          <Field label="One structure per line" hint="SMILES name, or CSV smiles,name">
            <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} className="h-64 w-full resize-y rounded-md border border-line bg-bg p-2 font-mono text-[11px] leading-relaxed focus:border-accent/60 focus:outline-none" />
          </Field>
          <label className="mt-2 flex items-center gap-2 text-[12px] text-muted">
            <input type="file" accept=".csv,.smi,.txt" className="hidden" id="smi-file" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
            <Button size="sm" onClick={() => document.getElementById('smi-file')?.click()}>Load .smi or .csv</Button>
          </label>
        </Panel>
        <Panel title="Chemical space" actions={<span className="text-[11px] text-faint">dashed box is the Ro5 region</span>}>
          <div className="h-[240px]">
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 8, right: 12, bottom: 18, left: 0 }}>
                <CartesianGrid stroke="var(--c-grid)" />
                <ReferenceArea x1={0} x2={500} y1={-5} y2={5} stroke="var(--c-border-strong)" strokeDasharray="4 3" fill="transparent" />
                <XAxis type="number" dataKey="mw" name="MW" tick={{ fill: 'var(--c-muted)', fontSize: 10.5 }} stroke="var(--c-border-strong)" label={{ value: 'MW (g/mol)', position: 'insideBottom', offset: -10, fill: 'var(--c-faint)', fontSize: 11 }} />
                <YAxis type="number" dataKey="logP" name="logP" tick={{ fill: 'var(--c-muted)', fontSize: 10.5 }} stroke="var(--c-border-strong)" width={36} />
                <ZAxis range={[60, 60]} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} content={({ payload }) => {
                  const p = payload?.[0]?.payload as (Descriptors & { name: string }) | undefined;
                  return p ? <div className="rounded border border-line-strong bg-panel px-2 py-1 text-[11.5px]"><b>{p.name}</b><br />MW {p.mw.toFixed(1)} · logP {p.logP.toFixed(2)} · {p.druglike ? 'drug-like ✓' : 'Ro5 fail ✗'}</div> : null;
                }} />
                <Scatter name="Drug-like" data={ok.filter((r) => r.druglike)} fill="var(--c-accent)" stroke="var(--c-panel)" strokeWidth={2} />
                <Scatter name="Ro5 violation" data={ok.filter((r) => !r.druglike)} fill="var(--c-warn)" shape="diamond" stroke="var(--c-panel)" strokeWidth={2} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="flex gap-3 text-[11px] text-muted">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-accent" />Drug-like</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rotate-45 bg-warn" />Ro5 violation</span>
          </div>
        </Panel>
      </div>
      <Panel
        title={`Results · ${shown.length} of ${rows.length}`}
        bodyClass="min-h-0 overflow-auto"
        actions={
          <>
            <label className="mr-2 flex items-center gap-1 text-[12px] text-muted"><input type="checkbox" checked={onlyPass} onChange={(e) => setOnlyPass(e.target.checked)} /> Ro5 pass only</label>
            <Button size="sm" icon={<Download size={12} />} onClick={() => downloadBlob(descriptorsToCsv(shown), 'screening.csv', 'text/csv')}>CSV</Button>
            <CopyButton text={rdkitSnippet(shown.map((r) => r.smiles), 'library')} label="Python" />
          </>
        }
      >
        <table className="w-full text-[12px]">
          <thead className="sticky top-0 bg-panel">
            <tr className="border-b border-line text-left text-[11px] text-faint">
              <th className="px-3 py-1.5 font-medium">Name</th>
              <th className="font-medium">Formula</th>
              {cols.map((c) => (
                <th key={c.key} className="px-2 text-right font-medium">
                  <button className="inline-flex items-center gap-0.5 hover:text-fg" onClick={() => setSort({ key: c.key, dir: sort.key === c.key ? (-sort.dir as 1 | -1) : 1 })}>
                    {c.label}{sort.key === c.key && <ArrowDownUp size={10} />}
                  </button>
                </th>
              ))}
              <th className="px-3 text-right font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="tabular font-mono">
            {shown.map((r) => (
              <tr key={r.name + r.smiles} className="border-b border-line/60 hover:bg-hover/50">
                <td className="px-3 py-1 font-sans" title={r.smiles}>{r.name}</td>
                <td className="font-sans"><Formula f={r.formula} /></td>
                {cols.map((c) => {
                  const v = r[c.key] as number;
                  return <td key={c.key} className="px-2 text-right">{c.d !== undefined ? v.toFixed(c.d) : v}</td>;
                })}
                <td className="px-3 text-right font-sans">{r.druglike ? <span className="text-ok">✓ pass</span> : <span className="text-warn">✗ fail</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {failed.length > 0 && (
          <div className="p-3">
            <ErrorNote>{failed.length} line(s) could not be parsed: {failed.map((f) => f.name).join(', ')}</ErrorNote>
          </div>
        )}
        <p className="px-3 py-2 text-[11px] text-faint">Columns exported to CSV: {DESCRIPTOR_COLUMNS.map((c) => c.label).join(', ')}.</p>
      </Panel>
    </div>
  );
}

function ModelCard() {
  return (
    <div className="grid max-w-5xl gap-3 lg:grid-cols-2">
      <Panel title="ESOL solubility model">
        <div className="space-y-2 text-[12.5px] text-muted">
          <p>Estimated SOLubility was published by John Delaney in 2004 as a transparent linear model fitted on 2874 measured compounds.</p>
          <pre className="rounded-md border border-line bg-bg p-2 font-mono text-[12px] text-fg">log S = 0.16 − 0.63·logP − 0.0062·MW{'\n'}        + 0.066·RB − 0.74·AP</pre>
          <p>AP is the aromatic proportion, the share of heavy atoms that are aromatic. RB counts rotatable bonds with the strict RDKit definition.</p>
          <p>The paper used Daylight clogP. ChemLab Studio uses Wildman–Crippen logP from RDKit, the standard open source substitute. Expect a typical error near one log unit, which is fine for ranking a library and not good enough for formulation work.</p>
          <p className="text-[11.5px] text-faint">Delaney, J. S. J. Chem. Inf. Comput. Sci. 2004, 44, 1000–1005.</p>
        </div>
      </Panel>
      <Panel title="Other descriptors">
        <div className="space-y-2 text-[12.5px] text-muted">
          <p><b className="text-fg">logP and MR</b> use Wildman and Crippen atom contributions (J. Chem. Inf. Comput. Sci. 1999, 39, 868).</p>
          <p><b className="text-fg">TPSA</b> follows Ertl, Rohde and Selzer (J. Med. Chem. 2000, 43, 3714) with N and O contributions only.</p>
          <p><b className="text-fg">Rule of five</b> after Lipinski (Adv. Drug Deliv. Rev. 1997). One violation is tolerated.</p>
          <p><b className="text-fg">Veber</b> requires TPSA ≤ 140 Å² and at most 10 rotatable bonds (J. Med. Chem. 2002).</p>
          <p><b className="text-fg">Radar</b> ranges follow the SwissADME bioavailability radar (Daina et al., Sci. Rep. 2017).</p>
          <p className="flex items-center gap-1 text-[11.5px] text-faint"><FlaskConical size={12} />All numbers come from RDKit compiled to WebAssembly. Nothing leaves the browser.</p>
        </div>
      </Panel>
    </div>
  );
}
