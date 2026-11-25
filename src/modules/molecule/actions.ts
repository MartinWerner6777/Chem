import { useApp } from '../../store/app';
import { loadRDKit, computeDescriptors, canonicalSmiles } from '../../lib/chem/rdkit';
import { findCids, getProperties, getSdf3D, detectQueryKind, type QueryKind, PubChemError } from '../../lib/chem/pubchem';

let token = 0;

/** Loads a molecule from SMILES (offline first), then enriches it from PubChem in the background. */
export async function loadSmiles(smiles: string, name?: string, source: 'sketch' | 'smiles' | 'example' = 'smiles', resolvePubChem = true) {
  const my = ++token;
  const R = await loadRDKit();
  const can = canonicalSmiles(R, smiles);
  const descriptors = computeDescriptors(R, can);
  useApp.getState().setMolecule({ name: name ?? descriptors.formula, smiles: can, descriptors, source, sdf3d: undefined });
  if (!resolvePubChem) return;
  try {
    const cids = await findCids(can, 'smiles', 1);
    if (my !== token) return;
    const [props] = await getProperties(cids);
    const sdf = await getSdf3D(cids[0]);
    if (my !== token) return;
    useApp.getState().patchMolecule({ cid: cids[0], pubchem: props, sdf3d: sdf, name: name ?? props.title });
  } catch (e) {
    if (my !== token) return;
    useApp.getState().patchMolecule({ sdf3d: null });
    if (!(e instanceof PubChemError && e.status === 404)) useApp.getState().toast(`PubChem lookup failed. ${(e as Error).message}`, 'err');
  }
}

/** Searches PubChem and returns candidates. Loading the first hit is left to the caller. */
export async function searchPubChem(query: string, kind?: QueryKind) {
  const k = kind ?? detectQueryKind(query);
  const cids = await findCids(query, k, k === 'formula' ? 12 : 8);
  return getProperties(cids);
}

export async function loadCid(cid: number) {
  const my = ++token;
  const [props] = await getProperties([cid]);
  const R = await loadRDKit();
  let descriptors;
  let smiles = props.smiles;
  try {
    smiles = canonicalSmiles(R, props.smiles);
    descriptors = computeDescriptors(R, smiles);
  } catch {
    /* RDKit could not parse, keep PubChem data only */
  }
  if (my !== token) return;
  useApp.getState().setMolecule({ name: props.title, smiles, cid, pubchem: props, descriptors, source: 'pubchem', sdf3d: undefined });
  const sdf = await getSdf3D(cid);
  if (my !== token) return;
  useApp.getState().patchMolecule({ sdf3d: sdf });
}
