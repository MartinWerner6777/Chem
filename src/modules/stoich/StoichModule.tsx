import { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Beaker, Calculator, Droplets, Gauge, Scale, Sigma } from 'lucide-react';
import { useApp } from '../../store/app';
import { balanceEquation, type BalanceResult } from '../../lib/chem/balance';
import { massBreakdown, molarMass } from '../../lib/chem/formula';
import {
  CONC_UNITS, MASS_UNITS, PRESSURE_UNITS, VOLUME_UNITS, dilution, fmt, idealGas, limitingReagent, massForSolution, molarity, pH, serialDilution,
  type AcidBaseKind, type ConcUnit, type DilutionSolveFor, type GasSolveFor, type MassUnit, type PressureUnit, type VolumeUnit,
} from '../../lib/chem/calculators';
import { Badge, Button, ErrorNote, Field, Input, NumberInput, Panel, Select, StepList, Tabs } from '../../components/ui';
import { Formula } from '../../components/Formula';

type Tab = 'balance' | 'mass' | 'solution' | 'limiting' | 'ph' | 'gas';

export default function StoichModule() {
  const [tab, setTab] = useState<Tab>('balance');
  const [prefill, setPrefill] = useState<string | null>(null);
  const [balancePrefill, setBalancePrefill] = useState<string | null>(null);
  const consumeStoichPrefill = useApp((s) => s.consumeStoichPrefill);
  const stoichPrefill = useApp((s) => s.stoichPrefill);
  const consumeIntent = useApp((s) => s.consumeIntent);
  const intent = useApp((s) => s.intent);

  useEffect(() => {
    const p = consumeStoichPrefill();
    if (p) {
      setPrefill(p.formula);
      setTab('mass');
    }
  }, [stoichPrefill, consumeStoichPrefill]);
  useEffect(() => {
    const i = consumeIntent('balance');
    if (i) {
      setBalancePrefill(i.eq);
      setTab('balance');
    }
  }, [intent, consumeIntent]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            { id: 'balance', label: 'Balancer', icon: <ArrowRightLeft size={12} /> },
            { id: 'mass', label: 'Molar mass', icon: <Scale size={12} /> },
            { id: 'solution', label: 'Solutions', icon: <Beaker size={12} /> },
            { id: 'limiting', label: 'Limiting reagent', icon: <Sigma size={12} /> },
            { id: 'ph', label: 'pH', icon: <Droplets size={12} /> },
            { id: 'gas', label: 'Ideal gas', icon: <Gauge size={12} /> },
          ]}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {tab === 'balance' && <Balancer initial={balancePrefill} />}
        {tab === 'mass' && <MolarMassCalc initial={prefill} />}
        {tab === 'solution' && <Solutions initialFormula={prefill} />}
        {tab === 'limiting' && <Limiting />}
        {tab === 'ph' && <PHCalc />}
        {tab === 'gas' && <GasCalc />}
      </div>
    </div>
  );
}

const EXAMPLES = [
  'C3H8 + O2 -> CO2 + H2O',
  'KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2',
  'MnO4- + Fe+2 + H+ -> Mn+2 + Fe+3 + H2O',
  'Ca3(PO4)2 + SiO2 + C -> CaSiO3 + P4 + CO',
  'N2 + H2 -> NH3',
  'CuSO4·5H2O -> CuSO4 + H2O',
];

function Balancer({ initial }: { initial: string | null }) {
  const [eq, setEq] = useState(initial ?? EXAMPLES[1]);
  useEffect(() => {
    if (initial) setEq(initial);
  }, [initial]);
  const { result, error } = useMemo(() => {
    try {
      return { result: balanceEquation(eq), error: null };
    } catch (e) {
      return { result: null, error: (e as Error).message };
    }
  }, [eq]);

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Panel title="Equation balancer" actions={<Badge tone="accent">exact rational null space</Badge>}>
        <Field label="Unbalanced equation" hint="use -> or =, separate species with +">
          <Input value={eq} onChange={(e) => setEq(e.target.value)} className="h-9 font-mono text-[13.5px]" spellCheck={false} />
        </Field>
        <div className="mt-2 flex flex-wrap gap-1">
          {EXAMPLES.map((x) => (
            <button key={x} onClick={() => setEq(x)} className="rounded border border-line px-1.5 py-[1px] font-mono text-[11px] text-muted hover:border-line-strong hover:text-fg">
              {x}
            </button>
          ))}
        </div>
        <div className="mt-4">
          {error && <ErrorNote>{error}</ErrorNote>}
          {result && <BalancedView r={result} />}
        </div>
      </Panel>
      {result && <MatrixView r={result} />}
    </div>
  );
}

