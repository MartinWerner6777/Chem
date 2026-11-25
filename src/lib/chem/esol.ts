/**
 * Delaney ESOL (J. Chem. Inf. Comput. Sci. 2004, 44, 1000-1005).
 * log S (mol/L) = 0.16 − 0.63·clogP − 0.0062·MW + 0.066·RB − 0.74·AP
 * AP is the aromatic proportion, aromatic heavy atoms / heavy atoms.
 * We feed Wildman–Crippen logP from RDKit instead of the Daylight clogP used in
 * the paper, which is the common open source practice.
 */
export const ESOL_COEFFS = { intercept: 0.16, logP: -0.63, mw: -0.0062, rb: 0.066, ap: -0.74 } as const;

export interface EsolInput {
  logP: number;
  mw: number;
  rotatableBonds: number;
  aromaticProportion: number;
}

export function esolLogS({ logP, mw, rotatableBonds, aromaticProportion }: EsolInput): number {
  const c = ESOL_COEFFS;
  return c.intercept + c.logP * logP + c.mw * mw + c.rb * rotatableBonds + c.ap * aromaticProportion;
}

/** Converts log S (mol/L) to mg/mL using the molecular weight. */
export function logSToMgPerMl(logS: number, mw: number): number {
  return 10 ** logS * mw; // mol/L × g/mol = g/L = mg/mL
}

/** Common solubility classes used in medicinal chemistry (log S, mol/L). */
export function solubilityClass(logS: number): string {
  if (logS > 0) return 'Highly soluble';
  if (logS > -2) return 'Soluble';
  if (logS > -4) return 'Moderately soluble';
  if (logS > -6) return 'Poorly soluble';
  return 'Insoluble';
}

export interface LipinskiInput {
  mw: number;
  logP: number;
  hbd: number;
  hba: number;
}

export function lipinski({ mw, logP, hbd, hba }: LipinskiInput) {
  const rules = [
    { rule: 'MW ≤ 500 Da', value: mw, pass: mw <= 500 },
    { rule: 'logP ≤ 5', value: logP, pass: logP <= 5 },
    { rule: 'H-bond donors ≤ 5', value: hbd, pass: hbd <= 5 },
    { rule: 'H-bond acceptors ≤ 10', value: hba, pass: hba <= 10 },
  ];
  const violations = rules.filter((r) => !r.pass).length;
  return { rules, violations, druglike: violations <= 1 };
}

/** Veber oral bioavailability rule. */
export function veber(tpsa: number, rotatable: number) {
  return { pass: tpsa <= 140 && rotatable <= 10, tpsa, rotatable };
}
