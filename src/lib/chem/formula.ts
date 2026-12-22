import { ELEMENT_BY_SYMBOL } from '../../data/elements';

export type Composition = Record<string, number>;

export interface ParsedFormula {
  input: string;
  composition: Composition;
  charge: number;
}

export class FormulaError extends Error {}

const OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

const SUPER: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-' };

export interface SplitFormula {
  body: string;
  charge: number;
  /** aq, s, l or g when the formula carried a state symbol */
  state?: string;
}

/** Oxidation states an element is known in, for example [2, 3] for iron. */
function oxidationStates(symbol: string): number[] {
  return (ELEMENT_BY_SYMBOL[symbol]?.ox ?? '').split(',').map((x) => Number(x.replace('−', '-').replace('+', ''))).filter((x) => x !== 0 && Number.isFinite(x));
}

/**
 * Separates a formula from its charge and state symbol.
 *
 * Explicit forms are read literally: `SO4^2-`, `SO4 2-`, `SO₄²⁻`, `Fe+3`.
 * The plain form `Fe3+` is ambiguous, because the digit can be a count or a
 * charge. It is read the way chemists write it:
 * - One element and one digit is a charge if the element has that oxidation
 *   state (Fe3+, Ca2+, O2-), otherwise a count (I3-, H2+).
 * - After a square bracket the digit is a charge ([Fe(CN)6]3-).
 * - With two or more digits the last one is the charge (SO42-, Hg22+),
 *   unless they follow hydrogen (C6H12+).
 * - Every other digit is a count (NH4+, NO3-, MnO4-).
 */
export function splitCharge(raw: string): SplitFormula {
  let s = raw
    .trim()
    .replace(/[−–]/g, '-')
    .replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080))
    .replace(/[⁰¹²³⁴-⁹]*[⁺⁻]$/, (m) => '^' + [...m].map((c) => SUPER[c]).join(''));
  let state: string | undefined;
  const st = s.match(/\s*\((aq|s|l|g)\)$/);
  if (st) {
    state = st[1];
    s = s.slice(0, -st[0].length);
  }
  if (/^e\s*\^?-$/.test(s)) return { body: 'e', charge: -1, state };
  const done = (cut: number, mag: string, sign: string): SplitFormula => ({ body: s.slice(0, s.length - cut).replace(/\s+/g, ''), charge: (sign === '+' ? 1 : -1) * (mag ? parseInt(mag, 10) : 1), state });

  const explicit = s.match(/\^\{?(\d*)([+-])\}?$/) ?? s.match(/\{(\d*)([+-])\}$/) ?? s.match(/(?<=\S)\s+(\d*)([+-])$/);
  if (explicit) return done(explicit[0].length, explicit[1], explicit[2]);
  const signFirst = s.match(/(?<=[A-Za-z)\]\d])([+-])(\d+)$/);
  if (signFirst) return done(signFirst[0].length, signFirst[2], signFirst[1]);

  const plain = s.match(/^(.*?[A-Za-z)\]])(\d*)([+-])$/);
  if (!plain) return { body: s.replace(/\s+/g, ''), charge: 0, state };
  const [, head, digits, sign] = plain;
  const single = /^[A-Z][a-z]?$/.test(head);
  let chargeDigits = '';
  if (digits.length === 1) {
    const q = Number(digits) * (sign === '+' ? 1 : -1);
    if (head.endsWith(']') || (single && oxidationStates(head).includes(q))) chargeDigits = digits;
  } else if (digits.length > 1 && !/H$/.test(head) && !digits.endsWith('0')) {
    chargeDigits = digits.slice(-1);
  }
  return done(chargeDigits.length + 1, chargeDigits, sign);
}

/**
 * Parses chemical formulas such as `Ca(OH)2`, `K4[Fe(CN)6]`, `CuSO4·5H2O`,
 * `Fe3+`, `SO4^2-`, `NaCl(aq)` and the electron `e-`. Hydrate dots may carry a
 * leading multiplier. See splitCharge for how charges are read.
 */
export function parseFormula(raw: string): ParsedFormula {
  const input = raw.trim();
  if (!input) throw new FormulaError('Enter a formula');
  const { body, charge } = splitCharge(input);
  if (body === 'e') return { input, composition: {}, charge };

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
      throw new FormulaError(/[a-z]/.test(ch) ? `'${ch}' does not start an element. Element symbols begin with a capital letter` : `Unexpected character '${ch}'`);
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
