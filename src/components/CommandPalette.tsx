import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Atom, Bot, Calculator, FlaskRound, Moon, Search, Sigma } from 'lucide-react';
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
  group: string;
  icon: ReactNode;
  run: () => void;
}

export function CommandPalette() {
  const { paletteOpen, setPalette, setModule, toggleTheme, setAi, dispatchIntent } = useApp();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (paletteOpen) {
      setQ('');
      setSel(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [paletteOpen]);

  const commands = useMemo<Cmd[]>(() => {
    const close = () => setPalette(false);
    const query = q.trim();
    const out: Cmd[] = [];
    if (query) {
      if (/->|→|=/.test(query)) {
        out.push({ id: 'bal', group: 'Compute', label: `Balance  ${query}`, icon: <Sigma size={14} />, run: () => dispatchIntent({ type: 'balance', eq: query }, 'stoich') });
      }
      try {
        const p = parseFormula(query);
        if (Object.keys(p.composition).length && /\d|[A-Z].*[A-Z]/.test(query)) {
          out.push({ id: 'mm', group: 'Compute', label: `Molar mass of ${query}`, hint: `${molarMass(p).toFixed(4)} g/mol`, icon: <Calculator size={14} />, run: () => { useApp.getState().sendToStoich(query); close(); } });
        }
      } catch {
        /* not a formula */
      }
      out.push({ id: 'pc', group: 'Compute', label: `Search PubChem for “${query}”`, icon: <Search size={14} />, run: () => dispatchIntent({ type: 'search', q: query }, 'molecule') });
    }
    MODULES.forEach((m) => {
      const Icon = m.icon;
      out.push({ id: 'mod-' + m.id, group: 'Go to', label: m.label, hint: m.description, icon: <Icon size={14} />, run: () => { setModule(m.id); close(); } });
    });
    out.push({ id: 'theme', group: 'Actions', label: 'Toggle light or dark theme', icon: <Moon size={14} />, run: () => { toggleTheme(); close(); } });
    out.push({ id: 'ai', group: 'Actions', label: 'Open assistant', icon: <Bot size={14} />, run: () => { setAi(true); close(); } });
    EXAMPLE_MOLECULES.forEach((m) =>
      out.push({ id: 'ex-' + m.name, group: 'Molecules', label: m.name, hint: m.smiles, icon: <Atom size={14} />, run: () => dispatchIntent({ type: 'smiles', smiles: m.smiles, name: m.name }, 'molecule') }),
    );
    ELEMENTS.forEach((e) =>
      out.push({ id: 'el-' + e.z, group: 'Elements', label: `${e.symbol}  ${e.name}`, hint: `Z ${e.z} · ${e.mass}`, icon: <FlaskRound size={14} />, run: () => dispatchIntent({ type: 'element', z: e.z }, 'periodic') }),
    );
    if (!query) return out.filter((c) => c.group !== 'Elements');
    const lq = query.toLowerCase();
    const score = (c: Cmd) => {
      if (c.group === 'Compute') return 100;
      const l = c.label.toLowerCase();
      if (c.group === 'Elements' && (l.startsWith(lq + ' ') || l.split(/\s+/)[1]?.startsWith(lq))) return 80;
      if (l.startsWith(lq)) return 60;
      if (l.includes(lq)) return 40;
      if (c.hint?.toLowerCase().includes(lq)) return 20;
      return 0;
    };
    return out
      .map((c) => [c, score(c)] as const)
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(([c]) => c);
  }, [q, setPalette, setModule, toggleTheme, setAi, dispatchIntent]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  if (!paletteOpen) return null;
  let lastGroup = '';
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-[12vh] backdrop-blur-[2px]" onMouseDown={() => setPalette(false)}>
      <div role="dialog" aria-label="Command palette" className="w-[min(620px,92vw)] overflow-hidden rounded-xl border border-line-strong bg-panel shadow-2xl shadow-black/50" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Search size={15} className="text-faint" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, commands.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              else if (e.key === 'Enter') { e.preventDefault(); commands[sel]?.run(); }
              else if (e.key === 'Escape') setPalette(false);
            }}
            placeholder="Jump to a module, an element, a molecule, or type a formula or equation"
            className="h-11 flex-1 bg-transparent text-[13.5px] text-fg placeholder:text-faint focus:outline-none"
          />
          <Kbd>Esc</Kbd>
        </div>
        <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-1.5">
          {commands.length === 0 && <div className="p-6 text-center text-muted">No matches</div>}
          {commands.map((c, i) => {
            const header = c.group !== lastGroup ? c.group : null;
            lastGroup = c.group;
            return (
              <div key={c.id}>
                {header && <div className="px-2 pt-2 pb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase">{header}</div>}
                <button
                  data-idx={i}
                  onMouseMove={() => setSel(i)}
                  onClick={c.run}
                  className={cx('flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[12.5px]', i === sel ? 'bg-hover text-fg' : 'text-muted')}
                >
                  <span className={i === sel ? 'text-accent' : 'text-faint'}>{c.icon}</span>
                  <span className="truncate">{c.label}</span>
                  {c.hint && <span className="ml-auto truncate pl-4 font-mono text-[11px] text-faint">{c.hint}</span>}
                  {i === sel && <ArrowRight size={13} className="shrink-0 text-faint" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
