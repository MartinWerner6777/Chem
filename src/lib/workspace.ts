import { useEffect, useState } from 'react';

/**
 * Working state that has to survive leaving a page, a reload and being saved
 * inside an experiment. Every key listed here (or prefixed) is part of an experiment.
 */
export const PREFIX = 'chemlab-ws:';
export const LAB_SCENE = 'chemlab-lab-scene';
export const LAB_SNAPSHOT = 'chemlab-lab-snapshot';
export const REPORT_META = 'chemlab-report-meta';
export const PROCESS = 'chemlab-process-scenario';
const FIXED = [LAB_SCENE, LAB_SNAPSHOT, REPORT_META, PROCESS];

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export function workspaceKeys(s: Store): string[] {
  const own: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k?.startsWith(PREFIX)) own.push(k);
  }
  return [...FIXED, ...own.sort()];
}

export function capture(s: Store): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of workspaceKeys(s)) {
    const v = s.getItem(k);
    if (v !== null) out[k] = v;
  }
  return out;
}

/** Replaces the whole workspace. Restores the previous one if the browser refuses to store it. */
export function restore(s: Store, files: Record<string, string>) {
  const before = capture(s);
  const write = (f: Record<string, string>) => {
    workspaceKeys(s).forEach((k) => s.removeItem(k));
    Object.entries(f).forEach(([k, v]) => {
      if (FIXED.includes(k) || k.startsWith(PREFIX)) s.setItem(k, v);
    });
  };
  try {
    write(files);
  } catch (e) {
    write(before);
    throw e;
  }
}

/** Compares two workspaces. The apparatus snapshot is derived and carries a time stamp, so it does not count. */
export function sameWorkspace(a: Record<string, string>, b: Record<string, string>) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  keys.delete(LAB_SNAPSHOT);
  return [...keys].every((k) => a[k] === b[k]);
}

/** useState that remembers its value in the workspace. */
export function useWorkspace<T>(key: string, fallback: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [initial] = useState(fallback);
  const [v, set] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      // An untouched default is not work, so it is not stored
      if (v === initial && localStorage.getItem(PREFIX + key) === null) return;
      localStorage.setItem(PREFIX + key, JSON.stringify(v));
    } catch {
      /* storage full or blocked, the value lives until the page closes */
    }
  }, [key, v, initial]);
  return [v, set];
}
