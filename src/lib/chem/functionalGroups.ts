/**
 * Functional group SMARTS with characteristic IR absorption ranges (cm⁻¹) and
 * typical ¹H NMR shift windows (ppm). Ranges follow standard correlation tables
 * (Silverstein, Spectrometric Identification of Organic Compounds; Pretsch,
 * Structure Determination of Organic Compounds).
 */
export interface IRBand {
  min: number;
  max: number;
  label: string;
  intensity: 's' | 'm' | 'w' | 'br';
}
export interface FunctionalGroup {
  id: string;
  name: string;
  smarts: string;
  ir: IRBand[];
  hnmr?: [number, number];
}

export const FUNCTIONAL_GROUPS: FunctionalGroup[] = [
  { id: 'cooh', name: 'Carboxylic acid', smarts: '[CX3](=O)[OX2H1]', ir: [{ min: 2500, max: 3300, label: 'O–H stretch (acid)', intensity: 'br' }, { min: 1700, max: 1725, label: 'C=O stretch (acid)', intensity: 's' }], hnmr: [10, 13] },
  { id: 'ester', name: 'Ester', smarts: '[#6][CX3](=O)[OX2H0][#6]', ir: [{ min: 1735, max: 1750, label: 'C=O stretch (ester)', intensity: 's' }, { min: 1000, max: 1300, label: 'C–O stretch', intensity: 's' }] },
  { id: 'amide', name: 'Amide', smarts: '[NX3][CX3](=[OX1])', ir: [{ min: 1630, max: 1690, label: 'C=O stretch (amide I)', intensity: 's' }, { min: 3100, max: 3500, label: 'N–H stretch', intensity: 'm' }], hnmr: [5, 8.5] },
  { id: 'aldehyde', name: 'Aldehyde', smarts: '[CX3H1](=O)[#6]', ir: [{ min: 1720, max: 1740, label: 'C=O stretch (aldehyde)', intensity: 's' }, { min: 2700, max: 2850, label: 'C–H (aldehyde, Fermi doublet)', intensity: 'w' }], hnmr: [9, 10.5] },
  { id: 'ketone', name: 'Ketone', smarts: '[#6][CX3](=O)[#6]', ir: [{ min: 1705, max: 1725, label: 'C=O stretch (ketone)', intensity: 's' }] },
  { id: 'alcohol', name: 'Alcohol', smarts: '[OX2H][CX4]', ir: [{ min: 3200, max: 3550, label: 'O–H stretch (H-bonded)', intensity: 'br' }, { min: 1050, max: 1150, label: 'C–O stretch', intensity: 's' }], hnmr: [1, 5.5] },
  { id: 'phenol', name: 'Phenol', smarts: '[OX2H]c', ir: [{ min: 3200, max: 3600, label: 'O–H stretch (phenol)', intensity: 'br' }, { min: 1200, max: 1260, label: 'C–O stretch (aryl)', intensity: 's' }], hnmr: [4, 8] },
  { id: 'amine1', name: 'Primary amine', smarts: '[NX3;H2][#6]', ir: [{ min: 3300, max: 3500, label: 'N–H stretch (two bands)', intensity: 'm' }, { min: 1580, max: 1650, label: 'N–H bend', intensity: 'm' }], hnmr: [0.5, 5] },
  { id: 'amine2', name: 'Secondary amine', smarts: '[NX3;H1]([#6])[#6]', ir: [{ min: 3310, max: 3350, label: 'N–H stretch (one band)', intensity: 'w' }] },
  { id: 'nitrile', name: 'Nitrile', smarts: '[CX2]#[NX1]', ir: [{ min: 2210, max: 2260, label: 'C≡N stretch', intensity: 'm' }] },
  { id: 'alkyne', name: 'Alkyne', smarts: '[CX2]#[CX2]', ir: [{ min: 2100, max: 2260, label: 'C≡C stretch', intensity: 'w' }] },
  { id: 'alkene', name: 'Alkene', smarts: '[CX3]=[CX3]', ir: [{ min: 1620, max: 1680, label: 'C=C stretch', intensity: 'm' }, { min: 3010, max: 3100, label: '=C–H stretch', intensity: 'm' }], hnmr: [4.5, 6.5] },
  { id: 'aromatic', name: 'Aromatic ring', smarts: 'a1aaaaa1', ir: [{ min: 1450, max: 1600, label: 'C=C ring stretch', intensity: 'm' }, { min: 3000, max: 3100, label: 'Ar C–H stretch', intensity: 'w' }, { min: 690, max: 900, label: 'Ar C–H out of plane bend', intensity: 's' }], hnmr: [6.5, 8.5] },
  { id: 'nitro', name: 'Nitro', smarts: '[$([NX3](=O)=O),$([NX3+](=O)[O-])]', ir: [{ min: 1500, max: 1560, label: 'NO₂ asym. stretch', intensity: 's' }, { min: 1300, max: 1370, label: 'NO₂ sym. stretch', intensity: 's' }] },
  { id: 'ether', name: 'Ether', smarts: '[OD2]([#6;!$(C=O)])[#6;!$(C=O)]', ir: [{ min: 1050, max: 1150, label: 'C–O–C stretch', intensity: 's' }], hnmr: [3.3, 4] },
  { id: 'alkylhalide', name: 'Alkyl halide', smarts: '[CX4][Cl,Br,I]', ir: [{ min: 500, max: 800, label: 'C–X stretch', intensity: 's' }] },
  { id: 'fluoro', name: 'C–F', smarts: '[#6]F', ir: [{ min: 1000, max: 1400, label: 'C–F stretch', intensity: 's' }] },
  { id: 'sp3ch', name: 'Alkyl C–H', smarts: '[CX4;!H0]', ir: [{ min: 2850, max: 3000, label: 'sp³ C–H stretch', intensity: 's' }], hnmr: [0.8, 2] },
  { id: 'thiol', name: 'Thiol', smarts: '[SX2H]', ir: [{ min: 2550, max: 2600, label: 'S–H stretch', intensity: 'w' }] },
  { id: 'sulfonamide', name: 'Sulfonamide / sulfone', smarts: '[SX4](=O)(=O)', ir: [{ min: 1300, max: 1350, label: 'S=O asym. stretch', intensity: 's' }, { min: 1120, max: 1160, label: 'S=O sym. stretch', intensity: 's' }] },
];

