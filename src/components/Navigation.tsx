import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Ellipsis, Moon, Search, Sun } from 'lucide-react';
import { GROUPS, MODULES, moduleById } from '../modules/registry';
import { useApp, type ModuleId } from '../store/app';
import { useRDKit } from '../modules/molecule/useRDKit';
import { loadSmiles } from '../modules/molecule/actions';
import { molSvg } from '../lib/chem/rdkit';
import { EXAMPLE_MOLECULES } from '../data/examples';
import { Button, Dialog, Kbd, cx, useDismiss } from './ui';
import { Formula } from './Formula';

const MOD = /Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘' : 'Ctrl';

export function Wordmark() {
  return (
    <span className="text-lg font-bold tracking-tight">
      CHEMLAB<span className="ml-1 text-accent">X</span>
    </span>
  );
}

/** 2D drawing of a structure. Stays blank until RDKit is ready. */
export function StructureThumb({ smiles, className, w = 200, h = 96 }: { smiles: string; className?: string; w?: number; h?: number }) {
  const { R } = useRDKit();
  let svg = '';
  if (R) {
    try {
      svg = molSvg(R, smiles, w, h);
    } catch {
      /* unreadable structure, leave the space empty */
    }
  }
  return <div aria-hidden className={cx('mol-svg flex items-center justify-center', className)} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/**
 * The compound everything refers to. It sits above the navigation because
 * Properties, Spectra, Calculations and Report all read from it.
 */
function CurrentCompound({ compact }: { compact?: boolean }) {
  const { molecule, history, setModule, toast } = useApp();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(root, open, () => setOpen(false));
  const recent = history.filter((h) => h.smiles !== molecule?.smiles).slice(0, 5);
  const examples = EXAMPLE_MOLECULES.filter((e) => e.name !== molecule?.name && !recent.some((r) => r.name === e.name)).slice(0, 4);
  const pick = (m: { smiles: string; name: string }) => {
    setOpen(false);
    loadSmiles(m.smiles, m.name, 'example').catch((e: Error) => toast(e.message, 'err'));
  };
  const formula = molecule?.descriptors?.formula ?? molecule?.pubchem?.formula;
  const list = (title: string, items: { smiles: string; name: string }[]) =>
    items.length > 0 && (
      <div>
        <div className="px-2.5 pt-2 pb-1 text-sm text-muted">{title}</div>
        {items.map((m) => (
          <button key={m.smiles} type="button" onClick={() => pick(m)} className="control block min-h-8 w-full truncate rounded-md px-2.5 text-left hover:bg-hover">{m.name}</button>
        ))}
      </div>
    );
  return (
    <div ref={root} className={cx('relative', compact && 'min-w-0 flex-1')}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={molecule ? `Current compound ${molecule.name}. Change` : 'Choose a compound'}
        onClick={() => setOpen(!open)}
        className={cx('w-full rounded-lg border border-line bg-panel text-left hover:border-control', compact ? 'control flex h-10 items-center gap-2 px-3' : 'p-3')}
      >
        {!compact && molecule && <StructureThumb smiles={molecule.smiles} className="mb-2 h-24" />}
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{molecule?.name ?? 'Choose a compound'}</span>
            {!compact && <span className="block truncate text-sm text-muted">{formula ? <Formula f={formula} /> : 'All pages work with it'}</span>}
          </span>
          <ChevronDown size={16} className="shrink-0 text-muted" aria-hidden />
        </span>
      </button>
      {open && (
        <div className="enter absolute top-full right-0 left-0 z-40 mt-1 rounded-lg border border-line bg-panel p-1 shadow-pop">
          <button type="button" onClick={() => { setOpen(false); setModule('molecule'); setTimeout(() => document.getElementById('compound-search')?.focus(), 150); }} className="control flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 text-left font-medium text-accent hover:bg-hover">
            <Search size={15} aria-hidden /> Find a compound
          </button>
          {list('Recent', recent)}
          {list('Examples', examples)}
        </div>
      )}
    </div>
  );
}

function NavLink({ id, children }: { id: ModuleId; children: ReactNode }) {
  const active = useApp((s) => s.module === id);
  const def = moduleById(id);
  return (
    <a
      href={`#/${def.slug}`}
      aria-current={active ? 'page' : undefined}
      title={`${def.description} (Alt ${def.key})`}
      className={cx('flex h-9 items-center rounded-md px-3 font-medium transition-colors', active ? 'bg-accent text-on-accent' : 'hover:bg-line')}
    >
      {children}
    </a>
  );
}

export function Sidebar() {
  const { theme, toggleTheme, setPalette } = useApp();
  const tool = 'flex h-9 w-full items-center gap-2.5 rounded-md px-3 text-left transition-colors hover:bg-line';
  return (
    <aside className="hidden w-60 shrink-0 flex-col overflow-y-auto px-3 py-3 md:flex print:hidden">
      <a href="#/start" className="mb-3 px-3" aria-label="CHEMLAB X, start page"><Wordmark /></a>
      <button type="button" onClick={() => setPalette(true)} className="mb-3 flex h-9 shrink-0 items-center gap-2.5 rounded-md border border-control bg-panel px-3 text-muted hover:border-fg">
        <Search size={15} aria-hidden /> Search <span className="ml-auto"><Kbd>{MOD} K</Kbd></span>
      </button>
      <CurrentCompound />
      <nav aria-label="Pages" className="mt-3 flex-1">
        <NavLink id="home">Start</NavLink>
        {GROUPS.map((g) => (
          <div key={g} role="group" aria-label={g} className="mt-3">
            <div className="px-3 pb-0.5 text-sm text-muted">{g}</div>
            {MODULES.filter((m) => m.group === g).map((m) => <NavLink key={m.id} id={m.id}>{m.label}</NavLink>)}
          </div>
        ))}
      </nav>
      <div className="mt-4 border-t border-control/40 pt-2">
        <button type="button" onClick={toggleTheme} className={tool}>
          {theme === 'dark' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />} {theme === 'dark' ? 'Light theme' : 'Dark theme'}
        </button>
      </div>
    </aside>
  );
}

export function MobileHeader() {
  const { setPalette, module } = useApp();
  return (
    <div className="flex shrink-0 items-center gap-1.5 px-3 py-2 md:hidden print:hidden">
      {module === 'home' ? <div className="flex-1"><Wordmark /></div> : <CurrentCompound compact />}
      <Button size="icon" variant="ghost" title="Search" icon={<Search size={19} />} onClick={() => setPalette(true)} />
    </div>
  );
}

const TABS: ModuleId[] = ['home', 'molecule', 'stoich', 'spectra'];

export function MobileNav() {
  const { module, theme, toggleTheme } = useApp();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [module]);
  const item = 'flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium';
  const rest = MODULES.filter((m) => !TABS.includes(m.id));
  return (
    <nav aria-label="Pages" className="flex shrink-0 pb-[env(safe-area-inset-bottom)] md:hidden print:hidden">
      {TABS.map((id) => {
        const { icon: Icon, label, slug } = moduleById(id);
        return (
          <a key={id} href={`#/${slug}`} aria-current={module === id ? 'page' : undefined} className={cx(item, module === id ? 'text-accent' : 'text-muted')}>
            <Icon size={20} strokeWidth={module === id ? 2.4 : 1.8} />
            {label}
          </a>
        );
      })}
      <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" className={cx(item, rest.some((m) => m.id === module) ? 'text-accent' : 'text-muted')}>
        <Ellipsis size={20} />
        {rest.find((m) => m.id === module)?.label ?? 'More'}
      </button>
      {more && (
        <Dialog title="More pages" onClose={() => setMore(false)} className="mb-3!">
          <ul className="divide-y divide-line">
            {rest.map(({ id, label, description, icon: Icon, slug }) => (
              <li key={id}>
                <a href={`#/${slug}`} onClick={() => setMore(false)} aria-current={module === id ? 'page' : undefined} className={cx('flex items-center gap-3 py-2.5', module === id && 'text-accent')}>
                  <Icon size={20} />
                  <span><span className="block font-medium">{label}</span><span className="block text-sm text-muted">{description}</span></span>
                </a>
              </li>
            ))}
          </ul>
          <Button className="mt-3 w-full" icon={theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />} onClick={toggleTheme}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</Button>
        </Dialog>
      )}
    </nav>
  );
}
