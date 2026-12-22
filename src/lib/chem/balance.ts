import { Fraction, lcm, gcd } from './fraction';
import { parseFormula, type ParsedFormula } from './formula';

export interface Species {
  formula: string;
  parsed: ParsedFormula;
  side: 'reactant' | 'product';
}

export interface BalanceResult {
  reactants: { formula: string; coef: number }[];
  products: { formula: string; coef: number }[];
  equation: string;
  matrix: { elements: string[]; species: string[]; rows: number[][] };
  verification: { element: string; left: number; right: number }[];
}

export class BalanceError extends Error {}

export function splitEquation(eq: string): { left: string[]; right: string[] } {
  const parts = eq.replace(/[−–]/g, '-').split(/\s*(?:<=>|<->|⇌|-+>|→|⟶|=>|=)\s*/);
  if (parts.length !== 2) throw new BalanceError('Write one arrow between both sides, for example H2 + O2 -> H2O');
  // A '+' separates species only when the next token starts a new formula,
  // so ion charges like Fe3+, NH4+ or H+ (aq) survive.
  const split = (side: string) =>
    side
      .split(/\+(?!\s*\((?:aq|s|l|g)\))(?=\s*\d*\s*(?:[A-Z([{]|e\s*\^?-|e⁻))/)
      .map((s) => s.trim().replace(/^\d+\s*(?=[A-Z([e])/, '')) // strip user supplied coefficients
      .filter(Boolean);
  const left = split(parts[0]);
  const right = split(parts[1]);
  if (!left.length || !right.length) throw new BalanceError('Both sides need at least one species');
  return { left, right };
}

/**
 * Balances a chemical equation by computing the null space of the
 * element/charge composition matrix with exact rational Gauss-Jordan
 * elimination. Products enter the matrix with negative sign.
 */
export function balanceEquation(eq: string): BalanceResult {
  const { left, right } = splitEquation(eq);
  const species: Species[] = [
    ...left.map((f) => ({ formula: f, parsed: parseFormula(f), side: 'reactant' as const })),
    ...right.map((f) => ({ formula: f, parsed: parseFormula(f), side: 'product' as const })),
  ];

  const elements = Array.from(new Set(species.flatMap((s) => Object.keys(s.parsed.composition))));
  const hasCharge = species.some((s) => s.parsed.charge !== 0);
  const rowLabels = hasCharge ? [...elements, 'charge'] : elements;

  const intRows = rowLabels.map((el) =>
    species.map((s) => {
      const v = el === 'charge' ? s.parsed.charge : s.parsed.composition[el] ?? 0;
      return s.side === 'reactant' ? v : -v;
    }),
  );

  for (const el of elements) {
    const onLeft = species.some((s) => s.side === 'reactant' && s.parsed.composition[el]);
    const onRight = species.some((s) => s.side === 'product' && s.parsed.composition[el]);
    if (onLeft !== onRight) throw new BalanceError(`Element ${el} appears on only one side`);
  }

  const n = species.length;
  const M = intRows.map((r) => r.map((v) => new Fraction(BigInt(v))));
  const pivots = rref(M);
  const free = [...Array(n).keys()].filter((c) => !pivots.includes(c));
  if (free.length === 0) throw new BalanceError('Only the trivial solution exists. Check the formulas.');
  if (free.length > 1)
    throw new BalanceError(
      `The equation has ${free.length} independent solutions. It combines several reactions; split it up.`,
    );

  const f = free[0];
  const sol: Fraction[] = Array(n).fill(Fraction.ZERO);
  sol[f] = Fraction.ONE;
  pivots.forEach((pc, r) => {
    sol[pc] = M[r][f].neg();
  });
  const L = sol.reduce((acc, x) => lcm(acc, x.d), 1n);
  let ints = sol.map((x) => (x.n * L) / x.d);
  const g = ints.reduce((acc, x) => gcd(acc, x), 0n);
  ints = ints.map((x) => x / g);
  if (ints.every((x) => x <= 0n)) ints = ints.map((x) => -x);
  if (ints.some((x) => x <= 0n))
    throw new BalanceError('No solution with all positive coefficients. Check which side each species is on.');

  const coefs = ints.map(Number);
  const reactants = species.flatMap((s, i) => (s.side === 'reactant' ? [{ formula: s.formula, coef: coefs[i] }] : []));
  const products = species.flatMap((s, i) => (s.side === 'product' ? [{ formula: s.formula, coef: coefs[i] }] : []));
  const fmt = (arr: { formula: string; coef: number }[]) =>
    arr.map((x) => (x.coef === 1 ? '' : x.coef + ' ') + x.formula).join(' + ');

  const verification = rowLabels.map((el, r) => {
    let lv = 0;
    let rv = 0;
    intRows[r].forEach((v, i) => {
      if (species[i].side === 'reactant') lv += v * coefs[i];
      else rv += -v * coefs[i];
    });
    return { element: el, left: lv, right: rv };
  });

  return {
    reactants,
    products,
    equation: `${fmt(reactants)} → ${fmt(products)}`,
    matrix: { elements: rowLabels, species: species.map((s) => s.formula), rows: intRows },
    verification,
  };
}

/** In-place reduced row echelon form. Returns the pivot column for each pivot row. */
function rref(M: Fraction[][]): number[] {
  const rows = M.length;
  const cols = rows ? M[0].length : 0;
  const pivots: number[] = [];
  let r = 0;
  for (let c = 0; c < cols && r < rows; c++) {
    let p = r;
    while (p < rows && M[p][c].isZero()) p++;
    if (p === rows) continue;
    [M[r], M[p]] = [M[p], M[r]];
    const pv = M[r][c];
    M[r] = M[r].map((x) => x.div(pv));
    for (let i = 0; i < rows; i++) {
      if (i === r || M[i][c].isZero()) continue;
      const factor = M[i][c];
      M[i] = M[i].map((x, j) => x.sub(factor.mul(M[r][j])));
    }
    pivots.push(c);
    r++;
  }
  M.length = r; // drop zero rows
  return pivots;
}
