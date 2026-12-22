import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Check, Download, FileUp, X } from 'lucide-react';
import { CartesianGrid, ReferenceArea, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { useApp } from '../../store/app';
import { useWorkspace } from '../../lib/workspace';
import { useRDKit } from '../molecule/useRDKit';
import { loadSmiles } from '../molecule/actions';
import { computeDescriptors, type Descriptors } from '../../lib/chem/rdkit';
import { ESOL_COEFFS, lipinski } from '../../lib/chem/esol';
import { descriptorsToCsv, rdkitSnippet } from '../../lib/chem/python';
import { EXAMPLE_MOLECULES } from '../../data/examples';
import { AXIS, Badge, Button, ChartTip, Checkbox, Empty, Fact, Loading, Menu, Note, Page, Result, Section, Suggestions, Tabs, axisLabel, cx, downloadBlob } from '../../components/ui';
import { Formula } from '../../components/Formula';

type Tab = 'single' | 'batch' | 'model';

export default function Properties() {
  const [tab, setTab] = useWorkspace<Tab>('properties.tab', 'single');
  const { R, error } = useRDKit();
  const { molecule, intent, consumeIntent } = useApp();
  useEffect(() => {
    const t = consumeIntent('tab');
    if (t) setTab(t.tab as Tab);
  }, [intent, consumeIntent, setTab]);
  return (
    <Page
      title={tab === 'single' && molecule ? `Properties of ${molecule.name}` : 'Properties'}
      tabs={<Tabs<Tab> label="Properties" value={tab} onChange={setTab} className="mt-1" items={[{ id: 'single', label: 'This compound' }, { id: 'batch', label: 'Compare a list' }, { id: 'model', label: 'Methods and sources' }]} />}
      actions={tab === 'single' && molecule?.descriptors && <SingleExport d={molecule.descriptors} name={molecule.name} />}
    >
      {error ? <Empty title="The chemistry engine did not load" hint={error} /> : tab === 'model' ? <Methods /> : !R ? <Loading label="Starting the chemistry engine" /> : tab === 'single' ? <Single /> : <Batch />}
    </Page>
  );
}

function SingleExport({ d, name }: { d: Descriptors; name: string }) {
  const file = name.replace(/[^\w-]+/g, '_');
  return (
    <Menu
      label="Export"
      icon={<Download size={16} />}
      items={[
        { label: 'Table', hint: 'CSV', onSelect: () => downloadBlob(descriptorsToCsv([{ ...d, name }]), `${file}.csv`, 'text/csv') },
        { label: 'All values', hint: 'JSON', onSelect: () => downloadBlob(JSON.stringify({ name, ...d }, null, 2), `${file}.json`, 'application/json') },
        { label: 'RDKit script', hint: 'Python', onSelect: () => downloadBlob(rdkitSnippet([d.smiles]), `${file}.py`, 'text/x-python') },
      ]}
    />
  );
}

/** Ranges after the SwissADME bioavailability radar (Daina et al., Sci. Rep. 2017). */
const RANGES: { label: string; unit?: string; get: (d: Descriptors) => number; lo: number; hi: number; min: number; max: number; digits: number }[] = [
  { label: 'Lipophilicity, logP', get: (d) => d.logP, lo: -0.7, hi: 5, min: -4, max: 9, digits: 2 },
  { label: 'Molar mass', unit: 'g/mol', get: (d) => d.mw, lo: 150, hi: 500, min: 0, max: 800, digits: 1 },
  { label: 'Polar surface area', unit: 'Å²', get: (d) => d.tpsa, lo: 20, hi: 130, min: 0, max: 200, digits: 1 },
  { label: 'Solubility, log S', get: (d) => d.logS, lo: -6, hi: 0, min: -10, max: 2, digits: 2 },
  { label: 'Share of sp³ carbon', get: (d) => d.fsp3, lo: 0.25, hi: 1, min: 0, max: 1, digits: 2 },
  { label: 'Rotatable bonds', get: (d) => d.rotatableBonds, lo: 0, hi: 9, min: 0, max: 15, digits: 0 },
];

function Single() {
  const { R } = useRDKit();
  const { molecule, setModule, toast } = useApp();
  const d = useMemo(() => {
    if (!molecule) return null;
    try {
      return molecule.descriptors ?? computeDescriptors(R!, molecule.smiles);
    } catch {
      return null;
    }
  }, [R, molecule]);
  if (!molecule)
    return (
      <Empty title="Choose a compound first" hint="Its properties are calculated here in the browser.">
        <Button variant="primary" onClick={() => setModule('molecule')}>Find a compound</Button>
        <div className="mt-2 w-full"><div className="flex justify-center"><Suggestions label="Examples" items={EXAMPLE_MOLECULES.slice(0, 4).map((m) => ({ label: m.name, value: m.smiles }))} onPick={(s) => loadSmiles(s, undefined, 'example').catch((e: Error) => toast(e.message, 'err'))} /></div></div>
      </Empty>
    );
  if (!d) return <Empty title="No properties for this structure" hint="RDKit cannot read it. Check the structure for unusual valences." />;
  const lip = lipinski({ mw: d.mw, logP: d.logP, hbd: d.hbd, hba: d.hba });
  const outside = RANGES.filter((r) => r.get(d) < r.lo || r.get(d) > r.hi);
  const terms = [
    { label: 'Constant', v: ESOL_COEFFS.intercept },
    { label: `Lipophilicity ${d.logP.toFixed(2)}`, v: ESOL_COEFFS.logP * d.logP },
    { label: `Molar mass ${d.mw.toFixed(1)}`, v: ESOL_COEFFS.mw * d.mw },
    { label: `Rotatable bonds ${d.rotatableBonds}`, v: ESOL_COEFFS.rb * d.rotatableBonds },
    { label: `Aromatic share ${d.aromaticProportion.toFixed(2)}`, v: ESOL_COEFFS.ap * d.aromaticProportion },
  ];
  const max = Math.max(...terms.map((t) => Math.abs(t.v)), 0.5);
  return (
    <div className="grid min-h-full lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
      <div className="space-y-10 px-4 py-6 md:px-6">
        <Section title="Would it work as an oral drug?" hint="The band marks the range that is typical for orally available compounds.">
          <ul className="border-t border-line">
            {RANGES.map((r) => {
              const v = r.get(d);
              const ok = v >= r.lo && v <= r.hi;
              const pos = (x: number) => `${Math.min(100, Math.max(0, ((x - r.min) / (r.max - r.min)) * 100))}%`;
              return (
                <li key={r.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 border-b border-line py-2.5 sm:grid-cols-[180px_minmax(0,1fr)_170px]">
                  <span>{r.label}</span>
                  <span className="relative order-3 col-span-2 my-1.5 h-2 rounded-sm bg-line sm:order-none sm:col-span-1" aria-hidden>
                    <span className="absolute inset-y-0 rounded-sm bg-s1/35" style={{ left: pos(r.lo), right: `calc(100% - ${pos(r.hi)})` }} />
                    <span className={cx('absolute -top-1 h-4 w-1.5 -translate-x-1/2 rounded-sm outline-2 outline-panel', ok ? 'bg-accent' : 'bg-s2')} style={{ left: pos(v) }} />
                  </span>
                  <span className="flex items-baseline justify-end gap-2 text-right">
                    <span className="font-semibold">{v.toFixed(r.digits)}{r.unit && <span className="font-normal text-muted"> {r.unit}</span>}</span>
                    <Badge tone={ok ? 'ok' : 'warn'}>{ok ? 'typical' : v < r.lo ? 'low' : 'high'}</Badge>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-3">{outside.length === 0 ? 'All six values are in the typical range.' : `${outside.length} of 6 values ${outside.length === 1 ? 'is' : 'are'} outside the typical range.`} This is a rule of thumb, not a prediction of effect or safety.</p>
        </Section>
        <Section title="Solubility in water" hint="Estimated with the ESOL model. Expect an error of about one unit, a factor of ten.">
          <Result label={`log S, ${d.solubilityClass.toLowerCase()}`} value={d.logS.toFixed(2)}>That is about {fmtSol(d.solubilityMgMl)} mg/mL.</Result>
          <ul className="mt-4">
            {terms.map((t) => (
              <li key={t.label} className="grid grid-cols-[minmax(0,1fr)_minmax(90px,1.4fr)_52px] items-center gap-3 py-1">
                <span className="truncate">{t.label}</span>
                <span className="relative h-3" aria-hidden>
                  <span className="absolute inset-y-[-4px] left-1/2 w-px bg-control" />
                  <span className={cx('absolute inset-y-0', t.v >= 0 ? 'rounded-r-sm bg-s1' : 'rounded-l-sm bg-s2')} style={t.v >= 0 ? { left: '50%', width: `${(t.v / max) * 50}%` } : { right: '50%', width: `${(-t.v / max) * 50}%` }} />
                </span>
                <span className="text-right">{t.v >= 0 ? '+' : '−'}{Math.abs(t.v).toFixed(2)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted">Bars to the right make it more soluble, bars to the left less. Together they add up to log S.</p>
        </Section>
      </div>
      <aside className="space-y-8 border-t border-line px-4 py-6 md:px-6 lg:border-t-0 lg:border-l">
        <Section title="Rule of five" actions={<Badge tone={d.druglike ? 'ok' : 'warn'}>{d.druglike ? 'fulfilled' : 'not fulfilled'}</Badge>}>
          <dl>
            {lip.rules.map((r) => <Fact key={r.rule} label={r.rule} value={<Verdict ok={r.pass}>{Number.isInteger(r.value) ? r.value : r.value.toFixed(2)}</Verdict>} />)}
            <Fact label="Veber, surface and flexibility" value={<Verdict ok={d.veberPass}>{d.veberPass ? 'yes' : 'no'}</Verdict>} />
          </dl>
        </Section>
        <Section title="All values">
          <dl>
            <Fact label="Formula" value={<Formula f={d.formula} />} />
            <Fact label="Molar mass" value={d.mw.toFixed(3)} unit="g/mol" />
            <Fact label="Exact mass" value={d.exactMass.toFixed(5)} unit="u" />
            <Fact label="Molar refractivity" value={d.mr.toFixed(2)} unit="cm³/mol" />
            <Fact label="H-bond donors" value={d.hbd} />
            <Fact label="H-bond acceptors" value={d.hba} />
            <Fact label="Heavy atoms" value={d.heavyAtoms} />
            <Fact label="Aromatic atoms" value={d.aromaticAtoms} />
            <Fact label="Rings" value={d.rings} />
            <Fact label="Aromatic rings" value={d.aromaticRings} />
            <Fact label="Stereocentres" value={d.stereocenters} />
          </dl>
        </Section>
      </aside>
    </div>
  );
}

const Verdict = ({ ok, children }: { ok: boolean; children: ReactNode }) => (
  <span className={cx('inline-flex items-center gap-1.5', !ok && 'text-warn')}>{children}{ok ? <Check size={14} className="text-ok" aria-label="passed" /> : <X size={14} aria-label="failed" />}</span>
);
const fmtSol = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v >= 0.001 ? v.toPrecision(2) : v.toExponential(1));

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

type Row = (Descriptors & { name: string; error?: undefined }) | { name: string; smiles: string; error: string };

function parseLine(line: string, i: number) {
  const parts = line.includes(',') ? line.split(',') : line.split(/\s+/);
  return { smiles: parts[0].trim(), name: (parts.slice(1).join(' ').trim() || `Compound ${i + 1}`).replace(/_/g, ' ') };
}

const COLUMNS: { key: keyof Descriptors; label: string; d?: number }[] = [
  { key: 'mw', label: 'Molar mass', d: 1 }, { key: 'logP', label: 'logP', d: 2 }, { key: 'tpsa', label: 'Polar area', d: 1 }, { key: 'hbd', label: 'Donors' }, { key: 'hba', label: 'Acceptors' },
  { key: 'rotatableBonds', label: 'Rot. bonds' }, { key: 'logS', label: 'log S', d: 2 },
];

function Batch() {
  const { R } = useRDKit();
  const { setModule, toast } = useApp();
  const [text, setText] = useWorkspace('properties.list', BATCH_DEFAULT);
  const [onlyPass, setOnlyPass] = useState(false);
  const [sort, setSort] = useState<{ key: keyof Descriptors; dir: 1 | -1 }>({ key: 'mw', dir: 1 });
  const rows = useMemo<Row[]>(
    () =>
      text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !/^smiles\b/i.test(l)).map((l, i) => {
        const { smiles, name } = parseLine(l, i);
        try {
          return { ...computeDescriptors(R!, smiles), name };
        } catch (e) {
          return { name, smiles, error: (e as Error).message };
        }
      }),
    [R, text],
  );
  const ok = rows.filter((r): r is Descriptors & { name: string } => !r.error);
  const failed = rows.filter((r) => r.error);
  const shown = ok.filter((r) => !onlyPass || r.druglike).sort((a, b) => (Number(a[sort.key]) - Number(b[sort.key])) * sort.dir);
  const open = (r: Descriptors & { name: string }) => {
    loadSmiles(r.smiles, r.name).catch((e: Error) => toast(e.message, 'err'));
    setModule('molecule');
  };

  return (
    <div className="grid min-h-full xl:grid-cols-[340px_minmax(0,1fr)]">
      <div className="space-y-3 border-b border-line px-4 py-6 md:px-6 xl:border-r xl:border-b-0">
        <Section title="List" hint="One structure per line, SMILES then name">
          <textarea aria-label="List of structures" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} wrap="off" className="h-52 w-full resize-y rounded-md border border-control bg-panel p-2.5 font-mono text-sm xl:h-96" />
        </Section>
        {failed.length > 0 && <Note tone="err">{failed.length === 1 ? 'One line cannot be read' : `${failed.length} lines cannot be read`}. {failed.map((f) => f.name).join(', ')}</Note>}
        <label className="control inline-flex h-9 items-center gap-2 rounded-md border border-control px-3.5 font-medium focus-within:outline-2 focus-within:outline-accent hover:bg-hover">
          <FileUp size={16} /> Open a file
          <input type="file" accept=".csv,.smi,.txt" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); e.target.value = ''; }} />
        </label>
      </div>
      <div className="min-w-0 space-y-8 px-4 py-6 md:px-6">
        <Section title="Size and lipophilicity" hint="The outlined area is where the rule of five holds.">
          <div className="h-72" role="img" aria-label="Scatter chart of logP against molar mass. The table below holds the same values.">
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 8, right: 12, bottom: 22, left: 0 }}>
                <CartesianGrid stroke="var(--c-grid)" />
                <ReferenceArea x1={0} x2={500} y1={-5} y2={5} stroke="var(--c-control)" strokeDasharray="5 4" fill="transparent" ifOverflow="hidden" />
                <XAxis {...AXIS} type="number" dataKey="mw" label={{ ...axisLabel('Molar mass (g/mol)'), position: 'insideBottom', offset: -14 }} />
                <YAxis {...AXIS} type="number" dataKey="logP" width={46} label={{ ...axisLabel('logP'), angle: -90, position: 'insideLeft', dx: 6 }} />
                <ZAxis range={[80, 80]} />
                <Tooltip cursor={false} content={({ payload }) => {
                  const p = payload?.[0]?.payload as (Descriptors & { name: string }) | undefined;
                  return p ? <ChartTip title={p.name} rows={[{ label: 'Molar mass', value: p.mw.toFixed(1) }, { label: 'logP', value: p.logP.toFixed(2) }]} /> : null;
                }} />
                <Scatter data={ok.filter((r) => r.druglike)} fill="var(--c-s1)" stroke="var(--c-panel)" strokeWidth={2} isAnimationActive={false} />
                <Scatter data={ok.filter((r) => !r.druglike)} fill="var(--c-s2)" shape="diamond" stroke="var(--c-panel)" strokeWidth={2} isAnimationActive={false} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-5 text-sm"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-s1" />Rule of five fulfilled</span><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rotate-45 bg-s2" />Not fulfilled</span></div>
        </Section>
        <Section
          title={`${shown.length} ${shown.length === 1 ? 'compound' : 'compounds'}`}
          actions={
            <div className="flex flex-wrap items-center gap-3">
              <Checkbox checked={onlyPass} onChange={setOnlyPass}>Only rule of five</Checkbox>
              <Menu label="Export" size="sm" items={[
                { label: 'Table', hint: 'CSV', onSelect: () => downloadBlob(descriptorsToCsv(shown), 'compounds.csv', 'text/csv') },
                { label: 'RDKit script', hint: 'Python', onSelect: () => downloadBlob(rdkitSnippet(shown.map((r) => r.smiles), 'library'), 'compounds.py', 'text/x-python') },
              ]} />
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap">
              <thead>
                <tr className="border-b border-control text-sm">
                  <th className="sticky left-0 bg-panel py-1.5 pr-3 text-left font-medium">Name</th>
                  {COLUMNS.map((c) => (
                    <th key={c.key} className="px-2.5 text-right font-medium" aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                      <button type="button" className="inline-flex min-h-6 items-center gap-1 hover:text-accent" onClick={() => setSort({ key: c.key, dir: sort.key === c.key ? (-sort.dir as 1 | -1) : 1 })}>
                        {sort.key === c.key && (sort.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}{c.label}
                      </button>
                    </th>
                  ))}
                  <th className="pl-2.5 text-right font-medium">Rule of five</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => (
                  <tr key={i} className="border-b border-line hover:bg-sunken">
                    <td className="sticky left-0 bg-panel py-1.5 pr-3"><button type="button" onClick={() => open(r)} className="font-medium text-accent hover:underline">{r.name}</button></td>
                    {COLUMNS.map((c) => <td key={c.key} className="px-2.5 text-right">{c.d !== undefined ? (r[c.key] as number).toFixed(c.d) : (r[c.key] as number)}</td>)}
                    <td className="pl-2.5 text-right"><Verdict ok={r.druglike}>{r.lipinskiViolations === 0 ? 'fulfilled' : `${r.lipinskiViolations} violated`}</Verdict></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      </div>
    </div>
  );
}

function Methods() {
  return (
    <div className="max-w-3xl space-y-8 px-4 py-6 md:px-6">
      <Section title="Solubility, ESOL">
        <div className="space-y-3">
          <p>John Delaney published this linear model in 2004. It was fitted to 2874 measured compounds.</p>
          <p className="bg-sunken px-4 py-3 text-lg">log S = 0.16 − 0.63 logP − 0.0062 M + 0.066 RB − 0.74 AP</p>
          <p>M is the molar mass, RB the number of rotatable bonds and AP the share of heavy atoms that are aromatic. The paper used Daylight clogP. This app uses Wildman–Crippen logP from RDKit, the usual open replacement. That is good enough to rank a list and not good enough for formulation work.</p>
        </div>
      </Section>
      <Section title="Sources">
        <dl className="border-t border-line">
          {[
            ['ESOL', 'Delaney, J. Chem. Inf. Comput. Sci. 2004, 44, 1000'],
            ['logP and refractivity', 'Wildman and Crippen, J. Chem. Inf. Comput. Sci. 1999, 39, 868'],
            ['Polar surface area', 'Ertl, Rohde and Selzer, J. Med. Chem. 2000, 43, 3714. Nitrogen and oxygen only'],
            ['Rule of five', 'Lipinski, Adv. Drug Deliv. Rev. 1997, 23, 3. One violation is tolerated'],
            ['Veber', 'J. Med. Chem. 2002, 45, 2615. At most 140 Å² and 10 rotatable bonds'],
            ['Typical ranges', 'Daina et al., SwissADME, Sci. Rep. 2017, 7, 42717'],
          ].map(([k, v]) => <div key={k} className="grid gap-x-6 border-b border-line py-2.5 sm:grid-cols-[200px_1fr]"><dt className="font-medium">{k}</dt><dd className="text-muted">{v}</dd></div>)}
        </dl>
        <p className="mt-4">All values are calculated by RDKit inside your browser. Nothing is uploaded.</p>
      </Section>
    </div>
  );
}
