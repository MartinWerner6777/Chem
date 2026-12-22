import { useApp } from '../../store/app';
import { loadRDKit, computeDescriptors, canonicalSmiles } from '../../lib/chem/rdkit';
import { findCids, getProperties, getSdf3D, detectQueryKind, type QueryKind, PubChemError } from '../../lib/chem/pubchem';
import { EXAMPLE_MOLECULES } from '../../data/examples';

let token = 0;

/**
 * Loads a structure with RDKit, which works offline. Known compounds are then
 * looked up on PubChem. Drawn or pasted structures can be unpublished work, so
 * they only leave the browser when the user asks for it (see lookup).
 */
export async function loadSmiles(smiles: string, name?: string, source: 'sketch' | 'smiles' | 'example' = 'smiles') {
  ++token;
  const R = await loadRDKit();
  const can = canonicalSmiles(R, smiles);
  const known = [...EXAMPLE_MOLECULES, ...useApp.getState().history].find((m) => canonicalSafe(m.smiles, R) === can);
  const descriptors = computeDescriptors(R, can);
  useApp.getState().setMolecule({ name: name ?? known?.name ?? descriptors.formula, smiles: can, descriptors, source, sdf3d: undefined, lookup: source === 'example' ? 'pending' : 'not-asked' });
  if (source === 'example') await lookup();
}

function canonicalSafe(smiles: string, R: Parameters<typeof canonicalSmiles>[0]) {
  try {
    return canonicalSmiles(R, smiles);
  } catch {
    return null;
  }
}

/** Sends the current structure to PubChem and adds the record and the 3D conformer. */
export async function lookup() {
  const my = ++token;
  const { molecule, patchMolecule } = useApp.getState();
  if (!molecule) return;
  patchMolecule({ lookup: 'pending' });
  try {
    const cid = molecule.cid ?? (await findCids(molecule.smiles, 'smiles', 1))[0];
    const [props] = await getProperties([cid]);
    const sdf = await getSdf3D(cid);
    if (my !== token) return;
    const unnamed = molecule.name === molecule.descriptors?.formula;
    patchMolecule({ cid, pubchem: props, sdf3d: sdf, lookup: 'found' });
    if (unnamed) useApp.getState().renameMolecule(props.title);
  } catch (e) {
    if (my !== token) return;
    patchMolecule({ sdf3d: null, lookup: e instanceof PubChemError && e.status === 404 ? 'none' : 'failed' });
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
  useApp.getState().setMolecule({ name: props.title, smiles, cid, pubchem: props, descriptors, source: 'pubchem', sdf3d: undefined, lookup: 'pending' });
  const sdf = await getSdf3D(cid).catch(() => undefined);
  if (my !== token) return;
  useApp.getState().patchMolecule({ sdf3d: sdf ?? null, lookup: sdf === undefined ? 'failed' : 'found' });
}
