import type { MainModule as RDKitModule, Mol as JSMol } from '@rdkit/rdkit';
import { ELEMENTS } from '../../data/elements';
import { esolLogS, lipinski, solubilityClass, veber } from './esol';
import { hillFormula } from './formula';

declare global {
  interface Window {
    initRDKitModule?: (opts?: { locateFile?: (f: string) => string }) => Promise<RDKitModule>;
  }
}

let rdkitPromise: Promise<RDKitModule> | null = null;

/** Loads RDKit (WASM) once from /public/rdkit. */
export function loadRDKit(): Promise<RDKitModule> {
  if (rdkitPromise) return rdkitPromise;
  const base = import.meta.env.BASE_URL + 'rdkit/';
  rdkitPromise = new Promise<RDKitModule>((resolve, reject) => {
    const start = () =>
      window.initRDKitModule!({ locateFile: (f) => base + f })
        .then(resolve)
        .catch(reject);
    if (window.initRDKitModule) return start();
    const s = document.createElement('script');
    s.src = base + 'RDKit_minimal.js';
    s.async = true;
    s.onload = start;
    s.onerror = () => reject(new Error('Could not load RDKit WebAssembly'));
    document.head.appendChild(s);
  }).catch((e) => {
    rdkitPromise = null;
    throw e;
  });
  return rdkitPromise;
}

export interface Descriptors {
  smiles: string;
  formula: string;
  mw: number;
  exactMass: number;
  logP: number;
  mr: number;
  tpsa: number;
  hbd: number;
  hba: number;
  rotatableBonds: number;
  heavyAtoms: number;
  aromaticAtoms: number;
  aromaticProportion: number;
  rings: number;
  aromaticRings: number;
  fsp3: number;
  stereocenters: number;
  charge: number;
  logS: number;
  solubilityMgMl: number;
  solubilityClass: string;
  lipinskiViolations: number;
  druglike: boolean;
  veberPass: boolean;
  inchi: string;
  inchikey: string;
}

/** Runs fn with a parsed molecule and always frees the WASM memory. */
export function withMol<T>(R: RDKitModule, smilesOrMolblock: string, fn: (m: JSMol) => T): T {
  const m = R.get_mol(smilesOrMolblock);
  if (!m) throw new Error('RDKit could not parse the structure');
  try {
    if (!m.is_valid()) throw new Error('Invalid structure');
    return fn(m);
  } finally {
    m.delete();
  }
}

/** The caret is added whenever the plain form could be misread, O4S^2- but C4H12N+. */
const withCharge = (f: string, q: number) => {
  if (!q) return f;
  const mag = Math.abs(q) > 1 ? Math.abs(q) : '';
  return `${f}${mag || /\d\d$/.test(f) ? '^' : ''}${mag}${q > 0 ? '+' : '-'}`;
};

interface RDJsonAtom { z?: number; impHs?: number; chg?: number }

