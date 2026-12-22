import { describe, it, expect } from 'vitest';
import { savitzkyGolay, sgCoefficients, alsBaseline, findPeaks, trapz, polyFit, linearFit, stats, parseCsv } from './processing';

const gauss = (x: number, mu: number, s: number, a = 1) => a * Math.exp(-((x - mu) ** 2) / (2 * s * s));

describe('Savitzky-Golay', () => {
  it('matches the published 5-point quadratic coefficients', () => {
    const c = sgCoefficients(5, 2).map((v) => v * 35);
    [-3, 12, 17, 12, -3].forEach((v, i) => expect(c[i]).toBeCloseTo(v, 8));
  });
  it('preserves polynomials up to its order', () => {
    const x = Array.from({ length: 50 }, (_, i) => i);
    const y = x.map((v) => 0.01 * v ** 3 - v + 2);
    const s = savitzkyGolay(y, 9, 3);
    for (let i = 5; i < 45; i++) expect(s[i]).toBeCloseTo(y[i], 6);
  });
});

describe('ALS baseline', () => {
  it('recovers a sloped baseline under peaks', () => {
    const x = Array.from({ length: 400 }, (_, i) => i);
    const base = x.map((v) => 0.5 + 0.002 * v);
    const y = x.map((v, i) => base[i] + gauss(v, 120, 6) + gauss(v, 260, 10, 0.6));
    const z = alsBaseline(y, 1e5, 0.001);
    const err = Math.max(...x.filter((v) => Math.abs(v - 120) > 30 && Math.abs(v - 260) > 40).map((i) => Math.abs(z[i] - base[i])));
    expect(err).toBeLessThan(0.02);
  });
});

describe('peaks and integration', () => {
  const x = Array.from({ length: 1001 }, (_, i) => i / 10);
  const y = x.map((v) => gauss(v, 25, 1.5, 2) + gauss(v, 60, 3, 1));
  it('finds Gaussian centres and FWHM', () => {
    const p = findPeaks(x, y);
    expect(p).toHaveLength(2);
    expect(p[0].x).toBeCloseTo(25, 1);
    expect(p[1].x).toBeCloseTo(60, 1);
    expect(p[0].fwhm).toBeCloseTo(2.3548 * 1.5, 1);
  });
  it('integrates areas', () => {
    const p = findPeaks(x, y);
    // within 1 % of the analytic Gaussian area, the rest is overlap with the neighbouring tail
    expect(Math.abs(p[0].area / (2 * 1.5 * Math.sqrt(2 * Math.PI)) - 1)).toBeLessThan(0.01);
    expect(trapz([0, 1, 2], [0, 1, 0])).toBe(1);
  });
});

describe('regression and statistics', () => {
  it('fits an exact line with R² = 1', () => {
    const x = [0, 1, 2, 3, 4];
    const f = linearFit(x, x.map((v) => 2.5 * v - 1));
    expect(f.slope).toBeCloseTo(2.5, 10);
    expect(f.intercept).toBeCloseTo(-1, 10);
    expect(f.r2).toBeCloseTo(1, 12);
  });
  it('fits a quadratic with large x offsets', () => {
    const x = Array.from({ length: 20 }, (_, i) => 4000 - i * 100);
    const f = polyFit(x, x.map((v) => 3e-6 * v * v - 0.01 * v + 7), 2);
    expect(f.coeffs[2]).toBeCloseTo(3e-6, 9);
    expect(f.r2).toBeGreaterThan(0.999999);
  });
  it('computes sample statistics', () => {
    const s = stats([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(s.mean).toBe(5);
    expect(s.sd).toBeCloseTo(2.138, 3);
    expect(s.median).toBe(4.5);
  });
});

describe('CSV parser', () => {
  it('handles German decimal commas with semicolons', () => {
    const t = parseCsv('Zeit;Absorption\n0;1,25\n1;0,98\n2;0,77');
    expect(t.decimalComma).toBe(true);
    expect(t.rows[1]).toEqual([1, 0.98]);
  });
  it('handles headerless whitespace data', () => {
    const t = parseCsv('400 0.1\n410 0.2');
    expect(t.headers).toEqual(['Column 1', 'Column 2']);
    expect(t.rows).toHaveLength(2);
  });
});
