/** Signal processing for 1D spectra and chromatograms. All functions are pure. */

export interface Point {
  x: number;
  y: number;
}

// ---------- linear algebra helpers ----------
/** Solves A x = b with Gaussian elimination and partial pivoting. */
export function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) throw new Error('Singular matrix');
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

// ---------- smoothing ----------
/** Savitzky–Golay convolution coefficients for the centre point (least squares polynomial fit). */
export function sgCoefficients(window: number, order: number): number[] {
  if (window % 2 === 0) window += 1;
  const m = (window - 1) / 2;
  if (order >= window) throw new Error('Polynomial order must be smaller than the window');
  // (JᵀJ)⁻¹ Jᵀ, first row gives smoothing coefficients
  const J = Array.from({ length: window }, (_, i) => Array.from({ length: order + 1 }, (_, p) => (i - m) ** p));
  const JTJ = Array.from({ length: order + 1 }, (_, a) => Array.from({ length: order + 1 }, (_, b) => J.reduce((s, row) => s + row[a] * row[b], 0)));
  const e0 = Array(order + 1).fill(0);
  e0[0] = 1;
  const c = solve(JTJ, e0); // first column of (JᵀJ)⁻¹, symmetric
  return J.map((row) => row.reduce((s, v, p) => s + v * c[p], 0));
}

/** Savitzky–Golay smoothing with mirrored edges. */
export function savitzkyGolay(y: number[], window = 11, order = 3): number[] {
  const n = y.length;
  if (n < 3) return [...y];
  window = Math.min(window % 2 ? window : window + 1, n % 2 ? n : n - 1);
  if (order >= window) order = window - 1;
  const coef = sgCoefficients(window, order);
  const m = (window - 1) / 2;
  const at = (i: number) => y[i < 0 ? -i : i >= n ? 2 * n - 2 - i : i];
  return y.map((_, i) => coef.reduce((s, c, k) => s + c * at(i + k - m), 0));
}

export function movingAverage(y: number[], window = 5): number[] {
  const h = Math.floor(window / 2);
  return y.map((_, i) => {
    let s = 0;
    let c = 0;
    for (let k = Math.max(0, i - h); k <= Math.min(y.length - 1, i + h); k++) {
      s += y[k];
      c++;
    }
    return s / c;
  });
}

// ---------- baseline ----------
/**
 * Asymmetric least squares baseline (Eilers and Boelens 2005).
 * Minimises Σ wᵢ(yᵢ − zᵢ)² + λ Σ (Δ²zᵢ)² with weights p for points above the
 * baseline and 1 − p below. The pentadiagonal system is solved directly in O(n).
 */
export function alsBaseline(y: number[], lambda = 1e5, p = 0.01, iterations = 10): number[] {
  const n = y.length;
  if (n < 5) return [...y];
  // D'D for second differences, as 5 diagonals
  const d0 = new Float64Array(n);
  const d1 = new Float64Array(n - 1);
  const d2 = new Float64Array(n - 2);
  for (let i = 0; i < n; i++) d0[i] = i === 0 || i === n - 1 ? 1 : i === 1 || i === n - 2 ? 5 : 6;
  for (let i = 0; i < n - 1; i++) d1[i] = i === 0 || i === n - 2 ? -2 : -4;
  for (let i = 0; i < n - 2; i++) d2[i] = 1;
  let w: Float64Array = new Float64Array(n).fill(1);
  let z: Float64Array = new Float64Array(n);
  for (let it = 0; it < iterations; it++) {
    const a = new Float64Array(n);
    for (let i = 0; i < n; i++) a[i] = w[i] + lambda * d0[i];
    const b = d1.map((v) => lambda * v);
    const c = d2.map((v) => lambda * v);
    const rhs = new Float64Array(n);
    for (let i = 0; i < n; i++) rhs[i] = w[i] * y[i];
    z = solvePentaSymmetric(a, b, c, rhs);
    const nw = new Float64Array(n);
    for (let i = 0; i < n; i++) nw[i] = y[i] > z[i] ? p : 1 - p;
    w = nw;
  }
  return Array.from(z);
}