export function computeDescriptors(R: RDKitModule, input: string): Descriptors {
  return withMol(R, input, (m) => {
    const d = JSON.parse(m.get_descriptors()) as Record<string, number>;
    const json = JSON.parse(m.get_json()) as { defaults: { atom: RDJsonAtom }; molecules: { atoms: RDJsonAtom[] }[] };
    const def = json.defaults.atom;
    const comp: Record<string, number> = {};
    let charge = 0;
    for (const mol of json.molecules) {
      for (const a of mol.atoms) {
        const z = a.z ?? def.z ?? 6;
        const sym = Z_TO_SYMBOL[z] ?? `Z${z}`;
        comp[sym] = (comp[sym] ?? 0) + 1;
        const h = a.impHs ?? def.impHs ?? 0;
        if (h) comp.H = (comp.H ?? 0) + h;
        charge += a.chg ?? def.chg ?? 0;
      }
    }
    const q = R.get_qmol('a')!;
    let aromaticAtoms = 0;
    try {
      const matches = JSON.parse(m.get_substruct_matches(q, JSON.stringify({ maxMatches: 100000 }))) as unknown;
      aromaticAtoms = Array.isArray(matches) ? matches.length : 0; // RDKit returns {} when nothing matches
    } finally {
      q.delete();
    }
    const heavy = d.NumHeavyAtoms;
    const ap = heavy ? aromaticAtoms / heavy : 0;
    const mw = d.amw;
    const logP = d.CrippenClogP;
    const logS = esolLogS({ logP, mw, rotatableBonds: d.NumRotatableBonds, aromaticProportion: ap });
    const lip = lipinski({ mw, logP, hbd: d.lipinskiHBD, hba: d.lipinskiHBA });
    let inchi = '';
    let inchikey = '';
    try {
      inchi = m.get_inchi();
      inchikey = inchi ? R.get_inchikey_for_inchi(inchi) : '';
    } catch {
      /* InChI not available for some structures */
    }
    return {
      smiles: m.get_smiles(),
      formula: withCharge(hillFormula(comp), charge),
      mw,
      exactMass: d.exactmw,
      logP,
      mr: d.CrippenMR,
      tpsa: d.tpsa,
      hbd: d.lipinskiHBD,
      hba: d.lipinskiHBA,
      rotatableBonds: d.NumRotatableBonds,
      heavyAtoms: heavy,
      aromaticAtoms,
      aromaticProportion: ap,
      rings: d.NumRings,
      aromaticRings: d.NumAromaticRings,
      fsp3: d.FractionCSP3,
      stereocenters: d.NumAtomStereoCenters,
      charge,
      logS,
      solubilityMgMl: 10 ** logS * mw,
      solubilityClass: solubilityClass(logS),
      lipinskiViolations: lip.violations,
      druglike: lip.druglike,
      veberPass: veber(d.tpsa, d.NumRotatableBonds).pass,
      inchi,
      inchikey,
    };
  });
}

export function molSvg(R: RDKitModule, input: string, w = 360, h = 260, highlightSmarts?: string): string {
  return withMol(R, input, (m) => {
    const opts: Record<string, unknown> = {
      width: w,
      height: h,
      clearBackground: false,
      bondLineWidth: 1.4,
      addStereoAnnotation: true,
      backgroundColour: [0, 0, 0, 0],
    };
    if (highlightSmarts) {
      const q = R.get_qmol(highlightSmarts);
      if (q) try {
        const raw = JSON.parse(m.get_substruct_matches(q)) as unknown;
        const match = (Array.isArray(raw) ? raw : []) as { atoms: number[]; bonds: number[] }[];
        opts.atoms = [...new Set(match.flatMap((x) => x.atoms))];
        opts.bonds = [...new Set(match.flatMap((x) => x.bonds))];
      } finally {
        q.delete();
      }
    }
    return m.get_svg_with_highlights(JSON.stringify(opts));
  });
}

export function molblock2D(R: RDKitModule, input: string): string {
  return withMol(R, input, (m) => {
    if (!m.has_coords()) m.set_new_coords(true);
    return m.get_molblock();
  });
}

export function canonicalSmiles(R: RDKitModule, input: string): string {
  return withMol(R, input, (m) => m.get_smiles());
}

export function countMatches(R: RDKitModule, input: string, smarts: string): number[][] {
  return withMol(R, input, (m) => {
    const q = R.get_qmol(smarts);
    if (!q) return [];
    try {
      const r = JSON.parse(m.get_substruct_matches(q)) as unknown;
      return Array.isArray(r) ? (r as { atoms: number[] }[]).map((x) => x.atoms) : [];
    } finally {
      q.delete();
    }
  });
}

const Z_TO_SYMBOL: Record<number, string> = Object.fromEntries(ELEMENTS.map((e) => [e.z, e.symbol]));

export type { RDKitModule, JSMol };
