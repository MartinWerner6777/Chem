import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Atom, Calculator, Grid3x3, Moon, Search, Sigma } from 'lucide-react';
import { MODULES } from '../modules/registry';
import { useApp } from '../store/app';
import { ELEMENTS } from '../data/elements';
import { molarMass, parseFormula } from '../lib/chem/formula';
import { EXAMPLE_MOLECULES } from '../data/examples';
import { cx, Kbd } from './ui';

interface Cmd {
  id: string;
  label: string;
  hint?: string;
  keywords?: string;
  group: string;
  icon: ReactNode;
  run: () => void;
}

const isFormula = (q: string) => {
  try {
    return Object.keys(parseFormula(q).composition).length > 0 && /\d|[A-Z].*[A-Z]/.test(q);
  } catch {
    return false;
  }
};

export function CommandPalette() {
  const { setPalette, setModule, toggleTheme, dispatchIntent, sendToStoich } = useApp();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialogRef.current;
    d?.showModal();
    inputRef.current?.focus();
    return () => d?.close();
  }, []);

  const commands = useMemo<Cmd[]>(() => {
    const close = () => setPalette(false);
    const query = q.trim();
    const out: Cmd[] = [];
    if (/->|→|=>|[A-Za-z0-9)] = [A-Z]/.test(query)) {
      out.push({ id: 'bal', group: 'Calculate', label: `Balance ${query}`, icon: <Sigma size={16} />, run: () => dispatchIntent({ type: 'balance', eq: query }, 'stoich') });
    } else if (query && isFormula(query)) {
      out.push({ id: 'mm', group: 'Calculate', label: `Molar mass of ${query}`, hint: `${molarMass(query).toFixed(3)} g/mol`, icon: <Calculator size={16} />, run: () => { sendToStoich(query); close(); } });
    }
    MODULES.forEach((m) => {
      const Icon = m.icon;
      out.push({ id: 'mod-' + m.id, group: 'Pages', label: m.label, hint: m.description, keywords: m.keywords, icon: <Icon size={16} />, run: () => { setModule(m.id); close(); } });
    });
    EXAMPLE_MOLECULES.forEach((m) =>
      out.push({ id: 'ex-' + m.name, group: 'Example compounds', label: m.name, icon: <Atom size={16} />, run: () => dispatchIntent({ type: 'smiles', smiles: m.smiles, name: m.name }, 'molecule') }),
    );
    out.push({ id: 'theme', group: 'Settings', label: 'Switch between light and dark theme', keywords: 'dark mode light mode', icon: <Moon size={16} />, run: () => { toggleTheme(); close(); } });
    if (!query) return out;

    ELEMENTS.forEach((e) =>
      out.push({ id: 'el-' + e.z, group: 'Elements', label: `${e.name} (${e.symbol})`, hint: `${e.mass} g/mol`, keywords: e.symbol, icon: <Grid3x3 size={16} />, run: () => dispatchIntent({ type: 'element', z: e.z }, 'periodic') }),
    );
    const lq = query.toLowerCase();
    const score = (c: Cmd) => {
      if (c.group === 'Calculate') return 100;
      const l = c.label.toLowerCase();
      if (c.group === 'Elements') return c.keywords === query ? 90 : l.startsWith(lq) ? 50 : 0;
      if (l.startsWith(lq)) return 70;
      if (l.includes(lq)) return 40;
      return c.keywords?.includes(lq) || c.hint?.toLowerCase().includes(lq) ? 30 : 0;
    };
    // Keep groups together, ordered by their best hit
    const hits = out.map((c) => ({ c, s: score(c) })).filter((x) => x.s > 0);
    const best = new Map<string, number>();
    hits.forEach(({ c, s }) => best.set(c.group, Math.max(best.get(c.group) ?? 0, s)));
    hits.sort((a, b) => best.get(b.c.group)! - best.get(a.c.group)! || a.c.group.localeCompare(b.c.group) || b.s - a.s);
    const list = hits.slice(0, 30).map((x) => x.c);
    if (!/->|→/.test(query)) list.push({ id: 'pc', group: 'PubChem', label: `Find “${query}” on PubChem`, icon: <Search size={16} />, run: () => dispatchIntent({ type: 'search', q: query }, 'molecule') });
    return list;
  }, [q, setPalette, setModule, toggleTheme, dispatchIntent, sendToStoich]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  return (
    <dialog
      ref={dialogRef}
      aria-label="Search"
      onCancel={(e) => { e.preventDefault(); setPalette(false); }}
      onClick={(e) => e.target === dialogRef.current && setPalette(false)}
      className="mx-auto mt-[10vh] mb-0 w-[min(640px,calc(100vw-24px))] overflow-hidden rounded-xl bg-panel p-0 text-fg shadow-pop backdrop:bg-black/45"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search size={18} className="text-muted" aria-hidden />
        <input
          ref={inputRef}
          value={q}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={commands[sel] ? `palette-${commands[sel].id}` : undefined}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, commands.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            else if (e.key === 'Enter') { e.preventDefault(); commands[sel]?.run(); }
          }}
          placeholder="Page, compound, element, formula or equation"
          className="h-14 min-w-0 flex-1 bg-transparent text-lg outline-none"
        />
        <Kbd>Esc</Kbd>
      </div>
      <div ref={listRef} id="palette-list" role="listbox" aria-label="Results" className="max-h-[56vh] overflow-y-auto p-2">
        {commands.map((c, i) => (
          <div key={c.id}>
            {c.group !== commands[i - 1]?.group && <div className="px-3 pt-2 pb-1 text-sm text-muted">{c.group}</div>}
            <button
              id={`palette-${c.id}`}
              role="option"
              aria-selected={i === sel}
              tabIndex={-1}
              type="button"
              data-idx={i}
              onMouseMove={() => setSel(i)}
              onClick={c.run}
              className={cx('control flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-left', i === sel && 'bg-accent-soft')}
            >
              <span className="shrink-0 text-muted">{c.icon}</span>
              <span className="min-w-0 truncate font-medium">{c.label}</span>
              {c.hint && <span className="ml-auto hidden truncate pl-4 text-sm text-muted sm:block">{c.hint}</span>}
            </button>
          </div>
        ))}
      </div>
    </dialog>
  );
}
