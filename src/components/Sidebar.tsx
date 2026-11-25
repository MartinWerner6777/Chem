import { Moon, Sun, Search, Bot } from 'lucide-react';
import { MODULES } from '../modules/registry';
import { useApp } from '../store/app';
import { cx } from './ui';

export function Sidebar() {
  const { module, setModule, theme, toggleTheme, setPalette, aiOpen, setAi } = useApp();
  return (
    <nav aria-label="Modules" className="flex w-[52px] shrink-0 flex-col items-center gap-1 border-r border-line bg-panel py-2 md:w-[188px] md:items-stretch md:px-2">
      <div className="mb-2 flex h-8 items-center gap-2 px-1.5">
        <Logo />
        <div className="hidden leading-tight md:block">
          <div className="text-[12.5px] font-semibold tracking-tight">ChemLab Studio</div>
          <div className="text-[10.5px] text-faint">v1.0</div>
        </div>
      </div>
      <button
        onClick={() => setPalette(true)}
        className="mb-2 flex h-7 items-center gap-2 rounded-md border border-line bg-bg px-2 text-[12px] text-faint hover:border-line-strong hover:text-muted"
      >
        <Search size={13} />
        <span className="hidden flex-1 text-left md:inline">Search</span>
        <span className="hidden font-mono text-[10.5px] md:inline">⌘K</span>
      </button>
      {MODULES.map((m) => {
        const Icon = m.icon;
        const active = module === m.id;
        return (
          <button
            key={m.id}
            onClick={() => setModule(m.id)}
            title={`${m.label}  (Alt+${m.key})`}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'group flex h-8 items-center gap-2.5 rounded-md px-2 text-[12.5px] transition-colors',
              active ? 'bg-hover text-fg shadow-[inset_2px_0_0_var(--c-accent)]' : 'text-muted hover:bg-hover/60 hover:text-fg',
            )}
          >
            <Icon size={15} strokeWidth={active ? 2 : 1.75} />
            <span className="hidden flex-1 text-left md:inline">{m.label}</span>
          </button>
        );
      })}
      <div className="mt-auto flex flex-col gap-1">
        <button
          onClick={() => setAi(!aiOpen)}
          className={cx('flex h-8 items-center gap-2.5 rounded-md px-2 text-[12.5px]', aiOpen ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-hover hover:text-fg')}
          title="Assistant (Ctrl+J)"
        >
          <Bot size={15} />
          <span className="hidden md:inline">Assistant</span>
        </button>
        <button onClick={toggleTheme} className="flex h-8 items-center gap-2.5 rounded-md px-2 text-[12.5px] text-muted hover:bg-hover hover:text-fg" title="Toggle theme">
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          <span className="hidden md:inline">{theme === 'dark' ? 'Light' : 'Dark'} theme</span>
        </button>
      </div>
    </nav>
  );
}

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="7" fill="var(--c-panel-2)" stroke="var(--c-border-strong)" />
      <g fill="none" stroke="var(--c-accent)" strokeWidth="2">
        <path d="M16 6l8.7 5v10L16 26l-8.7-5V11z" />
        <circle cx="16" cy="16" r="3.2" fill="var(--c-accent)" />
      </g>
    </svg>
  );
}
