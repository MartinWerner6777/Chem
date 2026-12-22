import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useApp, type ActiveMolecule } from './app';
import { capture, restore, sameWorkspace } from '../lib/workspace';

export interface Experiment {
  id: string;
  name: string;
  savedAt: number;
  molecule: ActiveMolecule | null;
  files: Record<string, string>;
}

interface ExperimentState {
  list: Experiment[];
  /** Experiment the current workspace belongs to */
  current: string | null;
  save: (name: string) => boolean;
  update: () => boolean;
  open: (id: string) => boolean;
  startNew: () => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => Experiment | undefined;
  undoRemove: (e: Experiment) => void;
}

const slim = (m: ActiveMolecule | null) => (m ? { ...m, sdf3d: undefined, lookup: undefined } : null);

/** Runs a storage write and reports a full or blocked storage instead of failing silently. */
function guarded(fn: () => void): boolean {
  try {
    fn();
    return true;
  } catch {
    useApp.getState().toast('The browser storage is full. Delete an experiment and try again.', 'err');
    return false;
  }
}

export const useExperiments = create<ExperimentState>()(
  persist(
    (set, get) => ({
      list: [],
      current: null,
      save: (name) => {
        const before = { list: get().list, current: get().current };
        const e: Experiment = { id: crypto.randomUUID(), name, savedAt: Date.now(), molecule: slim(useApp.getState().molecule), files: capture(localStorage) };
        const ok = guarded(() => set({ list: [e, ...before.list], current: e.id }));
        if (!ok) guarded(() => set(before));
        return ok;
      },
      update: () => {
        const { list, current } = get();
        const ok = guarded(() =>
          set({ list: list.map((e) => (e.id === current ? { ...e, savedAt: Date.now(), molecule: slim(useApp.getState().molecule), files: capture(localStorage) } : e)) }),
        );
        if (!ok) guarded(() => set({ list }));
        return ok;
      },
      open: (id) => {
        const e = get().list.find((x) => x.id === id);
        if (!e) return false;
        return guarded(() => {
          restore(localStorage, e.files);
          useApp.setState({ molecule: e.molecule, spectrum: null, moduleNotes: {} });
          set({ current: id });
        });
      },
      startNew: () => {
        restore(localStorage, {});
        useApp.setState({ molecule: null, spectrum: null, moduleNotes: {} });
        set({ current: null });
      },
      rename: (id, name) => set((s) => ({ list: s.list.map((e) => (e.id === id ? { ...e, name } : e)) })),
      remove: (id) => {
        const gone = get().list.find((e) => e.id === id);
        set((s) => ({ list: s.list.filter((e) => e.id !== id), current: s.current === id ? null : s.current }));
        return gone;
      },
      undoRemove: (e) => set((s) => ({ list: [...s.list, e].sort((a, b) => b.savedAt - a.savedAt) })),
    }),
    { name: 'chemlab-experiments', version: 1 },
  ),
);

/** True when the workspace holds work that is not in the saved experiment. */
export function hasUnsavedWork(): boolean {
  const { list, current } = useExperiments.getState();
  const files = capture(localStorage);
  const e = list.find((x) => x.id === current);
  if (!e) return Object.keys(files).length > 0;
  return !sameWorkspace(files, e.files) || (e.molecule?.smiles ?? null) !== (useApp.getState().molecule?.smiles ?? null);
}