/** LDLᵀ solve for a symmetric positive definite pentadiagonal matrix. */
function solvePentaSymmetric(a: Float64Array, b: Float64Array, c: Float64Array, r: Float64Array): Float64Array {
  const n = a.length;
  const d = new Float64Array(n);
  const l1 = new Float64Array(n);
  const l2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const bi1 = i >= 1 ? b[i - 1] : 0;
    const ci2 = i >= 2 ? c[i - 2] : 0;
    // L[i][i-2] = c[i-2]/d[i-2]
    l2[i] = i >= 2 ? ci2 / d[i - 2] : 0;
    // L[i][i-1] = (b[i-1] - L[i][i-2] * d[i-2] * L[i-1][i-2]) / d[i-1]
    l1[i] = i >= 1 ? (bi1 - (i >= 2 ? l2[i] * d[i - 2] * l1[i - 1] : 0)) / d[i - 1] : 0;
    d[i] = a[i] - (i >= 1 ? l1[i] * l1[i] * d[i - 1] : 0) - (i >= 2 ? l2[i] * l2[i] * d[i - 2] : 0);
  }
  const yv = new Float64Array(n);
  for (let i = 0; i < n; i++) yv[i] = r[i] - (i >= 1 ? l1[i] * yv[i - 1] : 0) - (i >= 2 ? l2[i] * yv[i - 2] : 0);
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) x[i] = yv[i] / d[i] - (i + 1 < n ? l1[i + 1] * x[i + 1] : 0) - (i + 2 < n ? l2[i + 2] * x[i + 2] : 0);
  return x;
}

/** Iterative polynomial baseline (ModPoly, Lieber and Mahadevan-Jansen 2003). */
export function polyBaseline(x: number[], y: number[], degree = 3, iterations = 50): number[] {
  let cur = [...y];
  let fit = cur;
  for (let it = 0; it < iterations; it++) {
    const { predict } = polyFit(x, cur, degree);
    fit = x.map(predict);
    cur = cur.map((v, i) => Math.min(v, fit[i]));
  }
  return fit;
}

// ---------- peaks ----------
export interface Peak {
  index: number;
  x: number;
  y: number;
  prominence: number;
  fwhm: number;
  left: number;
  right: number;
  area: number;
  areaPct?: number;
}

/**
 * Local maxima with topographic prominence above a threshold. Peaks closer than
 * minDistance (in x units) to a taller peak are dropped. Area is integrated with
 * the trapezoid rule between the two valleys next to the peak, either down to
 * zero (for baseline corrected data) or down to the straight line between the
 * valleys (`area: 'local'`, for raw data that sits on an offset).
 */
export function findPeaks(x: number[], y: number[], opts: { minProminence?: number; minDistance?: number; minHeight?: number; maxPeaks?: number; area?: 'zero' | 'local' } = {}): Peak[] {
  const n = y.length;
  const range = Math.max(...y) - Math.min(...y) || 1;
  const minProm = opts.minProminence ?? range * 0.05;
  const minH = opts.minHeight ?? -Infinity;
  const cands: Peak[] = [];
  for (let i = 1; i < n - 1; i++) {
    if (!(y[i] > y[i - 1] && y[i] >= y[i + 1]) || y[i] < minH) continue;
    // plateau handling: skip if equal to right and next differs later
    let lMin = y[i];
    let li = i;
    for (let k = i - 1; k >= 0; k--) {
      if (y[k] > y[i]) break;
      if (y[k] < lMin) {
        lMin = y[k];
        li = k;
      }
    }
    let rMin = y[i];
    let ri = i;
    for (let k = i + 1; k < n; k++) {
      if (y[k] > y[i]) break;
      if (y[k] < rMin) {
        rMin = y[k];
        ri = k;
      }
    }
    const prom = y[i] - Math.max(lMin, rMin);
    if (prom < minProm) continue;
    const half = y[i] - prom / 2;
    const xl = crossing(x, y, i, -1, half);
    const xr = crossing(x, y, i, 1, half);
    // integration limits: descend monotonically to the nearest valley on each side
    const tol = prom * 0.002;
    let a = i;
    while (a > li && y[a - 1] <= y[a] + tol) a--;
    let b = i;
    while (b < ri && y[b + 1] <= y[b] + tol) b++;
    const xs = x.slice(a, b + 1);
    const foot = (v: number) => (opts.area === 'local' ? y[a] + ((y[b] - y[a]) * (v - x[a])) / (x[b] - x[a] || 1) : 0);
    cands.push({ index: i, x: x[i], y: y[i], prominence: prom, fwhm: Math.abs(xr - xl), left: a, right: b, area: trapz(xs, y.slice(a, b + 1).map((v, k) => v - foot(xs[k]))) });
  }
  cands.sort((a, b) => b.prominence - a.prominence);
  const kept: Peak[] = [];
  const md = opts.minDistance ?? 0;
  for (const p of cands) if (!kept.some((k) => Math.abs(k.x - p.x) < md)) kept.push(p);
  const out = kept.slice(0, opts.maxPeaks ?? 50).sort((a, b) => a.x - b.x);
  const total = out.reduce((s, p) => s + Math.abs(p.area), 0) || 1;
  out.forEach((p) => (p.areaPct = (Math.abs(p.area) / total) * 100));
  return out;
}

