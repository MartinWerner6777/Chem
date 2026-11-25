import Anthropic from '@anthropic-ai/sdk';
import type { ActiveMolecule, ModuleId, SpectrumContext } from '../../store/app';

/**
 * Claude access for the in app assistant.
 *
 * Two modes:
 *  1. Direct. The user pastes their own Anthropic API key. It is kept in
 *     sessionStorage (cleared with the tab) unless they opt in to localStorage.
 *  2. Proxy. A backend that speaks the Anthropic Messages API (for example a
 *     small server that injects the key). The browser then never sees a key.
 */

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
] as const;
export type ModelId = (typeof MODELS)[number]['id'];

export interface AiConfig {
  apiKey: string;
  baseURL: string;
  model: ModelId;
  remember: boolean;
}

const KEY = 'chemlab-ai-config';
const EMPTY: AiConfig = { apiKey: '', baseURL: '', model: 'claude-opus-5-5', remember: false };

function safeGet(store: Storage | undefined): AiConfig | null {
  try {
    const raw = store?.getItem(KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<AiConfig>) } : null;
  } catch {
    return null;
  }
}

export function loadConfig(): AiConfig {
  return safeGet(globalThis.sessionStorage) ?? safeGet(globalThis.localStorage) ?? EMPTY;
}

export function saveConfig(c: AiConfig) {
  const body = JSON.stringify(c);
  try {
    sessionStorage.setItem(KEY, body);
    if (c.remember) localStorage.setItem(KEY, body);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked, config lives for this render only */
  }
}

export function clearConfig() {
  try {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

export const isConfigured = (c: AiConfig) => c.apiKey.trim().length > 0 || c.baseURL.trim().length > 0;

export function makeClient(c: AiConfig) {
  return new Anthropic({
    // A proxy injects the real key server side, the SDK still needs a value
    apiKey: c.apiKey.trim() || 'proxy-managed',
    baseURL: c.baseURL.trim() || undefined,
    dangerouslyAllowBrowser: true,
    maxRetries: 2,
  });
}

export const SYSTEM_PROMPT = `You are the assistant inside ChemLab Studio, a browser workspace for molecular modelling, spectroscopy, stoichiometry and process economics.

Audience: chemistry students, lab scientists and engineers.

How to answer:
- Be precise and quantitative. Show the calculation path with units and significant figures when you compute something.
- Use the workspace context below when it is relevant. Say which numbers you took from it.
- Values in the context come from RDKit, PubChem or the user's own data. Do not invent experimental values, literature references or CAS numbers. If something is uncertain or would need a measurement, say so.
- For spectra, reason from the listed peak positions and the known structure. Point out peaks that do not fit.
- For lab work, mention the relevant hazards (GHS) and standard precautions briefly when a procedure is involved.
- Keep answers compact. Use short paragraphs or lists, and SMILES or formulas in backticks.`;

export interface ContextParts {
  module: { id: ModuleId; label: string };
  molecule: ActiveMolecule | null;
  spectrum: SpectrumContext | null;
  note?: string;
}

/** Plain text block describing what the user is looking at. Shown verbatim in the panel. */
export function buildContext({ module, molecule, spectrum, note }: ContextParts, include: { molecule: boolean; spectrum: boolean; module: boolean }): string {
  const parts: string[] = [`Current module: ${module.label}`];
  if (include.molecule && molecule) {
    const d = molecule.descriptors;
    const lines = [`Active molecule: ${molecule.name}`, `SMILES: ${molecule.smiles}`];
    if (molecule.cid) lines.push(`PubChem CID: ${molecule.cid}`);
    if (d)
      lines.push(
        `Formula ${d.formula}, MW ${d.mw.toFixed(2)} g/mol, exact mass ${d.exactMass.toFixed(4)}`,
        `Crippen logP ${d.logP.toFixed(2)}, TPSA ${d.tpsa.toFixed(1)} Å², HBD ${d.hbd}, HBA ${d.hba}, rotatable bonds ${d.rotatableBonds}`,
        `Rings ${d.rings} (aromatic ${d.aromaticRings}), Fsp3 ${d.fsp3.toFixed(2)}, stereocentres ${d.stereocenters}`,
        `ESOL logS ${d.logS.toFixed(2)} (${d.solubilityClass}), Lipinski violations ${d.lipinskiViolations}`,
        `InChIKey ${d.inchikey}`,
      );
    parts.push(lines.join('\n'));
  }
  if (include.spectrum && spectrum && spectrum.peaks.length) {
    const peaks = spectrum.peaks
      .slice(0, 25)
      .map((p) => `  x ${p.x}, y ${p.y}, area ${p.area}${p.assignment ? `, candidate ${p.assignment}` : ''}`)
      .join('\n');
    parts.push(`Spectrum: ${spectrum.name} (${spectrum.kind})\nDetected peaks:\n${peaks}`);
  }
  if (include.module && note) parts.push(`Module state:\n${note}`);
  return parts.join('\n\n');
}

export function describeError(e: unknown): string {
  if (e instanceof Anthropic.APIError) {
    if (e.status === 401) return 'The API key was rejected. Check it in settings.';
    if (e.status === 403) return 'This key has no access to the selected model.';
    if (e.status === 404) return 'Model or endpoint not found. Check the proxy URL and model.';
    if (e.status === 429) return 'Rate limit reached. Wait a moment and try again.';
    if (e.status === 529 || e.status === 503) return 'The API is overloaded right now. Try again shortly.';
    if (e.status === 400) return `Request rejected. ${e.message}`;
    if (e.status === undefined) return 'Could not reach the API. Check your connection or the proxy URL.';
    return `API error ${e.status}. ${e.message}`;
  }
  return e instanceof Error ? e.message : String(e);
}
