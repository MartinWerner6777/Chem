import { useEffect, useMemo, type ReactNode } from 'react';
import { useApp } from '../../store/app';
import { useWorkspace } from '../../lib/workspace';
import { balanceEquation, type BalanceResult } from '../../lib/chem/balance';
import { massBreakdown, molarMass } from '../../lib/chem/formula';
import {
  CONC_UNITS, MASS_UNITS, PRESSURE_UNITS, VOLUME_UNITS, dilution, fmt, idealGas, limitingReagent, massForSolution, molarity, pH, serialDilution,
  type AcidBaseKind, type CalcStep, type ConcUnit, type DilutionSolveFor, type GasSolveFor, type MassUnit, type PressureUnit, type VolumeUnit,
} from '../../lib/chem/calculators';
import { Badge, ErrorNote, Field, Input, Note, NumberInput, Page, Result, Section, Segmented, Select, StepList, Suggestions, Tabs, UnitInput } from '../../components/ui';
import { Formula } from '../../components/Formula';

type Num = number | '';
const TABS = [
  { id: 'balance', label: 'Balance' },
  { id: 'mass', label: 'Molar mass' },
  { id: 'solution', label: 'Solutions' },
  { id: 'limiting', label: 'Yield' },
  { id: 'ph', label: 'pH' },
  { id: 'gas', label: 'Gases' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const units = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];
const num = (v: Num) => (v === '' ? undefined : v);

/** Runs a calculation and turns a thrown message into something the page can show. */
function attempt<T>(fn: () => T): { r: T | null; err: string | null } {
  try {
    return { r: fn(), err: null };
  } catch (e) {
    return { r: null, err: (e as Error).message };
  }
}

export default function StoichModule() {
  const [tab, setTab] = useWorkspace<Tab>('calc.tab', 'balance');
  const [eq, setEq] = useWorkspace('calc.equation', 'KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2');
  const [formula, setFormula] = useWorkspace('calc.formula', 'CuSO4·5H2O');
  const [solute, setSolute] = useWorkspace('calc.solute', 'NaCl');
  const { stoichPrefill, consumeStoichPrefill, intent, consumeIntent } = useApp();

  useEffect(() => {
    const p = consumeStoichPrefill();
    if (p) {
      setFormula(p.formula);
      setSolute(p.formula);
      setTab('solution');
    }
  }, [stoichPrefill, consumeStoichPrefill, setFormula, setSolute, setTab]);
  useEffect(() => {
    const b = consumeIntent('balance');
    if (b) {
      setEq(b.eq);
      setTab('balance');
    }
    const t = consumeIntent('tab');
    if (t && TABS.some((x) => x.id === t.tab)) setTab(t.tab as Tab);
  }, [intent, consumeIntent, setEq, setTab]);

  return (
    <Page title="Calculations" tabs={<Tabs<Tab> label="Calculation" value={tab} onChange={setTab} items={[...TABS]} className="mt-1" />}>
      {tab === 'balance' && <Balancer eq={eq} setEq={setEq} />}
      {tab === 'mass' && <MolarMass f={formula} setF={setFormula} />}
      {tab === 'solution' && <Solutions formula={solute} setFormula={setSolute} />}
      {tab === 'limiting' && <Yield />}
      {tab === 'ph' && <Acidity />}
      {tab === 'gas' && <Gas />}
    </Page>
  );
}

/** Question and answer on the left, the way there on the right. */
function Sheet({ children, side }: { children: ReactNode; side?: ReactNode }) {
  return (
    <div className="grid min-h-full lg:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
      <div className="max-w-4xl space-y-6 px-4 py-6 md:px-6">{children}</div>
      {side && <div className="border-t border-line px-4 py-6 md:px-6 lg:border-t-0 lg:border-l">{side}</div>}
    </div>
  );
}
const Steps = ({ steps }: { steps?: CalcStep[] }) => <Section title="How it is calculated">{steps ? <StepList steps={steps} /> : <p className="text-muted">The steps appear here once the input is complete.</p>}</Section>;

const EQUATIONS = ['C3H8 + O2 -> CO2 + H2O', 'MnO4- + Fe2+ + H+ -> Mn2+ + Fe3+ + H2O', 'Ca3(PO4)2 + SiO2 + C -> CaSiO3 + P4 + CO', 'N2 + H2 -> NH3'];

function EquationText({ r }: { r: BalanceResult }) {
  const side = (arr: { formula: string; coef: number }[]) =>
    arr.map((x, i) => (
      <span key={i}>
        {i > 0 && <span className="mx-2 text-muted">+</span>}
        <span className="inline-block">{x.coef !== 1 && <span className="mr-1 font-semibold text-accent">{x.coef}</span>}<Formula f={x.formula} /></span>
      </span>
    ));
  return <>{side(r.reactants)}<span className="mx-3 text-muted">→</span>{side(r.products)}</>;
}

function Balancer({ eq, setEq }: { eq: string; setEq: (s: string) => void }) {
  const { r, err } = useMemo(() => attempt(() => balanceEquation(eq)), [eq]);
  const species = r ? [...r.reactants, ...r.products] : [];
  return (
    <Sheet
      side={
        <Section title="How it is calculated">
          {r ? (
            <>
              <p className="mb-3 text-muted">Each row counts one element{r.matrix.elements.includes('charge') ? ' or the charge' : ''}, products count negative. The coefficients are the smallest whole numbers that bring every row to zero.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-control"><th />{r.matrix.species.map((s, i) => <th key={i} className="px-1.5 py-1.5 text-right font-medium"><Formula f={s} /></th>)}</tr></thead>
                  <tbody>
                    {r.matrix.rows.map((row, i) => (
                      <tr key={i} className="border-b border-line">
                        <th className="py-1.5 pr-2 text-left font-medium">{r.matrix.elements[i]}</th>
                        {row.map((v, j) => <td key={j} className={`px-1.5 text-right ${v === 0 ? 'text-muted' : ''}`}>{v}</td>)}
                      </tr>
                    ))}
                    <tr className="font-semibold text-accent"><th className="py-1.5 pr-2 text-left">Coefficient</th>{species.map((x, j) => <td key={j} className="px-1.5 text-right">{x.coef}</td>)}</tr>
                  </tbody>
                </table>
              </div>
            </>
          ) : <p className="text-muted">The matrix appears here once the equation can be read.</p>}
        </Section>
      }
    >
      <Field label="Equation" hint="-> or = as arrow, ions as Fe3+ or SO4^2-">
        <Input value={eq} onChange={(e) => setEq(e.target.value)} className="h-12 text-lg" spellCheck={false} autoCapitalize="off" autoCorrect="off" />
      </Field>
      <Suggestions items={EQUATIONS.map((e) => ({ label: e.replace('->', '→'), value: e }))} onPick={setEq} />
      <ErrorNote>{err}</ErrorNote>
      {r && (
        <>
          <Result label="Balanced equation" value={<EquationText r={r} />}>
            <Badge tone="ok">{r.verification.map((v) => v.element).join(', ')} equal on both sides</Badge>
          </Result>
          <Section title="Amounts per mole of reaction">
            <table className="w-full">
              <thead><tr className="border-b border-control text-left text-sm"><th className="py-1.5 font-medium">Substance</th><th className="text-right font-medium">Amount</th><th className="text-right font-medium">Molar mass</th><th className="text-right font-medium">Mass</th></tr></thead>
              <tbody>
                {species.map((x, i) => (
                  <tr key={i} className="border-b border-line">
                    <td className="py-1.5"><Formula f={x.formula} /></td>
                    <td className="text-right">{x.coef} mol</td>
                    <td className="text-right">{fmt(molarMass(x.formula), 6)} g/mol</td>
                    <td className="text-right font-medium">{fmt(x.coef * molarMass(x.formula), 6)} g</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        </>
      )}
    </Sheet>
  );
}

function MolarMass({ f, setF }: { f: string; setF: (s: string) => void }) {
  const { r, err } = useMemo(() => attempt(() => massBreakdown(f)), [f]);
  const steps = r?.rows.map((x) => ({ label: x.symbol, expr: `${x.count} × ${x.atomicMass} g/mol`, value: `${x.subtotal.toFixed(3)} g/mol` }));
  return (
    <Sheet side={<Steps steps={steps && [...steps, { label: 'Sum', expr: 'All contributions added', value: `${r!.total.toFixed(3)} g/mol` }]} />}>
      <Field label="Formula" hint="with brackets, hydrates and charges">
        <Input value={f} onChange={(e) => setF(e.target.value)} className="h-12 text-lg" spellCheck={false} autoCapitalize="off" autoCorrect="off" />
      </Field>
      <Suggestions items={['Ca(OH)2', 'K4[Fe(CN)6]', 'C6H12O6', 'CuSO4·5H2O'].map((x) => ({ label: <Formula f={x} />, value: x }))} onPick={setF} />
      <ErrorNote>{err}</ErrorNote>
      {r && (
        <>
          <Result label={<>Molar mass of <Formula f={f} /></>} value={r.total.toFixed(3)} unit="g/mol" />
          <Section title="Share by mass">
            <ul>
              {r.rows.map((x) => (
                <li key={x.symbol} className="grid grid-cols-[3rem_1fr_4.5rem] items-center gap-3 py-1.5">
                  <span className="font-medium">{x.symbol}</span>
                  <span className="h-3 rounded-sm bg-s1" style={{ width: `${Math.max(0.5, x.massFraction * 100)}%` }} />
                  <span className="text-right">{(x.massFraction * 100).toFixed(2)} %</span>
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}
    </Sheet>
  );
}

function Solutions({ formula, setFormula }: { formula: string; setFormula: (s: string) => void }) {
  const [mode, setMode] = useWorkspace<'prepare' | 'molarity' | 'dilute' | 'series'>('calc.solutionMode', 'prepare');
  const [v, setV] = useWorkspace('calc.solution', { mass: 5 as Num, massUnit: 'g' as MassUnit, vol: 250 as Num, volUnit: 'mL' as VolumeUnit, conc: 0.1 as Num, concUnit: 'M' as ConcUnit });
  const [solve, setSolve] = useWorkspace<DilutionSolveFor>('calc.dilutionFor', 'V1');
  const [d, setD] = useWorkspace<Record<DilutionSolveFor, Num>>('calc.dilution', { c1: 12, V1: '', c2: 1, V2: 500 });
  const [du, setDu] = useWorkspace('calc.dilutionUnits', { c: 'M' as ConcUnit, V: 'mL' as VolumeUnit });
  const [s, setS] = useWorkspace<{ c0: Num; f: Num; n: Num }>('calc.series', { c0: 1, f: 10, n: 6 });

  const concText = { M: 'mol/L', mM: 'mmol/L', uM: 'µmol/L', nM: 'nmol/L' }[du.c];
  const volText = { L: 'L', mL: 'mL', uL: 'µL', m3: 'm³' }[du.V];
  const prep = attempt(() => massForSolution({ formula, conc: Number(v.conc), concUnit: v.concUnit, volume: Number(v.vol), volumeUnit: v.volUnit }));
  const molar = attempt(() => molarity({ formula, mass: Number(v.mass), massUnit: v.massUnit, volume: Number(v.vol), volumeUnit: v.volUnit }));
  const dil = attempt(() => {
    const r = dilution({ c1: num(d.c1), V1: num(d.V1), c2: num(d.c2), V2: num(d.V2) }, solve);
    const all = { ...d, [solve]: r.values.result };
    if (Number(all.c2) > Number(all.c1)) throw new Error('The target is more concentrated than the stock. Diluting cannot do that.');
    return r;
  });
  const series = attempt(() => serialDilution(Number(s.c0), Number(s.f), Number(s.n)));
  const steps = mode === 'prepare' ? prep.r?.steps : mode === 'molarity' ? molar.r?.steps : mode === 'dilute' ? dil.r?.steps : series.r?.slice(1).map((x) => ({ label: `Step ${x.step}`, expr: `previous ÷ ${s.f}`, value: fmt(x.conc, 4) }));
  const NAMES: Record<DilutionSolveFor, string> = { c1: 'Stock concentration', V1: 'Stock volume', c2: 'Final concentration', V2: 'Final volume' };

  return (
    <Sheet side={<Steps steps={steps} />}>
      <div className="overflow-x-auto">
        <Segmented label="Task" value={mode} onChange={setMode} items={[{ id: 'prepare', label: 'Weigh in' }, { id: 'molarity', label: 'Concentration' }, { id: 'dilute', label: 'Dilute' }, { id: 'series', label: 'Series' }]} />
      </div>
      {(mode === 'prepare' || mode === 'molarity') && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Substance"><Input value={formula} onChange={(e) => setFormula(e.target.value)} spellCheck={false} autoCapitalize="off" /></Field>
            {mode === 'prepare'
              ? <Field label="Concentration"><UnitInput value={v.conc} onChange={(conc) => setV({ ...v, conc })} unit={v.concUnit} units={units(CONC_UNITS)} onUnit={(concUnit) => setV({ ...v, concUnit })} /></Field>
              : <Field label="Mass"><UnitInput value={v.mass} onChange={(mass) => setV({ ...v, mass })} unit={v.massUnit} units={units(MASS_UNITS)} onUnit={(massUnit) => setV({ ...v, massUnit })} /></Field>}
            <Field label="Volume"><UnitInput value={v.vol} onChange={(vol) => setV({ ...v, vol })} unit={v.volUnit} units={units(VOLUME_UNITS)} onUnit={(volUnit) => setV({ ...v, volUnit })} /></Field>
          </div>
          <ErrorNote>{mode === 'prepare' ? prep.err : molar.err}</ErrorNote>
          {mode === 'prepare' && prep.r && <Result label={<>Weigh in this much <Formula f={formula} /></>} value={fmt(prep.r.values.g)} unit="g">Dissolve it in less solvent first, then fill up to {v.vol} {v.volUnit === 'uL' ? 'µL' : v.volUnit}.</Result>}
          {mode === 'molarity' && molar.r && <Result label="Concentration" value={fmt(molar.r.values.M)} unit="mol/L" />}
        </>
      )}
      {mode === 'dilute' && (
        <>
          <Field label="Looking for"><Select className="w-full sm:w-64" value={solve} onChange={(e) => setSolve(e.target.value as DilutionSolveFor)}>{units(NAMES).map((k) => <option key={k} value={k}>{NAMES[k]}</option>)}</Select></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            {units(NAMES).filter((k) => k !== solve).map((k) => (
              <Field key={k} label={NAMES[k]}>
                {k.startsWith('c')
                  ? <UnitInput value={d[k]} onChange={(x) => setD({ ...d, [k]: x })} unit={du.c} units={units(CONC_UNITS)} onUnit={(c) => setDu({ ...du, c })} />
                  : <UnitInput value={d[k]} onChange={(x) => setD({ ...d, [k]: x })} unit={du.V} units={units(VOLUME_UNITS)} onUnit={(V) => setDu({ ...du, V })} />}
              </Field>
            ))}
          </div>
          <ErrorNote>{dil.err}</ErrorNote>
          {dil.r && (
            <Result label={NAMES[solve]} value={fmt(dil.r.values.result)} unit={solve.startsWith('c') ? concText : volText}>
              {solve === 'V1' && d.V2 !== '' && `Fill up with ${fmt(d.V2 - dil.r.values.result)} ${volText} of solvent. For concentrated acids, add the acid to the water.`}
            </Result>
          )}
        </>
      )}
      {mode === 'series' && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Stock concentration"><UnitInput value={s.c0} onChange={(c0) => setS({ ...s, c0 })} unit="mol/L" /></Field>
            <Field label="Factor per step"><NumberInput value={s.f} onChange={(f) => setS({ ...s, f })} /></Field>
            <Field label="Steps"><NumberInput value={s.n} onChange={(n) => setS({ ...s, n })} step={1} min={1} max={20} /></Field>
          </div>
          <ErrorNote>{series.err}</ErrorNote>
          {series.r && (
            <>
              <Result label="Transfer for every step" value={fmt(1000 / Number(s.f), 4)} unit="µL">into {fmt(1000 - 1000 / Number(s.f), 4)} µL of solvent gives 1 mL per tube.</Result>
              <div className="overflow-x-auto">
                <table className="w-full"><thead><tr className="border-b border-control text-sm"><th className="py-1.5 text-left font-medium">Tube</th><th className="text-right font-medium">Concentration</th><th className="text-right font-medium">Diluted</th></tr></thead>
                  <tbody>{series.r.map((x) => <tr key={x.step} className="border-b border-line"><td className="py-1.5">{x.step === 0 ? 'Stock' : x.step}</td><td className="text-right font-medium">{fmt(x.conc, 4)} mol/L</td><td className="text-right">1 to {fmt(x.totalFactor, 4)}</td></tr>)}</tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

function Yield() {
  const [eq, setEq] = useWorkspace('calc.yieldEquation', 'Fe2O3 + CO -> Fe + CO2');
  const [masses, setMasses] = useWorkspace<Record<string, Num>>('calc.yieldMasses', { Fe2O3: 100, CO: 50 });
  const [wanted, setWanted] = useWorkspace('calc.yieldProduct', 'Fe');
  const [actual, setActual] = useWorkspace<Num>('calc.yieldActual', 60);
  const bal = useMemo(() => attempt(() => balanceEquation(eq)), [eq]);
  const product = bal.r?.products.some((p) => p.formula === wanted) ? wanted : (bal.r?.products[0].formula ?? '');
  const missing = bal.r?.reactants.filter((x) => (masses[x.formula] ?? '') === '') ?? [];
  const res = attempt(() => {
    if (!bal.r) throw new Error(bal.err!);
    const given = bal.r.reactants.filter((x) => (masses[x.formula] ?? '') !== '');
    if (!given.length) throw new Error('Enter the mass of at least one reactant');
    return limitingReagent(eq, given.map((x) => ({ formula: x.formula, mass: Number(masses[x.formula]) })), product, num(actual));
  });
  return (
    <Sheet side={<Steps steps={res.r?.steps} />}>
      <Field label="Reaction" hint="does not have to be balanced"><Input value={eq} onChange={(e) => setEq(e.target.value)} className="h-12 text-lg" spellCheck={false} autoCapitalize="off" /></Field>
      {bal.r && <p className="text-lg"><EquationText r={bal.r} /></p>}
      {bal.r && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {bal.r.reactants.map((x) => <Field key={x.formula} label={<Formula f={x.formula} />} hint="used"><UnitInput value={masses[x.formula] ?? ''} onChange={(m) => setMasses({ ...masses, [x.formula]: m })} unit="g" /></Field>)}
          <Field label="Product"><Select value={product} onChange={(e) => setWanted(e.target.value)}>{bal.r.products.map((p) => <option key={p.formula}>{p.formula}</option>)}</Select></Field>
          <Field label="Obtained" hint="optional"><UnitInput value={actual} onChange={setActual} unit="g" /></Field>
        </div>
      )}
      <ErrorNote>{res.err}</ErrorNote>
      {res.r && (
        <Result label={res.r.percent !== undefined ? 'Yield' : <>Most <Formula f={product} /> you can get</>} value={res.r.percent !== undefined ? fmt(res.r.percent, 4) : fmt(res.r.theoretical)} unit={res.r.percent !== undefined ? '%' : 'g'}>
          {res.r.percent !== undefined && <>At most {fmt(res.r.theoretical)} g of <Formula f={product} /> are possible. </>}
          <Formula f={res.r.limiting} /> runs out first.
          {res.r.excess.map((x) => <span key={x.formula}> {fmt(x.gLeft, 4)} g of <Formula f={x.formula} /> are left over.</span>)}
        </Result>
      )}
      {res.r && missing.length > 0 && <Note>{missing.map((x) => x.formula).join(', ')} has no mass and is treated as unlimited.</Note>}
      {res.r?.percent !== undefined && res.r.percent > 100 && <Note tone="warn">A yield above 100 % is not possible. The product is usually still wet or impure, or a mass is mistyped.</Note>}
    </Sheet>
  );
}

const ACIDS: { name: string; kind: AcidBaseKind; K?: number }[] = [
  { name: 'Hydrochloric acid', kind: 'strong-acid' },
  { name: 'Sodium hydroxide', kind: 'strong-base' },
  { name: 'Acetic acid', kind: 'weak-acid', K: 1.75e-5 },
  { name: 'Formic acid', kind: 'weak-acid', K: 1.8e-4 },
  { name: 'Hydrofluoric acid', kind: 'weak-acid', K: 6.8e-4 },
  { name: 'Hydrogen cyanide', kind: 'weak-acid', K: 6.2e-10 },
  { name: 'Ammonia', kind: 'weak-base', K: 1.8e-5 },
  { name: 'Pyridine', kind: 'weak-base', K: 1.7e-9 },
];

function Acidity() {
  const [{ kind, C, K }, set] = useWorkspace<{ kind: AcidBaseKind; C: Num; K: Num }>('calc.ph', { kind: 'weak-acid', C: 0.1, K: 1.75e-5 });
  const weak = kind.startsWith('weak');
  const { r, err } = attempt(() => pH(kind, Number(C), num(K)));
  const preset = ACIDS.findIndex((a) => a.kind === kind && (!weak || a.K === K));
  const v = r?.values;
  return (
    <Sheet side={<Steps steps={r?.steps} />}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Substance"><Select value={preset} onChange={(e) => { const a = ACIDS[+e.target.value]; if (a) set({ kind: a.kind, C, K: a.K ?? K }); }}>{preset < 0 && <option value={-1}>Own values</option>}{ACIDS.map((a, i) => <option key={a.name} value={i}>{a.name}</option>)}</Select></Field>
        <Field label="Type"><Select value={kind} onChange={(e) => set({ C, K, kind: e.target.value as AcidBaseKind })}><option value="strong-acid">Strong acid</option><option value="weak-acid">Weak acid</option><option value="strong-base">Strong base</option><option value="weak-base">Weak base</option></Select></Field>
        <Field label="Concentration"><UnitInput value={C} onChange={(x) => set({ kind, K, C: x })} unit="mol/L" /></Field>
        {weak && <Field label={kind === 'weak-acid' ? 'Acid constant Ka' : 'Base constant Kb'}><NumberInput value={K} onChange={(x) => set({ kind, C, K: x })} /></Field>}
      </div>
      <ErrorNote>{err}</ErrorNote>
      {v && (
        <>
          <Result label="pH at 25 °C" value={v.pH.toFixed(2)}>pOH {v.pOH.toFixed(2)}. H⁺ {fmt(v.H, 3)} mol/L, OH⁻ {fmt(v.OH, 3)} mol/L.</Result>
          <div aria-hidden>
            <div className="relative h-3 rounded-sm" style={{ background: 'linear-gradient(90deg, var(--c-s2), var(--c-border) 50%, var(--c-s1))' }}>
              <span className="absolute -top-1.5 h-6 w-1 -translate-x-1/2 rounded-sm bg-fg" style={{ left: `${(Math.min(14, Math.max(0, v.pH)) / 14) * 100}%` }} />
            </div>
            <div className="mt-2 flex justify-between text-sm text-muted"><span>0 acidic</span><span>7 neutral</span><span>14 basic</span></div>
          </div>
          {v.approxPH !== undefined && Math.abs(v.approxPH - v.pH) >= 0.01 && <Note>The textbook shortcut √(K · c) would give pH {v.approxPH.toFixed(2)}. This result solves the full equation and includes the self-ionisation of water.</Note>}
        </>
      )}
    </Sheet>
  );
}

function Gas() {
  const [solve, setSolve] = useWorkspace<GasSolveFor>('calc.gasFor', 'V');
  const [v, setV] = useWorkspace<Record<GasSolveFor, Num>>('calc.gas', { P: 1, V: 24, n: 1, T: 25 });
  const [u, setU] = useWorkspace<{ P: PressureUnit; V: VolumeUnit; T: 'K' | 'C' }>('calc.gasUnits', { P: 'bar', V: 'L', T: 'C' });
  const { r, err } = attempt(() => idealGas({ P: num(v.P), V: num(v.V), n: num(v.n), T: num(v.T) }, u, solve));
  const NAMES: Record<GasSolveFor, string> = { P: 'Pressure', V: 'Volume', n: 'Amount', T: 'Temperature' };
  const unit = { P: u.P, V: { L: 'L', mL: 'mL', uL: 'µL', m3: 'm³' }[u.V], n: 'mol', T: u.T === 'C' ? '°C' : 'K' }[solve];
  const field: Record<GasSolveFor, ReactNode> = {
    P: <UnitInput value={v.P} onChange={(P) => setV({ ...v, P })} unit={u.P} units={units(PRESSURE_UNITS)} onUnit={(P) => setU({ ...u, P })} />,
    V: <UnitInput value={v.V} onChange={(V) => setV({ ...v, V })} unit={u.V} units={units(VOLUME_UNITS)} onUnit={(V) => setU({ ...u, V })} />,
    n: <UnitInput value={v.n} onChange={(n) => setV({ ...v, n })} unit="mol" />,
    T: <UnitInput value={v.T} onChange={(T) => setV({ ...v, T })} unit={u.T} units={['C', 'K'] as const} onUnit={(T) => setU({ ...u, T })} />,
  };
  return (
    <Sheet side={<Steps steps={r?.steps} />}>
      <Field label="Looking for"><Select className="w-full sm:w-64" value={solve} onChange={(e) => setSolve(e.target.value as GasSolveFor)}>{units(NAMES).map((k) => <option key={k} value={k}>{NAMES[k]}</option>)}</Select></Field>
      <div className="grid gap-4 sm:grid-cols-3">{units(NAMES).filter((k) => k !== solve).map((k) => <Field key={k} label={NAMES[k]}>{field[k]}</Field>)}</div>
      <ErrorNote>{err}</ErrorNote>
      {r && <Result label={NAMES[solve]} value={fmt(r.values.result)} unit={unit}>Ideal gas, PV = nRT. Real gases deviate at high pressure and low temperature.</Result>}
    </Sheet>
  );
}