function BalancedView({ r }: { r: BalanceResult }) {
  const side = (arr: { formula: string; coef: number }[]) =>
    arr.map((x, i) => (
      <span key={i}>
        {i > 0 && <span className="mx-2 text-faint">+</span>}
        {x.coef !== 1 && <span className="mr-0.5 text-accent">{x.coef}</span>}
        <Formula f={x.formula} />
      </span>
    ));
  const massIn = r.reactants.reduce((s, x) => s + x.coef * safeMass(x.formula), 0);
  const massOut = r.products.reduce((s, x) => s + x.coef * safeMass(x.formula), 0);
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-line bg-bg px-4 py-4 text-center text-[20px] leading-relaxed tracking-tight">
        {side(r.reactants)}
        <span className="mx-3 text-faint">→</span>
        {side(r.products)}
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <MiniStat label="Mass in" value={`${fmt(massIn, 7)} g`} />
        <MiniStat label="Mass out" value={`${fmt(massOut, 7)} g`} />
        <MiniStat label="Δ mass" value={Math.abs(massOut - massIn) < 1e-9 ? "0 g" : `${(massOut - massIn).toExponential(1)} g`} tone={Math.abs(massOut - massIn) < 1e-6 ? 'ok' : 'err'} />
      </div>
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-left text-[11px] text-faint uppercase">
            <th className="py-1 font-medium">Species</th>
            <th className="font-medium">Coef.</th>
            <th className="text-right font-medium">M (g/mol)</th>
            <th className="text-right font-medium">Mass per eq. (g)</th>
          </tr>
        </thead>
        <tbody className="tabular font-mono">
          {[...r.reactants, ...r.products].map((x, i) => (
            <tr key={i} className="border-t border-line/60">
              <td className="py-1 font-sans">
                <Formula f={x.formula} />
              </td>
              <td>{x.coef}</td>
              <td className="text-right">{fmt(safeMass(x.formula), 7)}</td>
              <td className="text-right">{fmt(x.coef * safeMass(x.formula), 7)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function safeMass(f: string) {
  try {
    return molarMass(f);
  } catch {
    return NaN;
  }
}

function MatrixView({ r }: { r: BalanceResult }) {
  return (
    <Panel title="Composition matrix A · x = 0">
      <p className="mb-2 text-[12px] text-muted">Rows are elements{r.matrix.elements.includes('charge') ? ' and charge' : ''}, columns are species. Products enter with a negative sign. The coefficient vector spans the one dimensional null space of A.</p>
      <div className="overflow-x-auto">
        <table className="tabular w-full font-mono text-[11.5px]">
          <thead>
            <tr>
              <th />
              {r.matrix.species.map((s, i) => (
                <th key={i} className="px-1 py-1 text-right font-medium text-muted">
                  <Formula f={s} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.matrix.rows.map((row, i) => (
              <tr key={i} className="border-t border-line/60">
                <td className="pr-2 font-sans text-muted">{r.matrix.elements[i]}</td>
                {row.map((v, j) => (
                  <td key={j} className={`px-1 py-0.5 text-right ${v === 0 ? 'text-faint' : v < 0 ? 'text-warn' : ''}`}>
                    {v}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t border-line-strong">
              <td className="pr-2 font-sans text-accent">x</td>
              {[...r.reactants, ...r.products].map((x, j) => (
                <td key={j} className="px-1 py-0.5 text-right text-accent">
                  {x.coef}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-3 text-[11px] font-medium text-faint uppercase">Conservation check</div>
      <div className="mt-1 flex flex-wrap gap-1">
        {r.verification.map((v) => (
          <Badge key={v.element} tone={v.left === v.right ? 'ok' : 'err'}>
            {v.element} {v.left} = {v.right}
          </Badge>
        ))}
      </div>
    </Panel>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'err' }) {
  return (
    <div className="rounded-md border border-line bg-panel-2 px-2.5 py-1.5">
      <div className="text-[10.5px] text-faint uppercase">{label}</div>
      <div className={`tabular font-mono text-[13px] ${tone === 'ok' ? 'text-ok' : tone === 'err' ? 'text-err' : ''}`}>{value}</div>
    </div>
  );
}

function MolarMassCalc({ initial }: { initial: string | null }) {
  const [f, setF] = useState(initial ?? 'CuSO4·5H2O');
  useEffect(() => {
    if (initial) setF(initial);
  }, [initial]);
  const { data, error } = useMemo(() => {
    try {
      return { data: massBreakdown(f), error: null };
    } catch (e) {
      return { data: null, error: (e as Error).message };
    }
  }, [f]);
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Panel title="Molar mass and composition" actions={<Badge>IUPAC 2021 atomic weights</Badge>}>
        <Field label="Formula" hint="parentheses, brackets, hydrates (· or *), charges">
          <Input value={f} onChange={(e) => setF(e.target.value)} className="h-9 font-mono text-[13.5px]" spellCheck={false} />
        </Field>
        <div className="mt-3">
          {error && <ErrorNote>{error}</ErrorNote>}
          {data && (
            <>
              <div className="flex items-baseline gap-3">
                <span className="text-[22px]"><Formula f={f} /></span>
                <span className="tabular font-mono text-[22px] text-accent">{data.total.toFixed(4)}</span>
                <span className="text-muted">g/mol</span>
              </div>
              <table className="mt-3 w-full text-[12px]">
                <thead>
                  <tr className="text-left text-[11px] text-faint uppercase">
                    <th className="py-1 font-medium">Element</th>
                    <th className="text-right font-medium">Count</th>
                    <th className="text-right font-medium">Atomic mass</th>
                    <th className="text-right font-medium">Subtotal</th>
                    <th className="w-[35%] pl-4 font-medium">Mass fraction</th>
                  </tr>
                </thead>
                <tbody className="tabular font-mono">
                  {data.rows.map((r) => (
                    <tr key={r.symbol} className="border-t border-line/60">
                      <td className="py-1 font-sans font-medium">{r.symbol}</td>
                      <td className="text-right">{r.count}</td>
                      <td className="text-right">{r.atomicMass}</td>
                      <td className="text-right">{r.subtotal.toFixed(4)}</td>
                      <td className="pl-4">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded bg-line">
                            <div className="h-full rounded bg-accent" style={{ width: `${r.massFraction * 100}%` }} />
                          </div>
                          <span className="w-14 text-right">{(r.massFraction * 100).toFixed(2)}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      </Panel>
      {data && (
        <Panel title="Steps">
          <StepList
            steps={[
              { label: 'Parse formula', expr: Object.entries(data.parsed.composition).map(([k, v]) => `${k}×${v}`).join('  ') },
              ...data.rows.map((r) => ({ label: `${r.symbol} contribution`, expr: `${r.count} × ${r.atomicMass}`, value: r.subtotal.toFixed(4) })),
              { label: 'Sum', expr: data.rows.map((r) => r.subtotal.toFixed(3)).join(' + '), value: `${data.total.toFixed(4)} g/mol` },
            ]}
          />
        </Panel>
      )}
    </div>
  );
}

function useCalc<T>(fn: () => T, deps: unknown[]): { r: T | null; err: string | null } {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => {
    try {
      return { r: fn(), err: null };
    } catch (e) {
      return { r: null, err: (e as Error).message };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

const num = (v: number | '') => (v === '' ? undefined : v);

function Solutions({ initialFormula }: { initialFormula: string | null }) {
  const [mode, setMode] = useState<'molarity' | 'prepare'>('prepare');
  const [formula, setFormula] = useState(initialFormula ?? 'NaCl');
  const [mass, setMass] = useState<number | ''>(5.844);
  const [massUnit, setMassUnit] = useState<MassUnit>('g');
  const [vol, setVol] = useState<number | ''>(250);
  const [volUnit, setVolUnit] = useState<VolumeUnit>('mL');
  const [conc, setConc] = useState<number | ''>(0.1);
  const [concUnit, setConcUnit] = useState<ConcUnit>('M');

  const mol = useCalc(
    () => (mode === 'molarity' ? molarity({ formula, mass: Number(mass), massUnit, volume: Number(vol), volumeUnit: volUnit }) : massForSolution({ formula, conc: Number(conc), concUnit, volume: Number(vol), volumeUnit: volUnit })),
    [mode, formula, mass, massUnit, vol, volUnit, conc, concUnit],
  );

  // dilution
  const [solve, setSolve] = useState<DilutionSolveFor>('V1');
  const [d, setD] = useState<{ c1: number | ''; V1: number | ''; c2: number | ''; V2: number | '' }>({ c1: 12, V1: '', c2: 1, V2: 500 });
  const dil = useCalc(() => dilution({ c1: num(d.c1), V1: num(d.V1), c2: num(d.c2), V2: num(d.V2) }, solve), [d, solve]);

  // serial
  const [s0, setS0] = useState<number | ''>(1);
  const [sf, setSf] = useState<number | ''>(10);
  const [sn, setSn] = useState<number | ''>(6);
  const serial = useCalc(() => serialDilution(Number(s0), Number(sf), Math.min(20, Number(sn))), [s0, sf, sn]);

  return (
    <div className="grid gap-3 xl:grid-cols-2">
      <Panel title="Molarity" actions={<Tabs value={mode} onChange={setMode} items={[{ id: 'prepare', label: 'Mass needed' }, { id: 'molarity', label: 'Concentration' }]} />}>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Solute formula" className="col-span-2">
            <Input value={formula} onChange={(e) => setFormula(e.target.value)} className="font-mono" />
          </Field>
          {mode === 'molarity' ? (
            <Field label="Mass">
              <div className="flex gap-1">
                <NumberInput value={mass} onChange={setMass} />
                <Select value={massUnit} onChange={(e) => setMassUnit(e.target.value as MassUnit)}>{Object.keys(MASS_UNITS).map((u) => <option key={u}>{u}</option>)}</Select>
              </div>
            </Field>
          ) : (
            <Field label="Target concentration">
              <div className="flex gap-1">
                <NumberInput value={conc} onChange={setConc} />
                <Select value={concUnit} onChange={(e) => setConcUnit(e.target.value as ConcUnit)}>{Object.keys(CONC_UNITS).map((u) => <option key={u}>{u}</option>)}</Select>
              </div>
            </Field>
          )}
          <Field label="Volume">
            <div className="flex gap-1">
              <NumberInput value={vol} onChange={setVol} />
              <Select value={volUnit} onChange={(e) => setVolUnit(e.target.value as VolumeUnit)}>{Object.keys(VOLUME_UNITS).map((u) => <option key={u}>{u}</option>)}</Select>
            </div>
          </Field>
        </div>
        <ResultBlock calc={mol} main={(r) => ('M' in r.values ? `${fmt(r.values.M)} mol/L` : `${fmt((r.values as { g: number }).g)} g`)} />
      </Panel>

      <Panel title="Dilution  c₁V₁ = c₂V₂">
        <div className="mb-2 flex items-center gap-2">
          <span className="text-[12px] text-muted">Solve for</span>
          <Tabs<DilutionSolveFor> value={solve} onChange={setSolve} items={(['c1', 'V1', 'c2', 'V2'] as const).map((k) => ({ id: k, label: k }))} />
        </div>
        <div className="grid grid-cols-4 gap-2">
          {(['c1', 'V1', 'c2', 'V2'] as const).map((k) => (
            <Field key={k} label={k} hint={k.startsWith('c') ? 'any conc. unit' : 'any vol. unit'}>
              <NumberInput value={solve === k ? '' : d[k]} disabled={solve === k} placeholder={solve === k ? '?' : ''} onChange={(v) => setD({ ...d, [k]: v })} />
            </Field>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-faint">Units cancel, so keep both concentrations and both volumes in the same unit.</p>
        <ResultBlock calc={dil} main={(r) => `${solve} = ${fmt(r.values.result)}`} />
      </Panel>

      <Panel title="Serial dilution series" className="xl:col-span-2">
        <div className="grid grid-cols-3 gap-2 sm:max-w-lg">
          <Field label="Stock conc."><NumberInput value={s0} onChange={setS0} /></Field>
          <Field label="Factor per step"><NumberInput value={sf} onChange={setSf} /></Field>
          <Field label="Steps"><NumberInput value={sn} onChange={setSn} /></Field>
        </div>
        {serial.err && <div className="mt-2"><ErrorNote>{serial.err}</ErrorNote></div>}
        {serial.r && (
          <div className="mt-3 flex items-end gap-2 overflow-x-auto pb-1">
            {serial.r.map((s) => {
              const h = 12 + 60 * (1 - s.step / Math.max(1, serial.r!.length - 1));
              return (
                <div key={s.step} className="flex min-w-[72px] flex-col items-center gap-1">
                  <svg width="34" height="80" viewBox="0 0 34 80">
                    <path d="M5 4 V72 Q5 78 11 78 H23 Q29 78 29 72 V4" fill="none" stroke="var(--c-border-strong)" strokeWidth="1.5" />
                    <rect x="6.5" y={78 - h} width="21" height={h - 1.5} rx="3" fill="var(--c-accent)" opacity={0.15 + 0.85 * (1 - s.step / serial.r!.length)} />
                  </svg>
                  <span className="tabular font-mono text-[11px]">{fmt(s.conc, 3)}</span>
                  <span className="text-[10.5px] text-faint">1:{fmt(s.totalFactor, 3)}</span>
                </div>
              );
            })}
          </div>
        )}
        {serial.r && <p className="mt-2 text-[12px] text-muted">Transfer {Number(sf) > 1 ? fmt(1000 / Number(sf), 4) : '–'} µL into {Number(sf) > 1 ? fmt(1000 - 1000 / Number(sf), 4) : '–'} µL diluent per 1 mL step.</p>}
      </Panel>
    </div>
  );
}

function ResultBlock<T extends { steps: { label: string; expr: string; value?: string }[]; formula: string }>({ calc, main }: { calc: { r: T | null; err: string | null }; main: (r: T) => string }) {
  if (calc.err) return <div className="mt-3"><ErrorNote>{calc.err}</ErrorNote></div>;
  if (!calc.r) return null;
  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-baseline justify-between rounded-md border border-accent/30 bg-accent-soft px-3 py-2">
        <span className="font-mono text-[12px] text-muted">{calc.r.formula}</span>
        <span className="tabular font-mono text-[16px] text-accent">{main(calc.r)}</span>
      </div>
      <StepList steps={calc.r.steps} />
    </div>
  );
}

function Limiting() {
  const [eq, setEq] = useState('Fe2O3 + CO -> Fe + CO2');
  const [masses, setMasses] = useState<Record<string, number | ''>>({ Fe2O3: 100, CO: 50 });
  const [product, setProduct] = useState('Fe');
  const [actual, setActual] = useState<number | ''>(60);

  const bal = useCalc(() => balanceEquation(eq), [eq]);
  const res = useCalc(() => {
    if (!bal.r) throw new Error(bal.err ?? 'Invalid equation');
    const reagents = bal.r.reactants.map((r) => ({ formula: r.formula, mass: Number(masses[r.formula] ?? 0) })).filter((x) => x.mass > 0);
    return limitingReagent(eq, reagents, product, actual === '' ? undefined : actual);
  }, [bal, masses, product, actual, eq]);

  useEffect(() => {
    if (bal.r && !bal.r.products.some((p) => p.formula === product)) setProduct(bal.r.products[0].formula);
  }, [bal, product]);

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_420px]">
      <Panel title="Limiting reagent and yield">
        <Field label="Reaction">
          <Input value={eq} onChange={(e) => setEq(e.target.value)} className="font-mono" />
        </Field>
        {bal.r && (
          <>
            <div className="mt-2 text-[12px] text-muted">
              Balanced <span className="font-mono text-fg">{bal.r.equation}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {bal.r.reactants.map((r) => (
                <Field key={r.formula} label={`m(${r.formula})`} hint="g">
                  <NumberInput value={masses[r.formula] ?? ''} onChange={(v) => setMasses({ ...masses, [r.formula]: v })} />
                </Field>
              ))}
              <Field label="Product">
                <Select value={product} onChange={(e) => setProduct(e.target.value)}>
                  {bal.r.products.map((p) => <option key={p.formula}>{p.formula}</option>)}
                </Select>
              </Field>
              <Field label="Actual yield" hint="g, optional">
                <NumberInput value={actual} onChange={setActual} />
              </Field>
            </div>
          </>
        )}
        {res.err && <div className="mt-3"><ErrorNote>{res.err}</ErrorNote></div>}
        {res.r && (
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <MiniStat label="Limiting reagent" value={res.r.limiting} />
            <MiniStat label="Theoretical yield" value={`${fmt(res.r.theoretical)} g`} />
            <MiniStat label="Percent yield" value={res.r.percent !== undefined ? `${fmt(res.r.percent, 4)} %` : '–'} tone={res.r.percent !== undefined && res.r.percent > 100 ? 'err' : undefined} />
          </div>
        )}
        {res.r?.percent !== undefined && res.r.percent > 100 && <p className="mt-2 text-[12px] text-err">Above 100 % usually means wet or impure product.</p>}
      </Panel>
      {res.r && (
        <Panel title="Steps">
          <StepList steps={res.r.steps} />
        </Panel>
      )}
    </div>
  );
}

const ACIDS: { name: string; kind: AcidBaseKind; K?: number }[] = [
  { name: 'HCl (strong acid)', kind: 'strong-acid' },
  { name: 'NaOH (strong base)', kind: 'strong-base' },
  { name: 'Acetic acid  Ka 1.75e-5', kind: 'weak-acid', K: 1.75e-5 },
  { name: 'Formic acid  Ka 1.8e-4', kind: 'weak-acid', K: 1.8e-4 },
  { name: 'HF  Ka 6.8e-4', kind: 'weak-acid', K: 6.8e-4 },
  { name: 'HCN  Ka 6.2e-10', kind: 'weak-acid', K: 6.2e-10 },
  { name: 'Ammonia  Kb 1.8e-5', kind: 'weak-base', K: 1.8e-5 },
  { name: 'Pyridine  Kb 1.7e-9', kind: 'weak-base', K: 1.7e-9 },
];

function PHCalc() {
  const [kind, setKind] = useState<AcidBaseKind>('weak-acid');
  const [C, setC] = useState<number | ''>(0.1);
  const [K, setK] = useState<number | ''>(1.75e-5);
  const calc = useCalc(() => pH(kind, Number(C), K === '' ? undefined : K), [kind, C, K]);
  const v = calc.r?.values.pH;
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_420px]">
      <Panel title="pH and pOH" actions={<Badge tone="accent">exact, includes Kw</Badge>}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Field label="Preset" className="col-span-2">
            <Select
              onChange={(e) => {
                const a = ACIDS[Number(e.target.value)];
                setKind(a.kind);
                if (a.K) setK(a.K);
              }}
              defaultValue={2}
            >
              {ACIDS.map((a, i) => <option key={i} value={i}>{a.name}</option>)}
            </Select>
          </Field>
          <Field label="Type">
            <Select value={kind} onChange={(e) => setKind(e.target.value as AcidBaseKind)}>
              <option value="strong-acid">Strong acid</option>
              <option value="strong-base">Strong base</option>
              <option value="weak-acid">Weak acid</option>
              <option value="weak-base">Weak base</option>
            </Select>
          </Field>
          <Field label="C (mol/L)"><NumberInput value={C} onChange={setC} /></Field>
          {kind.startsWith('weak') && <Field label={kind === 'weak-acid' ? 'Ka' : 'Kb'}><NumberInput value={K} onChange={setK} /></Field>}
        </div>
        {v !== undefined && (
          <div className="mt-4">
            <div className="relative h-6 rounded" style={{ background: 'linear-gradient(90deg,#e11d48,#f97316,#eab308,#84cc16,#22c55e,#14b8a6,#3b82f6,#6366f1,#7c3aed)' }}>
              <div className="absolute -top-1 h-8 w-[2px] bg-fg" style={{ left: `${(Math.min(14, Math.max(0, v)) / 14) * 100}%` }} />
            </div>
            <div className="mt-1 flex justify-between font-mono text-[10.5px] text-faint">{Array.from({ length: 15 }, (_, i) => <span key={i}>{i}</span>)}</div>
            <div className="mt-3 grid gap-2 sm:grid-cols-4">
              <MiniStat label="pH" value={fmt(v, 4)} />
              <MiniStat label="pOH" value={fmt(calc.r!.values.pOH, 4)} />
              <MiniStat label="[H⁺]" value={`${fmt(calc.r!.values.H)} M`} />
              <MiniStat label="[OH⁻]" value={`${fmt(calc.r!.values.OH)} M`} />
            </div>
            {calc.r!.values.approxPH !== undefined && (
              <p className="mt-2 text-[12px] text-muted">
                The textbook shortcut √(K·C) gives pH {fmt(calc.r!.values.approxPH, 4)}, an error of {fmt(Math.abs(calc.r!.values.approxPH - v), 2)} units. It fails when the acid is dilute or strong enough that α exceeds about 5 %.
              </p>
            )}
          </div>
        )}
        {calc.err && <div className="mt-3"><ErrorNote>{calc.err}</ErrorNote></div>}
      </Panel>
      {calc.r && <Panel title="Steps"><StepList steps={calc.r.steps} /></Panel>}
    </div>
  );
}

function GasCalc() {
  const [solve, setSolve] = useState<GasSolveFor>('V');
  const [vals, setVals] = useState<{ P: number | ''; V: number | ''; n: number | ''; T: number | '' }>({ P: 1, V: 22.4, n: 1, T: 25 });
  const [pu, setPu] = useState<PressureUnit>('atm');
  const [vu, setVu] = useState<VolumeUnit>('L');
  const [tu, setTu] = useState<'K' | 'C'>('C');
  const calc = useCalc(() => idealGas({ P: num(vals.P), V: num(vals.V), n: num(vals.n), T: num(vals.T) }, { P: pu, V: vu, T: tu }, solve), [vals, pu, vu, tu, solve]);
  const unit = solve === 'P' ? pu : solve === 'V' ? vu : solve === 'n' ? 'mol' : tu === 'C' ? '°C' : 'K';
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_420px]">
      <Panel title="Ideal gas law  PV = nRT" actions={<Badge>R = 8.314462618 J/(mol·K)</Badge>}>
        <div className="mb-2 flex items-center gap-2">
          <span className="text-[12px] text-muted">Solve for</span>
          <Tabs<GasSolveFor> value={solve} onChange={setSolve} items={(['P', 'V', 'n', 'T'] as const).map((k) => ({ id: k, label: k }))} />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Field label="Pressure">
            <div className="flex gap-1">
              <NumberInput value={solve === 'P' ? '' : vals.P} disabled={solve === 'P'} placeholder="?" onChange={(v) => setVals({ ...vals, P: v })} />
              <Select value={pu} onChange={(e) => setPu(e.target.value as PressureUnit)}>{Object.keys(PRESSURE_UNITS).map((u) => <option key={u}>{u}</option>)}</Select>
            </div>
          </Field>
          <Field label="Volume">
            <div className="flex gap-1">
              <NumberInput value={solve === 'V' ? '' : vals.V} disabled={solve === 'V'} placeholder="?" onChange={(v) => setVals({ ...vals, V: v })} />
              <Select value={vu} onChange={(e) => setVu(e.target.value as VolumeUnit)}>{Object.keys(VOLUME_UNITS).map((u) => <option key={u}>{u}</option>)}</Select>
            </div>
          </Field>
          <Field label="Amount (mol)">
            <NumberInput value={solve === 'n' ? '' : vals.n} disabled={solve === 'n'} placeholder="?" onChange={(v) => setVals({ ...vals, n: v })} />
          </Field>
          <Field label="Temperature">
            <div className="flex gap-1">
              <NumberInput value={solve === 'T' ? '' : vals.T} disabled={solve === 'T'} placeholder="?" onChange={(v) => setVals({ ...vals, T: v })} />
              <Select value={tu} onChange={(e) => setTu(e.target.value as 'K' | 'C')}><option value="C">°C</option><option value="K">K</option></Select>
            </div>
          </Field>
        </div>
        <ResultBlock calc={calc} main={(r) => `${solve} = ${fmt(r.values.result)} ${unit}`} />
      </Panel>
      <Panel title="Molar volume reference">
        <p className="text-[12px] text-muted">An ideal gas occupies 22.414 L/mol at 0 °C and 1 atm, and 24.465 L/mol at 25 °C and 1 atm. Real gases deviate at high pressure and low temperature, where the van der Waals correction becomes relevant.</p>
        <Button className="mt-3" size="sm" icon={<Calculator size={12} />} onClick={() => { setSolve('V'); setVals({ P: 1, V: '', n: 1, T: 0 }); setPu('atm'); setVu('L'); setTu('C'); }}>Load STP</Button>
      </Panel>
    </div>
  );
}
