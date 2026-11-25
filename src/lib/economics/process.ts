/**
 * Levelized cost models for electrolytic hydrogen and green ammonia.
 * Annualised CAPEX uses the capital recovery factor, all money in EUR (real terms).
 */

export const H2_LHV_KWH_PER_KG = 33.33;
/** Stoichiometric H2 demand of ammonia, 3 H2 per 2 NH3: 3·2.016 / (2·17.031) */
export const H2_PER_NH3 = (3 * 2.016) / (2 * 17.031);

export function crf(rate: number, years: number): number {
  if (rate === 0) return 1 / years;
  const f = (1 + rate) ** years;
  return (rate * f) / (f - 1);
}

export interface H2Inputs {
  electricityPrice: number; // EUR/MWh
  capacityFactor: number; // 0..1
  efficiencyLHV: number; // 0..1, system efficiency on LHV basis
  capexPerKw: number; // EUR/kW installed electrolyser system
  fixedOmPct: number; // % of CAPEX per year
  stackReplacementPct: number; // % of CAPEX, once mid-life, annualised
  wacc: number; // 0..1
  lifetime: number; // years
  waterCostPerKg: number; // EUR per kg H2 (purified water, ~10 L/kg)
  sizeMw: number;
}

export const H2_DEFAULTS: H2Inputs = {
  electricityPrice: 55,
  capacityFactor: 0.5,
  efficiencyLHV: 0.64,
  capexPerKw: 1800,
  fixedOmPct: 3,
  stackReplacementPct: 25,
  wacc: 0.07,
  lifetime: 20,
  waterCostPerKg: 0.03,
  sizeMw: 100,
};

export interface H2Result {
  lcoh: number; // EUR/kg
  breakdown: { capex: number; om: number; stack: number; electricity: number; water: number };
  sec: number; // kWh/kg
  annualKg: number;
  annualTonnes: number;
  capexTotal: number;
  crf: number;
}

export function lcoh(i: H2Inputs): H2Result {
  const sec = H2_LHV_KWH_PER_KG / i.efficiencyLHV;
  const kw = i.sizeMw * 1000;
  const annualKg = (kw * 8760 * i.capacityFactor) / sec;
  const capexTotal = i.capexPerKw * kw;
  const f = crf(i.wacc, i.lifetime);
  // stack replacement in the middle of the lifetime, discounted and annualised
  const stackPv = (capexTotal * (i.stackReplacementPct / 100)) / (1 + i.wacc) ** (i.lifetime / 2);
  const breakdown = {
    capex: (capexTotal * f) / annualKg,
    om: (capexTotal * (i.fixedOmPct / 100)) / annualKg,
    stack: (stackPv * f) / annualKg,
    electricity: (sec * i.electricityPrice) / 1000,
    water: i.waterCostPerKg,
  };
  const total = Object.values(breakdown).reduce((a, b) => a + b, 0);
  return { lcoh: total, breakdown, sec, annualKg, annualTonnes: annualKg / 1000, capexTotal, crf: f };
}

/** Electricity price at which green H2 matches a given benchmark cost. */
export function breakEvenElectricity(i: H2Inputs, targetLcoh: number): number {
  const r = lcoh({ ...i, electricityPrice: 0 });
  return ((targetLcoh - r.lcoh) * 1000) / r.sec;
}

export interface GreyInputs {
  gasPrice: number; // EUR/MWh (HHV)
  co2Price: number; // EUR/t
}
export const GREY_DEFAULTS: GreyInputs = { gasPrice: 35, co2Price: 80 };

/**
 * Steam methane reforming benchmark. About 0.045 MWh of gas per kg H2 including
 * process fuel, about 9 kg CO2 per kg H2, and roughly 0.25 EUR/kg of other costs.
 */
export function greyH2(g: GreyInputs) {
  const gas = 0.045 * g.gasPrice;
  const co2 = (9.0 * g.co2Price) / 1000;
  const other = 0.25;
  return { cost: gas + co2 + other, gas, co2, other };
}

export interface NH3Inputs {
  hbCapexPerTpa: number; // EUR per t/a NH3 capacity (ASU plus synthesis loop)
  hbPowerMwhPerT: number; // MWh/t NH3 for ASU, compression and loop
  hbOmPct: number;
}
export const NH3_DEFAULTS: NH3Inputs = { hbCapexPerTpa: 900, hbPowerMwhPerT: 0.64, hbOmPct: 2.5 };

export function lcoa(h2: H2Inputs, n: NH3Inputs) {
  const h = lcoh(h2);
  const tNh3 = h.annualKg / (H2_PER_NH3 * 1000);
  const capex = n.hbCapexPerTpa * tNh3;
  const f = crf(h2.wacc, h2.lifetime);
  const breakdown = {
    hydrogen: h.lcoh * H2_PER_NH3 * 1000,
    synthesisCapex: (capex * f) / tNh3,
    synthesisOm: (capex * n.hbOmPct) / 100 / tNh3,
    power: n.hbPowerMwhPerT * h2.electricityPrice,
  };
  return { lcoa: Object.values(breakdown).reduce((a, b) => a + b, 0), breakdown, tonnesPerYear: tNh3 };
}

export type SensKey = 'electricityPrice' | 'capacityFactor' | 'efficiencyLHV' | 'capexPerKw' | 'wacc' | 'lifetime';
export const SENS_LABELS: Record<SensKey, string> = {
  electricityPrice: 'Electricity price',
  capacityFactor: 'Capacity factor',
  efficiencyLHV: 'Efficiency',
  capexPerKw: 'Electrolyser CAPEX',
  wacc: 'WACC',
  lifetime: 'Lifetime',
};

/** One-at-a-time sensitivity of LCOH to ±delta on each input, sorted by swing. */
export function tornado(i: H2Inputs, delta = 0.2) {
  const base = lcoh(i).lcoh;
  return (Object.keys(SENS_LABELS) as SensKey[])
    .map((k) => {
      const clampCf = (v: number) => (k === 'capacityFactor' || k === 'efficiencyLHV' ? Math.min(0.99, v) : v);
      const lo = lcoh({ ...i, [k]: clampCf(i[k] * (1 - delta)) }).lcoh;
      const hi = lcoh({ ...i, [k]: clampCf(i[k] * (1 + delta)) }).lcoh;
      return { key: k, label: SENS_LABELS[k], low: lo - base, high: hi - base, swing: Math.abs(hi - lo) };
    })
    .sort((a, b) => b.swing - a.swing);
}
