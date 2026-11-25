import { ELEMENTS } from '../../data/elements';

const NOBLE: Record<string, number> = { He: 2, Ne: 10, Ar: 18, Kr: 36, Xe: 54, Rn: 86 };

/** Expands "[Ar]4s2 3d6" into orbital occupancies. */
export function expandConfig(config: string): { n: number; l: string; e: number }[] {
  let s = config.trim();
  const out: { n: number; l: string; e: number }[] = [];
  const core = s.match(/^\[(\w+)\]/);
  if (core) {
    const coreEl = ELEMENTS.find((e) => e.symbol === core[1]);
    if (coreEl && NOBLE[core[1]]) out.push(...expandConfig(coreEl.config));
    s = s.slice(core[0].length);
  }
  for (const m of s.matchAll(/(\d)([spdfg])(\d+)/g)) out.push({ n: +m[1], l: m[2], e: +m[3] });
  return out;
}

/** Electrons per shell n = 1..7 */
export function shellOccupancy(config: string): number[] {
  const shells: number[] = [];
  for (const o of expandConfig(config)) shells[o.n - 1] = (shells[o.n - 1] ?? 0) + o.e;
  return Array.from(shells, (x) => x ?? 0);
}

export function valenceElectrons(config: string): number {
  const orbs = expandConfig(config);
  if (!orbs.length) return 0;
  const maxN = Math.max(...orbs.map((o) => o.n));
  return orbs.filter((o) => o.n === maxN && (o.l === 's' || o.l === 'p')).reduce((a, o) => a + o.e, 0);
}
