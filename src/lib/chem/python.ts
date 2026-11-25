import type { Descriptors } from './rdkit';

/** Generates a runnable RDKit script that reproduces the in-browser descriptors. */
export function rdkitSnippet(smilesList: string[], name = 'molecules'): string {
  const list = smilesList.map((s) => `    "${s.replace(/"/g, '\\"')}",`).join('\n');
  return `# ChemLab Studio export. Reproduces the browser descriptors with RDKit.
# pip install rdkit pandas torch
import pandas as pd
from rdkit import Chem
from rdkit.Chem import Crippen, Descriptors, Lipinski, rdMolDescriptors

${name} = [
${list}
]

def esol_log_s(mol):
    """Delaney ESOL (2004) with Wildman-Crippen logP."""
    heavy = mol.GetNumHeavyAtoms()
    aromatic = sum(1 for a in mol.GetAtoms() if a.GetIsAromatic())
    ap = aromatic / heavy if heavy else 0.0
    return (0.16 - 0.63 * Crippen.MolLogP(mol) - 0.0062 * Descriptors.MolWt(mol)
            + 0.066 * rdMolDescriptors.CalcNumRotatableBonds(mol) - 0.74 * ap)

def featurize(smiles):
    mol = Chem.MolFromSmiles(smiles)
    return {
        "smiles": Chem.MolToSmiles(mol),
        "mw": Descriptors.MolWt(mol),
        "logp": Crippen.MolLogP(mol),
        "tpsa": rdMolDescriptors.CalcTPSA(mol),
        "hbd": Lipinski.NumHDonors(mol),
        "hba": Lipinski.NumHAcceptors(mol),
        "rot_bonds": rdMolDescriptors.CalcNumRotatableBonds(mol),
        "aromatic_rings": rdMolDescriptors.CalcNumAromaticRings(mol),
        "fsp3": rdMolDescriptors.CalcFractionCSP3(mol),
        "esol_log_s": esol_log_s(mol),
    }

df = pd.DataFrame([featurize(s) for s in ${name}])
print(df.round(3))

# Feature tensor for a PyTorch model
import torch
X = torch.tensor(df.drop(columns=["smiles"]).values, dtype=torch.float32)
print(X.shape)
`;
}

export const DESCRIPTOR_COLUMNS: { key: keyof Descriptors; label: string; digits?: number }[] = [
  { key: 'smiles', label: 'smiles' },
  { key: 'formula', label: 'formula' },
  { key: 'mw', label: 'mw', digits: 3 },
  { key: 'exactMass', label: 'exact_mass', digits: 5 },
  { key: 'logP', label: 'logp', digits: 3 },
  { key: 'mr', label: 'molar_refractivity', digits: 3 },
  { key: 'tpsa', label: 'tpsa', digits: 2 },
  { key: 'hbd', label: 'hbd' },
  { key: 'hba', label: 'hba' },
  { key: 'rotatableBonds', label: 'rot_bonds' },
  { key: 'heavyAtoms', label: 'heavy_atoms' },
  { key: 'aromaticProportion', label: 'aromatic_proportion', digits: 3 },
  { key: 'rings', label: 'rings' },
  { key: 'aromaticRings', label: 'aromatic_rings' },
  { key: 'fsp3', label: 'fsp3', digits: 3 },
  { key: 'logS', label: 'esol_log_s', digits: 3 },
  { key: 'lipinskiViolations', label: 'lipinski_violations' },
  { key: 'druglike', label: 'druglike' },
  { key: 'veberPass', label: 'veber_pass' },
  { key: 'inchikey', label: 'inchikey' },
];

export function descriptorsToCsv(rows: (Descriptors & { name?: string })[]): string {
  const header = ['name', ...DESCRIPTOR_COLUMNS.map((c) => c.label)];
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map((r) => [r.name ?? '', ...DESCRIPTOR_COLUMNS.map((c) => {
    const v = r[c.key];
    return typeof v === 'number' && c.digits !== undefined ? v.toFixed(c.digits) : v;
  })].map(esc).join(','));
  return [header.join(','), ...lines].join('\n');
}
