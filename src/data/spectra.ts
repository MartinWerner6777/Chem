import { pH } from '../lib/chem/calculators';

/**
 * Simulated example datasets. Band positions follow literature values; noise and
 * baselines are added with a seeded generator so results are reproducible.
 * They are clearly labelled as simulated in the UI.
 */
export type SpectrumKind = 'IR' | 'NMR' | 'UV-Vis' | 'Chromatogram' | 'Titration' | 'Kinetics' | 'Calibration' | 'Generic';

export interface Dataset {
  id: string;
  name: string;
  kind: SpectrumKind;
  xLabel: string;
  yLabel: string;
  x: number[];
  y: number[];
  reverseX?: boolean;
  note: string;
  smiles?: string;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function gaussNoise(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
}
const lorentz = (x: number, x0: number, w: number, a: number) => a / (1 + ((x - x0) / (w / 2)) ** 2);
const gauss = (x: number, x0: number, s: number, a: number) => a * Math.exp(-((x - x0) ** 2) / (2 * s * s));
const range = (a: number, b: number, step: number) => Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => a + i * step);

function ir(): Dataset {
  const r = rng(7);
  const x = range(600, 4000, 2);
  // ethyl acetate bands (cm⁻¹, relative absorbance)
  const bands: [number, number, number][] = [[2984, 14, 0.35], [2940, 12, 0.18], [1742, 11, 1.0], [1447, 10, 0.18], [1373, 9, 0.42], [1240, 16, 0.95], [1098, 12, 0.3], [1047, 12, 0.55], [938, 8, 0.12], [847, 8, 0.1], [634, 8, 0.15]];
  const y = x.map((v) => bands.reduce((s, [c, w, a]) => s + lorentz(v, c, w, a), 0) + 0.04 + 0.00002 * (4000 - v) + 0.006 * gaussNoise(r));
  return { id: 'ir', name: 'IR · Ethyl acetate (neat, ATR)', kind: 'IR', xLabel: 'Wavenumber (cm⁻¹)', yLabel: 'Absorbance', x, y, reverseX: true, note: 'Simulated from literature band positions with a sloped baseline.', smiles: 'CCOC(C)=O' };
}

function nmr(): Dataset {
  const r = rng(11);
  const x = range(0, 10, 0.002);
  const J = 7.1 / 400; // Hz to ppm at 400 MHz
  const lines: [number, number][] = [];
  // CH2 quartet at 4.12 (2H), CH3 singlet 2.05 (3H), CH3 triplet 1.26 (3H), TMS 0.00
  [1, 3, 3, 1].forEach((a, k) => lines.push([4.12 + (k - 1.5) * J, (2 * a) / 8]));
  lines.push([2.05, 3]);
  [1, 2, 1].forEach((a, k) => lines.push([1.26 + (k - 1) * J, (3 * a) / 4]));
  lines.push([0, 0.4]);
  lines.push([7.26, 0.15]); // CHCl3 residual
  const y = x.map((v) => lines.reduce((s, [c, a]) => s + lorentz(v, c, 0.0025, a), 0) + 0.004 * gaussNoise(r));
  return { id: 'nmr', name: '¹H NMR · Ethyl acetate (400 MHz, CDCl₃)', kind: 'NMR', xLabel: 'δ (ppm)', yLabel: 'Intensity', x, y, reverseX: true, note: 'Simulated first order spectrum with J = 7.1 Hz.', smiles: 'CCOC(C)=O' };
}

function uv(): Dataset {
  const r = rng(3);
  const x = range(250, 700, 1);
  const y = x.map((v) => gauss(v, 526, 18, 0.62) + gauss(v, 546, 14, 0.58) + gauss(v, 507, 12, 0.32) + gauss(v, 311, 18, 0.24) + 0.015 + 2.2e-6 * (700 - v) ** 2 / 10 + 0.004 * gaussNoise(r));
  return { id: 'uv', name: 'UV-Vis · KMnO₄ 0.2 mM', kind: 'UV-Vis', xLabel: 'Wavelength (nm)', yLabel: 'Absorbance', x, y, note: 'Simulated permanganate spectrum with scattering baseline.' };
}

function hplc(): Dataset {
  const r = rng(5);
  const x = range(0, 15, 0.01);
  const peaks: [number, number, number][] = [[2.1, 0.05, 120], [4.3, 0.08, 340], [6.8, 0.1, 210], [7.4, 0.11, 160], [11.2, 0.16, 90]];
  const y = x.map((v) => peaks.reduce((s, [c, w, a]) => s + gauss(v, c, w * (v > c ? 1.25 : 1), a), 0) + 2 + 0.6 * v + 1.2 * gaussNoise(r));
  return { id: 'hplc', name: 'HPLC · Analgesic mix (UV 254 nm)', kind: 'Chromatogram', xLabel: 'Retention time (min)', yLabel: 'mAU', x, y, note: 'Simulated chromatogram with tailing peaks and a gradient drift.' };
}

function titration(): Dataset {
  const r = rng(9);
  // 25.00 mL of 0.1000 M HCl titrated with 0.1000 M NaOH
  const Va = 25;
  const Ca = 0.1;
  const Cb = 0.1;
  const x = range(0, 40, 0.25);
  const y = x.map((Vb) => {
    const na = Ca * Va;
    const nb = Cb * Vb;
    const V = Va + Vb;
    const excess = (na - nb) / V;
    const p = Math.abs(excess) < 1e-12 ? 7 : excess > 0 ? pH('strong-acid', excess).values.pH : pH('strong-base', -excess).values.pH;
    return p + 0.01 * gaussNoise(r);
  });
  return { id: 'titr', name: 'Titration · 0.1 M HCl with 0.1 M NaOH', kind: 'Titration', xLabel: 'V(NaOH) (mL)', yLabel: 'pH', x, y, note: 'Computed with the exact pH model, equivalence at 25.00 mL.' };
}

function kinetics(): Dataset {
  const r = rng(13);
  const k = 0.0231; // 1/s, t½ = 30 s
  const x = range(0, 180, 5);
  const y = x.map((t) => 0.85 * Math.exp(-k * t) * (1 + 0.012 * gaussNoise(r)));
  return { id: 'kin', name: 'Kinetics · First order decay, A(t)', kind: 'Kinetics', xLabel: 't (s)', yLabel: 'Absorbance', x, y, note: 'k = 0.0231 s⁻¹ (t½ = 30 s) with 1.2 % noise. Fit ln A against t.' };
}

function calibration(): Dataset {
  const r = rng(17);
  const x = [0, 2, 4, 6, 8, 10, 12, 16, 20];
  const eps = 0.0482; // AU per mg/L, 1 cm path
  const y = x.map((c) => 0.004 + eps * c + 0.004 * gaussNoise(r));
  return { id: 'cal', name: 'Calibration · Beer-Lambert, Fe(phen)₃²⁺', kind: 'Calibration', xLabel: 'c (mg/L)', yLabel: 'Absorbance (510 nm)', x, y, note: 'Linear range with blank. Use linear regression for slope and LOD.' };
}

export const SAMPLE_DATASETS: (() => Dataset)[] = [ir, nmr, uv, hplc, titration, kinetics, calibration];
