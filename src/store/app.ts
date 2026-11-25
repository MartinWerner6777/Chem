import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Descriptors } from '../lib/chem/rdkit';
import type { PubChemCompound } from '../lib/chem/pubchem';

export type ModuleId = 'molecule' | 'predict' | 'lab' | 'spectra' | 'stoich' | 'periodic' | 'process' | 'report';

export interface ActiveMolecule {
  name: string;
  smiles: string;
  cid?: number;
  sdf3d?: string | null;
  pubchem?: PubChemCompound;
  descriptors?: Descriptors;
  source: 'pubchem' | 'sketch' | 'smiles' | 'example';
}

export interface Toast {
  id: number;
  kind: 'ok' | 'err' | 'info';
  text: string;
}

export interface SpectrumContext {
  name: string;
  kind: string;
  peaks: { x: number; y: number; area?: number; assignment?: string }[];
}

export type Intent = { type: 'search'; q: string } | { type: 'element'; z: number } | { type: 'balance'; eq: string } | { type: 'smiles'; smiles: string; name?: string };

interface AppState {
  intent: Intent | null;
  dispatchIntent: (i: Intent, module: ModuleId) => void;
  consumeIntent: <T extends Intent['type']>(type: T) => Extract<Intent, { type: T }> | null;
  module: ModuleId;
  theme: 'dark' | 'light';
  paletteOpen: boolean;
  aiOpen: boolean;
  molecule: ActiveMolecule | null;
  history: { name: string; smiles: string; cid?: number }[];
  /** Pending hand-offs between modules */
  stoichPrefill: { formula: string; mw?: number } | null;
  labLabelQueue: string[];
  spectrum: SpectrumContext | null;
  /** Plain text summaries modules publish for the assistant and the report */
  moduleNotes: Partial<Record<ModuleId, string>>;
  toasts: Toast[];
  setModule: (m: ModuleId) => void;
  toggleTheme: () => void;
  setPalette: (o: boolean) => void;
  setAi: (o: boolean) => void;
  setMolecule: (m: ActiveMolecule | null) => void;
  patchMolecule: (p: Partial<ActiveMolecule>) => void;
  sendToStoich: (formula: string, mw?: number) => void;
  consumeStoichPrefill: () => { formula: string; mw?: number } | null;
  sendLabel: (label: string) => void;
  consumeLabels: () => string[];
  setSpectrum: (s: SpectrumContext | null) => void;
  setModuleNote: (m: ModuleId, note: string) => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  dismiss: (id: number) => void;
}

let toastId = 0;

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      intent: null,
      dispatchIntent: (intent, module) => set({ intent, module, paletteOpen: false }),
      consumeIntent: (type) => {
        const i = get().intent;
        if (i && i.type === type) {
          set({ intent: null });
          return i as never;
        }
        return null;
      },
      module: 'molecule',
      theme: 'dark',
      paletteOpen: false,
      aiOpen: false,
      molecule: null,
      history: [],
      stoichPrefill: null,
      labLabelQueue: [],
      spectrum: null,
      moduleNotes: {},
      toasts: [],
      setModule: (module) => set({ module }),
      toggleTheme: () => set({ theme: get().theme === 'dark' ? 'light' : 'dark' }),
      setPalette: (paletteOpen) => set({ paletteOpen }),
      setAi: (aiOpen) => set({ aiOpen }),
      setMolecule: (molecule) =>
        set((s) => ({
          molecule,
          history: molecule
            ? [{ name: molecule.name, smiles: molecule.smiles, cid: molecule.cid }, ...s.history.filter((h) => h.smiles !== molecule.smiles)].slice(0, 12)
            : s.history,
        })),
      patchMolecule: (p) => set((s) => (s.molecule ? { molecule: { ...s.molecule, ...p } } : {})),
      sendToStoich: (formula, mw) => set({ stoichPrefill: { formula, mw }, module: 'stoich' }),
      consumeStoichPrefill: () => {
        const v = get().stoichPrefill;
        if (v) set({ stoichPrefill: null });
        return v;
      },
      sendLabel: (label) => set((s) => ({ labLabelQueue: [...s.labLabelQueue, label], module: 'lab' })),
      consumeLabels: () => {
        const v = get().labLabelQueue;
        if (v.length) set({ labLabelQueue: [] });
        return v;
      },
      setSpectrum: (spectrum) => set({ spectrum }),
      setModuleNote: (m, note) => set((st) => (st.moduleNotes[m] === note ? st : { moduleNotes: { ...st.moduleNotes, [m]: note } })),
      toast: (text, kind = 'info') => {
        const id = ++toastId;
        set((s) => ({ toasts: [...s.toasts, { id, kind, text }] }));
        setTimeout(() => get().dismiss(id), 3200);
      },
      dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: 'chemlab-app',
      partialize: (s) => ({
        module: s.module,
        theme: s.theme,
        history: s.history,
        molecule: s.molecule ? { ...s.molecule, sdf3d: undefined } : null,
      }),
    },
  ),
);
