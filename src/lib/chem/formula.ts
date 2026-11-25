import { ELEMENT_BY_SYMBOL } from '../../data/elements';

export type Composition = Record<string, number>;

export interface ParsedFormula {
  input: string;
  composition: Composition;
  charge: number;
}

export class FormulaError extends Error {}

const OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

/**
 * Parses chemical formulas such as `Ca(OH)2`, `K4[Fe(CN)6]`, `CuSO4·5H2O`,
 * `CuSO4*5H2O`, `SO4^2-`, `Fe+3` and `NH4+`. Hydrate dots may carry a
 * leading multiplier. Charges are read from a trailing `^2-`, `+3`, `2+`, `-`.
 */
export function parseFormula(raw: string): ParsedFormula {
  const input = raw.trim();
  if (!input) throw new FormulaError('Empty formula');
  let body = input.replace(/\s+/g, '');

  // Charge
  let charge = 0;
  const chargeMatch =
    body.match(/\^(\d*)([+-])$/) ||
    body.match(/\{(\d*)([+-])\}$/) ||
    body.match(/(?<=[A-Za-z)\]\d])([+-])(\d*)$/);
  if (chargeMatch) {
    let mag: string;
    let sign: string;
    if (chargeMatch[0].startsWith('^') || chargeMatch[0].startsWith('{')) {
      mag = chargeMatch[1];
      sign = chargeMatch[2];
    } else {
      sign = chargeMatch[1];
      mag = chargeMatch[2];
    }
    charge = (sign === '+' ? 1 : -1) * (mag ? parseInt(mag, 10) : 1);
    body = body.slice(0, body.length - chargeMatch[0].length);
  }

  const parts = body.split(/[·•.*]/);
  const composition: Composition = {};
  parts.forEach((part, idx) => {
    if (!part) throw new FormulaError('Empty hydrate segment');
    let mult = 1;
    let p = part;
    if (idx > 0) {
      const m = p.match(/^(\d+)/);
      if (m) {
        mult = parseInt(m[1], 10);
        p = p.slice(m[1].length);
      }
    }
    const comp = parseGroup(p);
    for (const [el, n] of Object.entries(comp)) composition[el] = (composition[el] ?? 0) + n * mult;
  });
  return { input, composition, charge };
}

function parseGroup(s: string): Composition {
  let i = 0;
  const stack: { comp: Composition; close: string }[] = [{ comp: {}, close: '' }];

  const readNum = (): number => {
    const m = s.slice(i).match(/^\d+/);
    if (!m) return 1;
    i += m[0].length;
    const n = parseInt(m[0], 10);
    if (n === 0) throw new FormulaError('Zero subscript is not allowed');
    return n;
  };

  while (i < s.length) {
    const ch = s[i];
    if (ch in OPEN) {
      stack.push({ comp: {}, close: OPEN[ch] });
      i++;
    } else if (ch === ')' || ch === ']' || ch === '}') {
      const top = stack.pop();
      if (!top || top.close !== ch || stack.length === 0) throw new FormulaError(`Unbalanced '${ch}'`);
      i++;
      const n = readNum();
      const parent = stack[stack.length - 1].comp;
      for (const [el, c] of Object.entries(top.comp)) parent[el] = (parent[el] ?? 0) + c * n;
    } else if (/[A-Z]/.test(ch)) {
      const m = s.slice(i).match(/^[A-Z][a-z]?/)!;
      let sym = m[0];
      // Prefer the two letter symbol only if it exists
      if (sym.length === 2 && !ELEMENT_BY_SYMBOL[sym]) sym = sym[0];
      if (!ELEMENT_BY_SYMBOL[sym]) throw new FormulaError(`Unknown element '${sym}'`);
      i += sym.length;
      const n = readNum();
      const top = stack[stack.length - 1].comp;
      top[sym] = (top[sym] ?? 0) + n;
    } else {
      throw new FormulaError(`Unexpected character '${ch}' at position ${i + 1}`);
    }
  }
  if (stack.length !== 1) throw new FormulaError('Unclosed bracket');
  return stack[0].comp;
}

export interface MassBreakdownRow {
  symbol: string;
  count: number;
  atomicMass: number;
  subtotal: number;
  massFraction: number;
}

export function molarMass(formula: string | ParsedFormula): number {
  const p = typeof formula === 'string' ? parseFormula(formula) : formula;
  return Object.entries(p.composition).reduce((s, [el, n]) => s + ELEMENT_BY_SYMBOL[el].mass * n, 0);
}

export function massBreakdown(formula: string): { total: number; rows: MassBreakdownRow[]; parsed: ParsedFormula } {
  const parsed = parseFormula(formula);
  const total = molarMass(parsed);
  const rows = Object.entries(parsed.composition).map(([symbol, count]) => {
    const atomicMass = ELEMENT_BY_SYMBOL[symbol].mass;
    const subtotal = atomicMass * count;
    return { symbol, count, atomicMass, subtotal, massFraction: subtotal / total };
  });
  return { total, rows, parsed };
}

/** Hill notation: C first, H second, then alphabetical. Without carbon all alphabetical. */
export function hillFormula(comp: Composition): string {
  const keys = Object.keys(comp).filter((k) => comp[k] > 0);
  const order = keys.includes('C')
    ? ['C', ...(keys.includes('H') ? ['H'] : []), ...keys.filter((k) => k !== 'C' && k !== 'H').sort()]
    : keys.sort();
  return order.map((k) => k + (comp[k] === 1 ? '' : comp[k])).join('');
}
