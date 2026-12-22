import { describe, expect, it } from 'vitest';
import { LAB_SCENE, LAB_SNAPSHOT, PREFIX, capture, restore, sameWorkspace } from './workspace';

function memory(limit = Infinity) {
  const m = new Map<string, string>();
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => {
      if (v.length > limit) throw new Error('QuotaExceededError');
      m.set(k, v);
    },
  };
}

describe('experiments workspace', () => {
  it('round trips work and leaves foreign keys alone', () => {
    const s = memory();
    s.setItem(LAB_SCENE, 'scene');
    s.setItem(PREFIX + 'calc', '1');
    s.setItem('chemlab-ai-config', 'secret');
    const saved = capture(s);
    expect(saved).toEqual({ [LAB_SCENE]: 'scene', [PREFIX + 'calc']: '1' });
    s.setItem(PREFIX + 'other', 'x');
    restore(s, saved);
    expect(capture(s)).toEqual(saved);
    expect(s.getItem('chemlab-ai-config')).toBe('secret');
  });
  it('puts the old work back when storing fails', () => {
    const s = memory(10);
    s.setItem(LAB_SCENE, 'old');
    expect(() => restore(s, { [LAB_SCENE]: 'far too long to fit' })).toThrow();
    expect(s.getItem(LAB_SCENE)).toBe('old');
  });
  it('ignores the derived apparatus picture when comparing', () => {
    expect(sameWorkspace({ a: '1', [LAB_SNAPSHOT]: 'x' }, { a: '1' })).toBe(true);
    expect(sameWorkspace({ a: '1' }, { a: '2' })).toBe(false);
  });
});