function crossing(x: number[], y: number[], i: number, dir: 1 | -1, level: number): number {
  let k = i;
  while (k + dir >= 0 && k + dir < y.length && y[k + dir] > level) k += dir;
  const j = k + dir;
  if (j < 0 || j >= y.length) return x[k];
  const t = (level - y[k]) / (y[j] - y[k]);
  return x[k] + t * (x[j] - x[k]);
}

export function trapz(x: number[], y: number[]): number {
  let s = 0;
  for (let i = 1; i < x.length; i++) s += ((y[i] + y[i - 1]) / 2) * (x[i] - x[i - 1]);
  return Math.abs(s);
}

export function derivative(x: number[], y: number[]): number[] {
  return y.map((_, i) => {
    const a = Math.max(0, i - 1);
    const b = Math.min(y.length - 1, i + 1);
    return (y[b] - y[a]) / (x[b] - x[a] || 1);
  });
}

// ---------- regression and statistics ----------
export interface Fit {
  coeffs: number[]; // c0 + c1 x + c2 x² ...
  r2: number;
  rmse: number;
  predict: (x: number) => number;
  equation: string;
}

/** Polynomial least squares on centred and scaled x for numerical stability. */
export function polyFit(x: number[], y: number[], degree: number): Fit {
  const n = x.length;
  if (n <= degree) throw new Error(`Need at least ${degree + 1} points`);
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const sx = Math.sqrt(x.reduce((a, b) => a + (b - mx) ** 2, 0) / n) || 1;
  const u = x.map((v) => (v - mx) / sx);
  const A = Array.from({ length: degree + 1 }, (_, i) => Array.from({ length: degree + 1 }, (_, j) => u.reduce((s, v) => s + v ** (i + j), 0)));
  const b = Array.from({ length: degree + 1 }, (_, i) => u.reduce((s, v, k) => s + v ** i * y[k], 0));
  const a = solve(A, b);
  // expand back to coefficients in x using the binomial theorem
  const coeffs = Array(degree + 1).fill(0);
  for (let i = 0; i <= degree; i++) {
    for (let k = 0; k <= i; k++) coeffs[k] += (a[i] * binom(i, k) * (-mx) ** (i - k)) / sx ** i;
  }
  const predict = (v: number) => a.reduce((s, c, i) => s + c * ((v - mx) / sx) ** i, 0);
  const ym = y.reduce((s, v) => s + v, 0) / n;
  const ssTot = y.reduce((s, v) => s + (v - ym) ** 2, 0);
  const ssRes = y.reduce((s, v, i) => s + (v - predict(x[i])) ** 2, 0);
  const r2 = ssTot === 0 ? 1 : 1 - ssRes / ssTot;
  const terms = coeffs.map((c, i) => (i === 0 ? fmtC(c) : `${c >= 0 ? '+ ' : '− '}${fmtC(Math.abs(c))}${i === 1 ? 'x' : `x${sup(i)}`}`)).reverse();
  return { coeffs, r2, rmse: Math.sqrt(ssRes / n), predict, equation: `y = ${terms.join(' ').replace(/^\+ /, '')}` };
}

