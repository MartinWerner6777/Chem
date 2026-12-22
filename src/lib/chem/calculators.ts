import { molarMass } from './formula';
import { balanceEquation } from './balance';

/** Every calculator returns its result together with a transparent step list. */
export interface CalcStep {
  label: string;
  expr: string;
  value?: string;
}
export interface CalcResult<T = Record<string, number>> {
  values: T;
  steps: CalcStep[];
  formula: string;
}

export const R_GAS = 8.314462618; // J/(mol K), CODATA 2018 exact
export const KW_25C = 1.0e-14;

export const fmt = (x: number, sig = 5): string => {
  if (!Number.isFinite(x)) return String(x);
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e5 || a < 1e-3) return x.toExponential(sig - 1);
  return Number(x.toPrecision(sig)).toString();
};

// ----- Unit conversion -----
export const VOLUME_UNITS = { L: 1, mL: 1e-3, uL: 1e-6, m3: 1000 } as const;
export const MASS_UNITS = { g: 1, mg: 1e-3, kg: 1000, ug: 1e-6 } as const;
export const CONC_UNITS = { M: 1, mM: 1e-3, uM: 1e-6, nM: 1e-9 } as const;
export const PRESSURE_UNITS = { Pa: 1, kPa: 1e3, bar: 1e5, atm: 101325, mmHg: 133.322387415 } as const;
export type VolumeUnit = keyof typeof VOLUME_UNITS;
export type MassUnit = keyof typeof MASS_UNITS;
export type ConcUnit = keyof typeof CONC_UNITS;
export type PressureUnit = keyof typeof PRESSURE_UNITS;

const positive = (v: number, name: string) => {
  if (!(Number.isFinite(v) && v > 0)) throw new Error(`${name} must be greater than zero`);
};

// ----- Molarity -----
export function molarity(opts: { formula: string; mass: number; massUnit: MassUnit; volume: number; volumeUnit: VolumeUnit }): CalcResult<{ M: number; n: number; Mw: number }> {
  positive(opts.mass, 'Mass');
  positive(opts.volume, 'Volume');
  const Mw = molarMass(opts.formula);
  const g = opts.mass * MASS_UNITS[opts.massUnit];
  const L = opts.volume * VOLUME_UNITS[opts.volumeUnit];
  const n = g / Mw;
  const M = n / L;
  return {
    formula: 'c = n / V = m / (M · V)',
    values: { M, n, Mw },
    steps: [
      { label: 'Molar mass', expr: `M(${opts.formula})`, value: `${fmt(Mw, 6)} g/mol` },
      { label: 'Mass to grams', expr: `${opts.mass} ${opts.massUnit} × ${MASS_UNITS[opts.massUnit]}`, value: `${fmt(g)} g` },
      { label: 'Volume to litres', expr: `${opts.volume} ${opts.volumeUnit} × ${VOLUME_UNITS[opts.volumeUnit]}`, value: `${fmt(L)} L` },
      { label: 'Amount', expr: `n = ${fmt(g)} g ÷ ${fmt(Mw, 6)} g/mol`, value: `${fmt(n)} mol` },
      { label: 'Concentration', expr: `c = ${fmt(n)} mol ÷ ${fmt(L)} L`, value: `${fmt(M)} mol/L` },
    ],
  };
}

/** Mass needed to prepare a target concentration. */
export function massForSolution(opts: { formula: string; conc: number; concUnit: ConcUnit; volume: number; volumeUnit: VolumeUnit }): CalcResult<{ g: number; n: number; Mw: number }> {
  positive(opts.conc, 'Concentration');
  positive(opts.volume, 'Volume');
  const Mw = molarMass(opts.formula);
  const c = opts.conc * CONC_UNITS[opts.concUnit];
  const L = opts.volume * VOLUME_UNITS[opts.volumeUnit];
  const n = c * L;
  const g = n * Mw;
  return {
    formula: 'm = c · V · M',
    values: { g, n, Mw },
    steps: [
      { label: 'Molar mass', expr: `M(${opts.formula})`, value: `${fmt(Mw, 6)} g/mol` },
      { label: 'Concentration', expr: `${opts.conc} ${opts.concUnit}`, value: `${fmt(c)} mol/L` },
      { label: 'Volume', expr: `${opts.volume} ${opts.volumeUnit}`, value: `${fmt(L)} L` },
      { label: 'Amount', expr: `n = ${fmt(c)} × ${fmt(L)}`, value: `${fmt(n)} mol` },
      { label: 'Mass', expr: `m = ${fmt(n)} × ${fmt(Mw, 6)}`, value: `${fmt(g)} g` },
    ],
  };
}

