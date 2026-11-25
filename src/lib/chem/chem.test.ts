import { describe, it, expect } from 'vitest';
import { parseFormula, molarMass, hillFormula } from './formula';
import { balanceEquation } from './balance';
import { dilution, pH, molarity, limitingReagent, idealGas, serialDilution } from './calculators';
import { esolLogS, lipinski } from './esol';

describe('formula parser', () => {
  it('parses simple and nested formulas', () => {
    expect(parseFormula('H2O').composition).toEqual({ H: 2, O: 1 });
    expect(parseFormula('Ca(OH)2').composition).toEqual({ Ca: 1, O: 2, H: 2 });
    expect(parseFormula('K4[Fe(CN)6]').composition).toEqual({ K: 4, Fe: 1, C: 6, N: 6 });
    expect(parseFormula('Al2(SO4)3').composition).toEqual({ Al: 2, S: 3, O: 12 });
  });
  it('parses hydrates', () => {
    expect(parseFormula('CuSO4·5H2O').composition).toEqual({ Cu: 1, S: 1, O: 9, H: 10 });
    expect(parseFormula('CuSO4*5H2O').composition).toEqual(parseFormula('CuSO4·5H2O').composition);
  });
  it('parses charges', () => {
    expect(parseFormula('SO4^2-').charge).toBe(-2);
    expect(parseFormula('NH4+').charge).toBe(1);
    expect(parseFormula('Fe+3').charge).toBe(3);
    expect(parseFormula('MnO4-').composition).toEqual({ Mn: 1, O: 4 });
  });
  it('rejects bad input', () => {
    expect(() => parseFormula('Xx2')).toThrow();
    expect(() => parseFormula('Ca(OH2')).toThrow();
    expect(() => parseFormula('H2O)')).toThrow();
  });
  it('builds Hill formulas', () => {
    expect(hillFormula({ O: 1, C: 2, H: 6 })).toBe('C2H6O');
    expect(hillFormula({ S: 1, O: 4, H: 2 })).toBe('H2O4S');
  });
});

describe('molar mass', () => {
  it('matches reference values', () => {
    expect(molarMass('H2O')).toBeCloseTo(18.015, 3);
    expect(molarMass('NaCl')).toBeCloseTo(58.44, 2);
    expect(molarMass('C6H12O6')).toBeCloseTo(180.156, 3);
    expect(molarMass('CuSO4·5H2O')).toBeCloseTo(249.68, 1);
    expect(molarMass('C9H8O4')).toBeCloseTo(180.159, 3);
  });
});

describe('equation balancing', () => {
  const coefs = (eq: string) => {
    const r = balanceEquation(eq);
    return [...r.reactants, ...r.products].map((x) => x.coef);
  };
  it('balances combustion', () => {
    expect(coefs('H2 + O2 -> H2O')).toEqual([2, 1, 2]);
    expect(coefs('C3H8 + O2 -> CO2 + H2O')).toEqual([1, 5, 3, 4]);
    expect(coefs('C6H12O6 + O2 = CO2 + H2O')).toEqual([1, 6, 6, 6]);
  });
  it('balances Haber-Bosch and without spaces', () => {
    expect(coefs('N2+H2->NH3')).toEqual([1, 3, 2]);
  });
  it('balances redox with charges', () => {
    expect(coefs('MnO4- + Fe+2 + H+ -> Mn+2 + Fe+3 + H2O')).toEqual([1, 5, 8, 1, 5, 4]);
  });
  it('balances complex salts', () => {
    expect(coefs('KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2')).toEqual([2, 16, 2, 2, 8, 5]);
    expect(coefs('Ca3(PO4)2 + SiO2 + C -> CaSiO3 + P4 + CO')).toEqual([2, 6, 10, 6, 1, 10]);
  });
  it('verifies conservation', () => {
    const r = balanceEquation('Fe2O3 + CO -> Fe + CO2');
    r.verification.forEach((v) => expect(v.left).toBe(v.right));
  });
  it('rejects impossible equations', () => {
    expect(() => balanceEquation('H2 -> O2')).toThrow();
  });
});

describe('dilution and solutions', () => {
  it('solves c1V1 = c2V2 for each unknown', () => {
    expect(dilution({ c1: 2, V1: 50, V2: 200 }, 'c2').values.result).toBeCloseTo(0.5);
    expect(dilution({ c1: 12, c2: 1, V2: 500 }, 'V1').values.result).toBeCloseTo(41.6667, 3);
  });
  it('computes molarity', () => {
    const r = molarity({ formula: 'NaCl', mass: 5.844, massUnit: 'g', volume: 100, volumeUnit: 'mL' });
    expect(r.values.M).toBeCloseTo(1.0, 3);
  });
  it('builds serial dilutions', () => {
    const s = serialDilution(1, 10, 3);
    expect(s[3].conc).toBeCloseTo(0.001);
  });
});

describe('pH', () => {
  it('strong acid and base', () => {
    expect(pH('strong-acid', 0.01).values.pH).toBeCloseTo(2, 4);
    expect(pH('strong-base', 0.01).values.pH).toBeCloseTo(12, 4);
  });
  it('very dilute strong acid stays below 7', () => {
    const v = pH('strong-acid', 1e-8).values.pH;
    expect(v).toBeLessThan(7);
    expect(v).toBeCloseTo(6.978, 2);
  });
  it('weak acid acetic 0.1 M', () => {
    expect(pH('weak-acid', 0.1, 1.8e-5).values.pH).toBeCloseTo(2.8753, 3) // exact quadratic; √(Ka·C) gives 2.872;
  });
  it('weak base ammonia 0.1 M', () => {
    expect(pH('weak-base', 0.1, 1.8e-5).values.pH).toBeCloseTo(11.1247, 3);
  });
});

describe('limiting reagent', () => {
  it('finds limiting reagent in water synthesis', () => {
    const r = limitingReagent('H2 + O2 -> H2O', [
      { formula: 'H2', mass: 4 },
      { formula: 'O2', mass: 64 },
    ], 'H2O', 30);
    expect(r.limiting).toBe('H2');
    expect(r.theoretical).toBeCloseTo(35.73, 1);
    expect(r.percent).toBeCloseTo(83.96, 0);
  });
});

describe('ideal gas', () => {
  it('molar volume at STP', () => {
    const r = idealGas({ P: 1, n: 1, T: 0 }, { P: 'atm', V: 'L', T: 'C' }, 'V');
    expect(r.values.result).toBeCloseTo(22.414, 2);
  });
});

describe('ESOL and Lipinski', () => {
  it('reproduces the Delaney equation', () => {
    // benzene: logP 1.69 (Crippen), MW 78.11, RB 0, AP 1
    const logS = esolLogS({ logP: 1.6866, mw: 78.114, rotatableBonds: 0, aromaticProportion: 1 });
    expect(logS).toBeCloseTo(0.16 - 0.63 * 1.6866 - 0.0062 * 78.114 - 0.74, 6);
    expect(logS).toBeCloseTo(-2.126, 2); // experimental benzene log S is −1.64
  });
  it('flags rule of five violations', () => {
    expect(lipinski({ mw: 180, logP: 1.3, hbd: 1, hba: 4 }).violations).toBe(0);
    expect(lipinski({ mw: 900, logP: 7, hbd: 6, hba: 12 }).druglike).toBe(false);
  });
});