export function linearFit(x: number[], y: number[]) {
  const f = polyFit(x, y, 1);
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const sxx = x.reduce((s, v) => s + (v - mx) ** 2, 0);
  const se = n > 2 ? Math.sqrt(y.reduce((s, v, i) => s + (v - f.predict(x[i])) ** 2, 0) / (n - 2)) : 0;
  return { ...f, slope: f.coeffs[1], intercept: f.coeffs[0], slopeSE: sxx ? se / Math.sqrt(sxx) : 0, interceptSE: sxx ? se * Math.sqrt(1 / n + mx ** 2 / sxx) : 0 };
}

function binom(n: number, k: number) {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}
const sup = (n: number) => String(n).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]).join('');
const fmtC = (c: number) => (Math.abs(c) >= 1e4 || (Math.abs(c) < 1e-3 && c !== 0) ? c.toExponential(4) : Number(c.toPrecision(6)).toString());

export function stats(y: number[]) {
  const n = y.length;
  const mean = y.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(y.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1)) : 0;
  const sorted = [...y].sort((a, b) => a - b);
  const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  return { n, mean, sd, rsd: mean ? (sd / Math.abs(mean)) * 100 : 0, min: sorted[0], max: sorted[n - 1], median, sem: sd / Math.sqrt(n) };
}

// ---------- CSV ----------
export interface ParsedTable {
  headers: string[];
  rows: number[][];
  delimiter: string;
  decimalComma: boolean;
  skipped: number;
}

/** Splits one line and respects quotes, so "1,5","2,0" stays two values. */
function splitLine(line: string, delimiter: string): string[] {
  if (delimiter === ' ') return line.trim().split(/\s+/);
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === delimiter && !quoted) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  return [...out, cur.trim()];
}

/**
 * Parses CSV, TSV and space separated tables. Delimiter and decimal mark are
 * detected. The decimal mark is decided per column, because exports mix
 * "1.5" and "2,5". A dot only counts as thousands separator in a column that
 * also shows it together with a comma (1.234,5) or more than once (1.234.567).
 */
export function parseCsv(text: string): ParsedTable {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  if (!lines.length) throw new Error('The file is empty');
  const sample = lines.slice(0, 20).join('\n').replace(/"[^"]*"/g, '""');
  const count = (re: RegExp) => (sample.match(re) ?? []).length;
  let delimiter = count(/\t/g) ? '\t' : count(/;/g) ? ';' : ',';
  if (delimiter === ',' && !count(/,/g)) delimiter = ' ';
  let cells = lines.map((l) => splitLine(l, delimiter));

  // Comma as separator and as decimal mark: "x,y" over "1,5,2,0"
  const width = cells[0].length;
  const body = cells.slice(1);
  if (delimiter === ',' && width >= 2 && /[A-Za-z]/.test(cells[0].join('')) && body.length && body.every((r) => r.length === 2 * width && r.every((c) => /^-?\d+$/.test(c))))
    cells = [cells[0], ...body.map((r) => Array.from({ length: width }, (_, i) => `${r[2 * i]},${r[2 * i + 1]}`))];

  const columns = Math.max(...cells.map((r) => r.length));
  const thousandsDot = Array.from({ length: columns }, (_, i) => cells.some((r) => /\d\.\d{3},\d|\d\.\d{3}\.\d{3}/.test(r[i] ?? '')));
  let decimalComma = false;
  const toNum = (s: string, col: number) => {
    if (s === '') return NaN;
    if (!s.includes(',')) return Number(thousandsDot[col] ? s.replace(/\./g, '') : s);
    if (/,\d{3}\.\d/.test(s)) return Number(s.replace(/,/g, '')); // 1,234.5
    decimalComma = true;
    return Number((thousandsDot[col] ? s.replace(/\./g, '') : s).replace(',', '.'));
  };
  const hasHeader = cells[0].some((c, i) => c !== '' && !Number.isFinite(toNum(c, i)));
  const headers = hasHeader ? cells[0].map((h, i) => h || `Column ${i + 1}`) : cells[0].map((_, i) => `Column ${i + 1}`);
  let skipped = 0;
  const rows: number[][] = [];
  for (const r of cells.slice(hasHeader ? 1 : 0)) {
    const v = r.map(toNum);
    if (v.length < 2 || v.slice(0, 2).some((n) => !Number.isFinite(n))) skipped++;
    else rows.push(v);
  }
  if (!rows.length) throw new Error('No rows with at least two numbers found');
  return { headers, rows, delimiter, decimalComma, skipped };
}