// ----- Dilution c1V1 = c2V2 -----
export type DilutionSolveFor = 'c1' | 'V1' | 'c2' | 'V2';
export function dilution(known: { c1?: number; V1?: number; c2?: number; V2?: number }, solveFor: DilutionSolveFor): CalcResult<{ result: number }> {
  const { c1, V1, c2, V2 } = known;
  const need = (v: number | undefined, name: string) => {
    if (v === undefined || !Number.isFinite(v) || v <= 0) throw new Error(`${name} must be a positive number`);
    return v;
  };
  let result: number;
  let expr: string;
  switch (solveFor) {
    case 'c1': result = (need(c2, 'c2') * need(V2, 'V2')) / need(V1, 'V1'); expr = `c1 = c2·V2 / V1 = ${c2}·${V2} / ${V1}`; break;
    case 'V1': result = (need(c2, 'c2') * need(V2, 'V2')) / need(c1, 'c1'); expr = `V1 = c2·V2 / c1 = ${c2}·${V2} / ${c1}`; break;
    case 'c2': result = (need(c1, 'c1') * need(V1, 'V1')) / need(V2, 'V2'); expr = `c2 = c1·V1 / V2 = ${c1}·${V1} / ${V2}`; break;
    case 'V2': result = (need(c1, 'c1') * need(V1, 'V1')) / need(c2, 'c2'); expr = `V2 = c1·V1 / c2 = ${c1}·${V1} / ${c2}`; break;
  }
  const steps: CalcStep[] = [
    { label: 'Conservation of solute', expr: 'n = c1·V1 = c2·V2' },
    { label: `Solve for ${solveFor}`, expr, value: fmt(result) },
  ];
  if (solveFor === 'V1' && V2 !== undefined) steps.push({ label: 'Solvent to add', expr: `V2 − V1 = ${V2} − ${fmt(result)}`, value: fmt(V2 - result) });
  if (solveFor === 'c1' || solveFor === 'c2') {
    if (solveFor === 'c2' && c1 !== undefined && result > c1) steps.push({ label: 'Warning', expr: 'c2 > c1 means concentration, not dilution' });
  }
  return { formula: 'c₁V₁ = c₂V₂', values: { result }, steps };
}

/** Serial dilution: each step dilutes by `factor`. */
export function serialDilution(c0: number, factor: number, steps: number) {
  positive(c0, 'Stock concentration');
  if (!(factor > 1)) throw new Error('The dilution factor must be greater than 1');
  if (!Number.isInteger(steps) || steps < 1 || steps > 20) throw new Error('Choose between 1 and 20 steps');
  return Array.from({ length: steps + 1 }, (_, i) => ({ step: i, conc: c0 / factor ** i, totalFactor: factor ** i }));
}

// ----- Limiting reagent and yield -----
export interface ReagentInput {
  formula: string;
  mass: number; // grams
}
export function limitingReagent(equation: string, reagents: ReagentInput[], product: string, actualYieldG?: number) {
  const bal = balanceEquation(equation);
  const steps: CalcStep[] = [{ label: 'Balanced equation', expr: bal.equation }];
  const prod = bal.products.find((p) => p.formula === product);
  if (!prod) throw new Error(`Product ${product} not found in equation`);
  const analyses = reagents.map((r) => {
    positive(r.mass, `Mass of ${r.formula}`);
    const sp = bal.reactants.find((x) => x.formula === r.formula);
    if (!sp) throw new Error(`Reactant ${r.formula} not found in equation`);
    const Mw = molarMass(r.formula);
    const n = r.mass / Mw;
    const extent = n / sp.coef;
    steps.push({ label: `n(${r.formula})`, expr: `${r.mass} g ÷ ${fmt(Mw, 6)} g/mol`, value: `${fmt(n)} mol` });
    steps.push({ label: `ξ(${r.formula})`, expr: `${fmt(n)} mol ÷ ${sp.coef}`, value: `${fmt(extent)} mol` });
    return { formula: r.formula, Mw, n, coef: sp.coef, extent };
  });
  if (!analyses.length) throw new Error('Provide at least one reactant mass');
  const limiting = analyses.reduce((a, b) => (b.extent < a.extent ? b : a));
  steps.push({ label: 'Limiting reagent', expr: `smallest extent ξ`, value: limiting.formula });
  const Mp = molarMass(product);
  const nProd = limiting.extent * prod.coef;
  const theoretical = nProd * Mp;
  steps.push({ label: `n(${product})`, expr: `${fmt(limiting.extent)} × ${prod.coef}`, value: `${fmt(nProd)} mol` });
  steps.push({ label: 'Theoretical yield', expr: `${fmt(nProd)} mol × ${fmt(Mp, 6)} g/mol`, value: `${fmt(theoretical)} g` });
  const excess = analyses
    .filter((a) => a !== limiting)
    .map((a) => {
      const used = limiting.extent * a.coef;
      const left = a.n - used;
      steps.push({ label: `Excess ${a.formula}`, expr: `${fmt(a.n)} − ${fmt(used)} mol`, value: `${fmt(left)} mol = ${fmt(left * a.Mw)} g` });
      return { formula: a.formula, molLeft: left, gLeft: left * a.Mw };
    });
  let percent: number | undefined;
  if (actualYieldG !== undefined && actualYieldG < 0) throw new Error('The actual yield cannot be negative');
  if (actualYieldG !== undefined && actualYieldG > 0) {
    percent = (actualYieldG / theoretical) * 100;
    steps.push({ label: 'Percent yield', expr: `${actualYieldG} g ÷ ${fmt(theoretical)} g × 100`, value: `${fmt(percent, 4)} %` });
  }
  return { balanced: bal, analyses, limiting: limiting.formula, theoretical, nProduct: nProd, excess, percent, steps };
}