/** Generic IR correlation lookup for a peak position. */
export function irAssignments(wavenumber: number, prefer?: Set<string>): { group: string; band: IRBand; confirmed: boolean }[] {
  const out: { group: string; band: IRBand; confirmed: boolean; d: number }[] = [];
  for (const g of FUNCTIONAL_GROUPS)
    for (const b of g.ir)
      if (wavenumber >= b.min - 10 && wavenumber <= b.max + 10) {
        const centre = (b.min + b.max) / 2;
        out.push({ group: g.name, band: b, confirmed: prefer?.has(g.name) ?? false, d: Math.abs(wavenumber - centre) / Math.max(1, b.max - b.min) });
      }
  // Groups present in the known structure first, then the closest band centre
  out.sort((a, b) => Number(b.confirmed) - Number(a.confirmed) || a.d - b.d);
  const filtered = prefer && prefer.size > 0 && out.some((o) => o.confirmed) ? out.filter((o) => o.confirmed) : out;
  return filtered.map(({ group, band, confirmed }) => ({ group, band, confirmed }));
}

/** ¹H NMR chemical shift regions (ppm, relative to TMS). */
export const HNMR_REGIONS: { min: number; max: number; label: string }[] = [
  { min: 0.5, max: 1.0, label: 'R–CH₃' },
  { min: 1.2, max: 1.6, label: 'R–CH₂–R' },
  { min: 1.6, max: 2.6, label: 'Allylic / C(=O)–CH or Ar–CH₃' },
  { min: 2.0, max: 2.7, label: 'CH₃–C(=O)' },
  { min: 2.2, max: 3.0, label: 'N–CH' },
  { min: 3.3, max: 4.0, label: 'O–CH (ether, alcohol)' },
  { min: 3.7, max: 4.5, label: 'O–CH (ester, C(=O)O–CH)' },
  { min: 4.5, max: 6.5, label: 'Vinylic C=C–H' },
  { min: 6.5, max: 8.5, label: 'Aromatic Ar–H' },
  { min: 9.0, max: 10.5, label: 'Aldehyde CHO' },
  { min: 10.0, max: 13.0, label: 'Carboxylic acid COOH' },
];

export function nmrAssignments(ppm: number) {
  return HNMR_REGIONS.filter((r) => ppm >= r.min - 0.05 && ppm <= r.max + 0.05);
}
