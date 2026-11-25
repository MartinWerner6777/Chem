/**
 * PubChem PUG REST client.
 * PubChem asks clients to stay below 5 requests per second and 400 per minute.
 * All requests go through a serial queue with a 250 ms spacing, results are
 * cached in memory and sessionStorage, and HTTP 503 (ServerBusy) is retried
 * with exponential backoff.
 */
const BASE = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
const MIN_SPACING_MS = 250;

let last = 0;
let chain: Promise<unknown> = Promise.resolve();
const memCache = new Map<string, unknown>();

function schedule<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const wait = Math.max(0, last + MIN_SPACING_MS - Date.now());
    if (wait) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    return fn();
  });
  chain = run.catch(() => undefined);
  return run;
}

export class PubChemError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit, as: 'json' | 'text' = 'json'): Promise<T> {
  const key = `${init?.method ?? 'GET'} ${url} ${init?.body ?? ''}`;
  if (memCache.has(key)) return memCache.get(key) as T;
  try {
    const cached = sessionStorage.getItem('pc:' + key);
    if (cached) {
      const v = as === 'json' ? JSON.parse(cached) : cached;
      memCache.set(key, v);
      return v as T;
    }
  } catch {
    /* storage unavailable */
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await schedule(() => fetch(url, init));
    if (res.status === 503 || res.status === 429) {
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      continue;
    }
    if (res.status === 404) throw new PubChemError('No PubChem record found', 404);
    if (!res.ok) {
      let msg = `PubChem error ${res.status}`;
      try {
        const j = await res.json();
        msg = j?.Fault?.Message ? `${j.Fault.Message}${j.Fault.Details ? ` (${j.Fault.Details.join(' ')})` : ''}` : msg;
      } catch {
        /* ignore */
      }
      throw new PubChemError(msg, res.status);
    }
    const v = as === 'json' ? await res.json() : await res.text();
    memCache.set(key, v);
    try {
      sessionStorage.setItem('pc:' + key, as === 'json' ? JSON.stringify(v) : (v as string));
    } catch {
      /* quota */
    }
    return v as T;
  }
  throw new PubChemError('PubChem is busy. Try again in a few seconds.', 503);
}

export type QueryKind = 'name' | 'smiles' | 'formula' | 'inchikey' | 'cid';

/** Guesses what the user typed. */
export function detectQueryKind(q: string): QueryKind {
  const s = q.trim();
  if (/^\d+$/.test(s)) return 'cid';
  if (/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/.test(s)) return 'inchikey';
  if (/^([A-Z][a-z]?\d*)+$/.test(s) && /\d/.test(s) && !/^[A-Z][a-z]+$/.test(s)) return 'formula';
  if (/[=#()[\]@\\/]/.test(s) || /^[BCNOPSFIbcnops]{1,3}[a-z0-9]*$/.test(s) && /[a-z]\d|c1|[cnos]{2}/.test(s)) return 'smiles';
  return 'name';
}

export async function findCids(query: string, kind: QueryKind = detectQueryKind(query), max = 10): Promise<number[]> {
  const q = query.trim();
  let url: string;
  let init: RequestInit | undefined;
  switch (kind) {
    case 'cid':
      return [parseInt(q, 10)];
    case 'name':
      url = `${BASE}/compound/name/${encodeURIComponent(q)}/cids/JSON`;
      break;
    case 'inchikey':
      url = `${BASE}/compound/inchikey/${encodeURIComponent(q)}/cids/JSON`;
      break;
    case 'formula':
      url = `${BASE}/compound/fastformula/${encodeURIComponent(q)}/cids/JSON?MaxRecords=${max}`;
      break;
    case 'smiles':
      url = `${BASE}/compound/smiles/cids/JSON`;
      init = { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `smiles=${encodeURIComponent(q)}` };
      break;
  }
  const r = await request<{ IdentifierList?: { CID: number[] } }>(url, init);
  const cids = (r.IdentifierList?.CID ?? []).filter((c) => c > 0);
  if (!cids.length) throw new PubChemError('No PubChem record found', 404);
  return cids.slice(0, max);
}

export interface PubChemCompound {
  cid: number;
  title: string;
  iupacName?: string;
  formula: string;
  mw: number;
  exactMass: number;
  xlogp?: number;
  tpsa?: number;
  hbd: number;
  hba: number;
  rotatable: number;
  charge: number;
  complexity?: number;
  smiles: string;
  connectivitySmiles?: string;
  inchi: string;
  inchikey: string;
}

const PROPS = [
  'Title', 'IUPACName', 'MolecularFormula', 'MolecularWeight', 'ExactMass', 'XLogP', 'TPSA',
  'HBondDonorCount', 'HBondAcceptorCount', 'RotatableBondCount', 'Charge', 'Complexity',
  'SMILES', 'ConnectivitySMILES', 'InChI', 'InChIKey',
].join(',');

type RawProps = Record<string, string | number | undefined>;

export async function getProperties(cids: number[]): Promise<PubChemCompound[]> {
  const r = await request<{ PropertyTable: { Properties: RawProps[] } }>(`${BASE}/compound/cid/${cids.join(',')}/property/${PROPS}/JSON`);
  return r.PropertyTable.Properties.map((p) => ({
    cid: Number(p.CID),
    title: String(p.Title ?? `CID ${p.CID}`),
    iupacName: p.IUPACName as string | undefined,
    formula: String(p.MolecularFormula ?? ''),
    mw: Number(p.MolecularWeight),
    exactMass: Number(p.ExactMass),
    xlogp: p.XLogP !== undefined ? Number(p.XLogP) : undefined,
    tpsa: p.TPSA !== undefined ? Number(p.TPSA) : undefined,
    hbd: Number(p.HBondDonorCount ?? 0),
    hba: Number(p.HBondAcceptorCount ?? 0),
    rotatable: Number(p.RotatableBondCount ?? 0),
    charge: Number(p.Charge ?? 0),
    complexity: p.Complexity !== undefined ? Number(p.Complexity) : undefined,
    smiles: String(p.SMILES ?? p.IsomericSMILES ?? p.CanonicalSMILES ?? p.ConnectivitySMILES ?? ''),
    connectivitySmiles: (p.ConnectivitySMILES ?? p.CanonicalSMILES) as string | undefined,
    inchi: String(p.InChI ?? ''),
    inchikey: String(p.InChIKey ?? ''),
  }));
}

/** 3D conformer SDF. Many large or ionic compounds have no 3D record, so null is returned then. */
export async function getSdf3D(cid: number): Promise<string | null> {
  try {
    return await request<string>(`${BASE}/compound/cid/${cid}/record/SDF?record_type=3d`, undefined, 'text');
  } catch (e) {
    if (e instanceof PubChemError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

export async function getSdf2D(cid: number): Promise<string> {
  return request<string>(`${BASE}/compound/cid/${cid}/record/SDF?record_type=2d`, undefined, 'text');
}

export async function autocomplete(q: string, limit = 8): Promise<string[]> {
  if (q.trim().length < 3) return [];
  const r = await request<{ dictionary_terms?: { compound?: string[] } }>(
    `https://pubchem.ncbi.nlm.nih.gov/rest/autocomplete/compound/${encodeURIComponent(q.trim())}/json?limit=${limit}`,
  );
  return r.dictionary_terms?.compound ?? [];
}

export const pubchemUrl = (cid: number) => `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}`;