// ----- pH -----
export type AcidBaseKind = 'strong-acid' | 'strong-base' | 'weak-acid' | 'weak-base';

/**
 * Exact pH of a monoprotic acid/base solution including water autoionization.
 * Strong:  [H+]² − C[H+] − Kw = 0
 * Weak acid (charge + mass balance): [H+]³ + Ka[H+]² − (Ka·C + Kw)[H+] − Ka·Kw = 0
 * Bases are solved symmetrically for [OH−] with Kb.
 */
export function pH(kind: AcidBaseKind, C: number, K?: number, Kw = KW_25C): CalcResult<{ pH: number; pOH: number; H: number; OH: number; alpha?: number; approxPH?: number }> {
  if (!(C > 0)) throw new Error('Concentration must be positive');
  const steps: CalcStep[] = [];
  let x: number; // [H+] for acid, [OH-] for base
  const isAcid = kind.endsWith('acid');
  let alpha: number | undefined;
  let approxPH: number | undefined;
  let formula: string;
  if (kind.startsWith('strong')) {
    formula = isAcid ? '[H⁺]² − C[H⁺] − Kw = 0' : '[OH⁻]² − C[OH⁻] − Kw = 0';
    x = (C + Math.sqrt(C * C + 4 * Kw)) / 2;
    steps.push({ label: 'Full dissociation + water', expr: formula });
    steps.push({ label: isAcid ? '[H⁺]' : '[OH⁻]', expr: `(C + √(C² + 4Kw)) / 2`, value: `${fmt(x)} M` });
  } else {
    if (!(K && K > 0)) throw new Error(isAcid ? 'Ka must be positive' : 'Kb must be positive');
    formula = isAcid ? '[H⁺]³ + Ka[H⁺]² − (Ka·C + Kw)[H⁺] − Ka·Kw = 0' : '[OH⁻]³ + Kb[OH⁻]² − (Kb·C + Kw)[OH⁻] − Kb·Kw = 0';
    const f = (h: number) => h ** 3 + K * h * h - (K * C + Kw) * h - K * Kw;
    x = bisectLog(f, 1e-16, C + 1);
    alpha = (K / (K + x));
    const approx = Math.sqrt(K * C);
    approxPH = isAcid ? -Math.log10(approx) : 14 + Math.log10(approx);
    steps.push({ label: 'Charge and mass balance', expr: formula });
    steps.push({ label: 'Solve numerically (bisection on log scale)', expr: `${isAcid ? 'Ka' : 'Kb'} = ${fmt(K)}, C = ${fmt(C)} M`, value: `${fmt(x)} M` });
    steps.push({ label: 'Degree of dissociation', expr: `α = K / (K + x)`, value: `${fmt(alpha * 100, 4)} %` });
    steps.push({ label: 'Textbook check √(K·C)', expr: `x ≈ ${fmt(approx)} M`, value: `pH ≈ ${fmt(approxPH, 4)}` });
  }
  const H = isAcid ? x : Kw / x;
  const OH = isAcid ? Kw / x : x;
  const pHv = -Math.log10(H);
  const pKw = -Math.log10(Kw);
  steps.push({ label: 'pH', expr: `−log₁₀(${fmt(H)})`, value: fmt(pHv, 4) });
  steps.push({ label: 'pOH', expr: `pKw − pH = ${fmt(pKw, 4)} − ${fmt(pHv, 4)}`, value: fmt(pKw - pHv, 4) });
  return { formula, values: { pH: pHv, pOH: pKw - pHv, H, OH, alpha, approxPH }, steps };
}

