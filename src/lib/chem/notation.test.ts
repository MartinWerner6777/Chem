import { describe, expect, it } from 'vitest';
import { molarMass, parseFormula } from './formula';
import { balanceEquation } from './balance';
import { limitingReagent, massForSolution, molarity, serialDilution } from './calculators';

const read = (f: string) => {
  const p = parseFormula(f);
  return [p.composition, p.charge];
};

describe('charges as chemists write them', () => {
  it.each([
    ['Fe3+', { Fe: 1 }, 3],
    ['Ca2+', { Ca: 1 }, 2],
    ['O2-', { O: 1 }, -2],
    ['I3-', { I: 3 }, -1],
    ['H+', { H: 1 }, 1],
    ['NH4+', { N: 1, H: 4 }, 1],
    ['NO3-', { N: 1, O: 3 }, -1],
    ['MnO4-', { Mn: 1, O: 4 }, -1],
    ['SO42-', { S: 1, O: 4 }, -2],
    ['SO4 2-', { S: 1, O: 4 }, -2],
    ['SO4^2-', { S: 1, O: 4 }, -2],
    ['SO₄²⁻', { S: 1, O: 4 }, -2],
    ['Cr2O72-', { Cr: 2, O: 7 }, -2],
    ['Hg22+', { Hg: 2 }, 2],
    ['Fe+3', { Fe: 1 }, 3],
    ['[Fe(CN)6]3-', { Fe: 1, C: 6, N: 6 }, -3],
    ['Al(OH)4-', { Al: 1, O: 4, H: 4 }, -1],
    ['C6H12+', { C: 6, H: 12 }, 1],
    ['e-', {}, -1],
  ])('%s', (f, comp, charge) => expect(read(f)).toEqual([comp, charge]));

  it('ignores state symbols', () => {
    expect(molarMass('NaCl(aq)')).toBeCloseTo(molarMass('NaCl'), 9);
    expect(read('Fe3+(aq)')).toEqual([{ Fe: 1 }, 3]);
  });
});

describe('ionic equations', () => {
  it.each([
    ['Cu + Ag+ -> Cu2+ + Ag', [1, 2], [1, 2]],
    ['MnO4- + Fe2+ + H+ -> Mn2+ + Fe3+ + H2O', [1, 5, 8], [1, 5, 4]],
    ['Cr2O72- + H+ + e- -> Cr3+ + H2O', [1, 14, 6], [2, 7]],
    ['Zn(s) + H+ (aq) -> Zn2+ (aq) + H2(g)', [1, 2], [1, 1]],
    ['Ag+ + Cl− → AgCl', [1, 1], [1]],
  ])('%s', (eq, left, right) => {
    const r = balanceEquation(eq);
    expect(r.reactants.map((x) => x.coef)).toEqual(left);
    expect(r.products.map((x) => x.coef)).toEqual(right);
  });
});

describe('impossible inputs are rejected', () => {
  it('negative or missing amounts', () => {
    expect(() => molarity({ formula: 'NaCl', mass: -5, massUnit: 'g', volume: 1, volumeUnit: 'L' })).toThrow(/Mass/);
    expect(() => massForSolution({ formula: 'NaCl', conc: 0, concUnit: 'M', volume: 1, volumeUnit: 'L' })).toThrow(/Concentration/);
    expect(() => limitingReagent('H2 + O2 -> H2O', [{ formula: 'H2', mass: -1 }], 'H2O')).toThrow(/H2/);
    expect(() => limitingReagent('H2 + O2 -> H2O', [{ formula: 'H2', mass: 1 }], 'H2O', -1)).toThrow(/yield/);
    expect(() => serialDilution(1, 10, 0)).toThrow(/steps/);
  });
});