function bisectLog(f: (x: number) => number, lo: number, hi: number): number {
  let a = Math.log10(lo);
  let b = Math.log10(hi);
  let fa = f(10 ** a);
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2;
    const fm = f(10 ** m);
    if (fm === 0) return 10 ** m;
    if (Math.sign(fm) === Math.sign(fa)) {
      a = m;
      fa = fm;
    } else b = m;
  }
  return 10 ** ((a + b) / 2);
}

// ----- Ideal gas law -----
export type GasSolveFor = 'P' | 'V' | 'n' | 'T';
export function idealGas(
  known: { P?: number; V?: number; n?: number; T?: number },
  units: { P: PressureUnit; V: VolumeUnit; T: 'K' | 'C' },
  solveFor: GasSolveFor,
): CalcResult<{ result: number; resultSI: number }> {
  const steps: CalcStep[] = [];
  const P = known.P !== undefined ? known.P * PRESSURE_UNITS[units.P] : undefined;
  const V = known.V !== undefined ? known.V * VOLUME_UNITS[units.V] * 1e-3 : undefined; // m³
  const T = known.T !== undefined ? (units.T === 'C' ? known.T + 273.15 : known.T) : undefined;
  const n = known.n;
  if (P !== undefined && solveFor !== 'P') steps.push({ label: 'P to Pa', expr: `${known.P} ${units.P}`, value: `${fmt(P)} Pa` });
  if (V !== undefined && solveFor !== 'V') steps.push({ label: 'V to m³', expr: `${known.V} ${units.V}`, value: `${fmt(V)} m³` });
  if (T !== undefined && solveFor !== 'T') steps.push({ label: 'T to K', expr: `${known.T} ${units.T === 'C' ? '°C + 273.15' : 'K'}`, value: `${fmt(T)} K` });
  const req = (v: number | undefined, name: string) => {
    if (v === undefined || !(v > 0)) throw new Error(`${name} must be positive`);
    return v;
  };
  let resultSI: number;
  let result: number;
  switch (solveFor) {
    case 'P': resultSI = (req(n, 'n') * R_GAS * req(T, 'T')) / req(V, 'V'); result = resultSI / PRESSURE_UNITS[units.P]; steps.push({ label: 'P = nRT / V', expr: `${fmt(n!)} × ${R_GAS} × ${fmt(T!)} ÷ ${fmt(V!)}`, value: `${fmt(resultSI)} Pa = ${fmt(result)} ${units.P}` }); break;
    case 'V': resultSI = (req(n, 'n') * R_GAS * req(T, 'T')) / req(P, 'P'); result = (resultSI * 1e3) / VOLUME_UNITS[units.V]; steps.push({ label: 'V = nRT / P', expr: `${fmt(n!)} × ${R_GAS} × ${fmt(T!)} ÷ ${fmt(P!)}`, value: `${fmt(resultSI)} m³ = ${fmt(result)} ${units.V}` }); break;
    case 'n': resultSI = (req(P, 'P') * req(V, 'V')) / (R_GAS * req(T, 'T')); result = resultSI; steps.push({ label: 'n = PV / RT', expr: `${fmt(P!)} × ${fmt(V!)} ÷ (${R_GAS} × ${fmt(T!)})`, value: `${fmt(result)} mol` }); break;
    case 'T': resultSI = (req(P, 'P') * req(V, 'V')) / (req(n, 'n') * R_GAS); result = units.T === 'C' ? resultSI - 273.15 : resultSI; steps.push({ label: 'T = PV / nR', expr: `${fmt(P!)} × ${fmt(V!)} ÷ (${fmt(n!)} × ${R_GAS})`, value: `${fmt(resultSI)} K${units.T === 'C' ? ` = ${fmt(result)} °C` : ''}` }); break;
  }
  return { formula: 'PV = nRT', values: { result, resultSI }, steps };
}
