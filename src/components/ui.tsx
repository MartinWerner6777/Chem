import { clsx } from 'clsx';
import { Component, forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Check, ChevronDown, Copy, Loader2, X } from 'lucide-react';
import { useApp } from '../store/app';

export const cx = clsx;

const FIELD = 'control min-w-0 rounded-md border border-control bg-panel text-base text-fg hover:border-fg focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent disabled:border-line disabled:bg-sunken disabled:text-muted';

/* ---------- Actions ---------- */

type BtnVariant = 'default' | 'primary' | 'ghost' | 'danger';
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'icon'; icon?: ReactNode; pressed?: boolean }>(
  ({ variant = 'default', size = 'md', icon, className, children, pressed, title, ...rest }, ref) => (
    <button
      ref={ref}
      type="button"
      title={title}
      aria-label={size === 'icon' ? title : undefined}
      aria-pressed={pressed}
      className={cx(
        'control inline-flex shrink-0 items-center justify-center gap-2 rounded-md border font-medium whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-45',
        size === 'sm' && 'h-8 px-2.5 text-sm',
        size === 'md' && 'h-9 px-3.5 text-base',
        size === 'icon' && 'icon h-9 w-9 p-0',
        pressed && 'border-accent bg-accent-soft text-accent',
        !pressed && variant === 'default' && 'border-control bg-panel text-fg hover:bg-hover',
        variant === 'primary' && 'border-accent bg-accent text-on-accent hover:border-accent-hover hover:bg-accent-hover',
        !pressed && variant === 'ghost' && 'border-transparent text-fg hover:bg-hover',
        variant === 'danger' && 'border-control bg-panel text-err hover:border-err',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  ),
);
Button.displayName = 'Button';

/** Button that opens a small list. Closes on outside click, Escape and selection. */
export function Menu({ label, icon, items, variant = 'default', size = 'md', align = 'right' }: { label: string; icon?: ReactNode; items: { label: string; hint?: string; onSelect: () => void; disabled?: boolean }[]; variant?: BtnVariant; size?: 'sm' | 'md'; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(root, open, () => setOpen(false));
  return (
    <div ref={root} className="relative">
      <Button variant={variant} size={size} icon={icon} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
        <ChevronDown size={14} aria-hidden />
      </Button>
      {open && (
        <div role="menu" className={cx('enter absolute z-30 mt-1 w-60 rounded-lg border border-line bg-panel p-1 shadow-pop', align === 'right' ? 'right-0' : 'left-0')}>
          {items.map((it) => (
            <button key={it.label} role="menuitem" type="button" disabled={it.disabled} onClick={() => { setOpen(false); it.onSelect(); }} className="control flex min-h-9 w-full items-center justify-between gap-3 rounded-md px-2.5 text-left hover:bg-hover disabled:opacity-45">
              <span>{it.label}</span>
              {it.hint && <span className="text-xs text-muted">{it.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function useDismiss(ref: React.RefObject<HTMLElement | null>, active: boolean, close: () => void) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!active) return;
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && closeRef.current();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [active, ref]);
}

export function CopyButton({ text, label, title }: { text: string; label?: string; title?: string }) {
  const [done, setDone] = useState(false);
  const toast = useApp((s) => s.toast);
  return (
    <Button
      size={label ? 'sm' : 'icon'}
      variant="ghost"
      title={title ?? `Copy ${label ?? ''}`.trim()}
      className={label ? undefined : 'h-8 w-8'}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        } catch {
          toast('Clipboard is not available', 'err');
        }
      }}
      icon={done ? <Check size={15} className="text-ok" /> : <Copy size={15} />}
    >
      {label && (done ? 'Copied' : label)}
    </Button>
  );
}

/* ---------- Inputs ---------- */

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...rest }, ref) => (
  <input ref={ref} className={cx(FIELD, 'h-9 w-full px-2.5', className)} {...rest} />
));
Input.displayName = 'Input';

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(FIELD, 'h-9 pr-1 pl-2', className)} {...rest}>
      {children}
    </select>
  );
}

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('flex min-w-0 cursor-default flex-col gap-1', className)}>
      <span className="text-sm font-medium">
        {label}
        {hint && <span className="ml-1.5 font-normal text-muted">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function NumberInput({ value, onChange, step = 'any', className, ...rest }: { value: number | ''; onChange: (v: number | '') => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return <Input type="number" inputMode="decimal" step={step} value={value} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} className={className} {...rest} />;
}

/** A number and its unit read and tab as one control. */
export function UnitInput<U extends string>({ value, onChange, unit, units, onUnit, ...rest }: { value: number | ''; onChange: (v: number | '') => void; unit: U; units?: readonly U[]; onUnit?: (u: U) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <div className="flex">
      <NumberInput value={value} onChange={onChange} className="rounded-r-none" {...rest} />
      {units ? (
        <select aria-label="Unit" value={unit} onChange={(e) => onUnit?.(e.target.value as U)} className={cx(FIELD, '-ml-px h-9 w-[76px] shrink-0 rounded-l-none bg-sunken pl-2')}>
          {units.map((u) => <option key={u} value={u}>{UNIT_LABEL[u] ?? u}</option>)}
        </select>
      ) : (
        <span className="control -ml-px flex h-9 shrink-0 items-center rounded-r-md border border-control bg-sunken px-2.5 text-muted">{unit}</span>
      )}
    </div>
  );
}
const UNIT_LABEL: Record<string, string> = { uL: 'µL', ug: 'µg', uM: 'µM', m3: 'm³', M: 'mol/L', mM: 'mmol/L', C: '°C' };

export function Slider({ label, value, min, max, step = 1, onChange, unit }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted">{value}{unit && ` ${unit}`}</span>
      </div>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => onChange(+e.target.value)} />
    </div>
  );
}

export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="inline-flex min-h-8 items-center gap-2 text-base">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

/** Quick fill values below an input. */
export function Suggestions({ items, onPick, label = 'Try' }: { items: { label: ReactNode; value: string }[]; onPick: (v: string) => void; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <span className="text-muted">{label}</span>
      {items.map((it) => (
        <button key={it.value} type="button" onClick={() => onPick(it.value)} className="min-h-6 text-left text-accent underline decoration-accent/35 underline-offset-4 hover:decoration-accent">
          {it.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Navigation inside a page ---------- */

function onArrow(e: React.KeyboardEvent<HTMLDivElement>) {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab],[role=radio]')];
  const i = tabs.indexOf(document.activeElement as HTMLButtonElement);
  if (i < 0) return;
  const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
  next.focus();
  next.click();
}

interface Choice<T> { id: T; label: ReactNode; icon?: ReactNode }

/** Page level tabs. They scroll sideways when the screen is narrow. */
export function Tabs<T extends string>({ value, onChange, items, label, className }: { value: T; onChange: (v: T) => void; items: Choice<T>[]; label: string; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [value]);
  return (
    <div ref={root} role="tablist" aria-label={label} onKeyDown={onArrow} className={cx('flex gap-6 overflow-x-auto [scrollbar-width:none]', className)}>
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          type="button"
          tabIndex={value === it.id ? 0 : -1}
          aria-selected={value === it.id}
          onClick={() => onChange(it.id)}
          className={cx('flex h-11 shrink-0 items-center gap-1.5 border-b-2 text-base font-medium whitespace-nowrap -outline-offset-2 transition-colors', value === it.id ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-fg')}
        >
          {it.icon}
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** Two to five options where one is always active, such as a view mode. */
export function Segmented<T extends string>({ value, onChange, items, label, className }: { value: T; onChange: (v: T) => void; items: Choice<T>[]; label: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onArrow} className={cx('inline-flex', className)}>
      {items.map((it) => (
        <button
          key={it.id}
          role="radio"
          type="button"
          tabIndex={value === it.id ? 0 : -1}
          aria-checked={value === it.id}
          onClick={() => onChange(it.id)}
          className={cx(
            'control relative -ml-px inline-flex h-9 flex-1 items-center justify-center gap-1.5 border px-3 text-base font-medium whitespace-nowrap first:ml-0 first:rounded-l-md last:rounded-r-md',
            value === it.id ? 'z-1 border-accent bg-accent-soft text-accent' : 'border-control bg-panel text-fg hover:bg-hover',
          )}
        >
          {it.icon}
          {it.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Layout ---------- */

/** Every module starts with the same header. Its content decides the layout below. */
export function Page({ title, meta, actions, tabs, children }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode; tabs?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-line px-4 md:px-6 print:hidden">
        <div className={cx('flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3', tabs && 'pb-0')}>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
            {meta && <div className="text-base text-muted">{meta}</div>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {tabs}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto print:overflow-visible">{children}</div>
    </div>
  );
}

/** Titled region. Regions are separated by lines and space, not by boxes. */
export function Section({ title, actions, children, className, hint }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; hint?: ReactNode }) {
  return (
    <section className={cx('min-w-0', className)}>
      {(title || actions) && (
        <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {hint && <p className="text-sm text-muted">{hint}</p>}
          </div>
          {actions && <div className="flex items-center gap-1">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** One fact per line. Use inside <dl>. */
export function Fact({ label, value, unit, tone }: { label: ReactNode; value: ReactNode; unit?: string; tone?: 'ok' | 'warn' | 'err' }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-4 border-b border-line py-1.5 last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className={cx('min-w-0 text-right font-medium break-words', tone === 'ok' && 'text-ok', tone === 'warn' && 'text-warn', tone === 'err' && 'text-err')}>
        {value}
        {unit && <span className="ml-1 font-normal text-muted">{unit}</span>}
      </dd>
    </div>
  );
}

/** The answer of a calculation. One per page. */
export function Result({ label, value, unit, children }: { label: ReactNode; value: ReactNode; unit?: ReactNode; children?: ReactNode }) {
  return (
    <div className="border-l-4 border-accent bg-sunken px-5 py-4" aria-live="polite">
      <div className="text-base text-muted">{label}</div>
      <div className="mt-0.5 text-2xl font-semibold tracking-tight break-words">
        {value}
        {unit && <span className="ml-1.5 text-lg font-normal tracking-normal text-muted">{unit}</span>}
      </div>
      {children && <div className="mt-1.5 text-base text-muted">{children}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-sunken px-1.5 font-sans text-xs text-muted">{children}</kbd>;
}

export function Badge({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'ok' | 'warn' | 'err' }) {
  return (
    <span className={cx('inline-flex items-center gap-1 text-sm font-medium', tone === 'default' && 'text-muted', tone === 'ok' && 'text-ok', tone === 'warn' && 'text-warn', tone === 'err' && 'text-err')}>
      {tone === 'ok' && <Check size={14} aria-hidden />}
      {tone === 'err' && <X size={14} aria-hidden />}
      {children}
    </span>
  );
}

/** Inline message next to what caused it. */
export function Note({ tone = 'info', children, action }: { tone?: 'info' | 'warn' | 'err'; children: ReactNode; action?: ReactNode }) {
  return (
    <div role={tone === 'err' ? 'alert' : undefined} className={cx('flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md px-3 py-2 text-base', tone === 'info' && 'bg-accent-soft', tone === 'warn' && 'bg-warn/10 text-warn', tone === 'err' && 'bg-err/8 text-err')}>
      <div className="min-w-0 flex-1 basis-60">{children}</div>
      {action}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return children ? <Note tone="err">{children}</Note> : null;
}

export function Empty({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex h-full min-h-48 flex-col items-center justify-center gap-1 p-6 text-center">
      <div className="text-lg font-semibold">{title}</div>
      {hint && <div className="max-w-md text-muted">{hint}</div>}
      {children && <div className="mt-3 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

export function StepList({ steps }: { steps: { label: string; expr: string; value?: string }[] }) {
  return (
    <ol className="divide-y divide-line">
      {steps.map((s, i) => (
        <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
          <div className="min-w-0">
            <div className="text-sm text-muted">{s.label}</div>
            <div className="break-words">{s.expr}</div>
          </div>
          {s.value && <span className="ml-auto text-right font-semibold">{s.value}</span>}
        </li>
      ))}
    </ol>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex h-full min-h-32 items-center justify-center gap-2 text-muted">
      <Loader2 size={16} className="animate-spin" />
      {label}
    </div>
  );
}

/** Native modal dialog. The browser handles focus trapping and Escape. */
export function Dialog({ title, onClose, children, className }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()} className={cx('m-auto w-[min(440px,calc(100vw-32px))] rounded-xl bg-panel p-0 text-fg shadow-pop backdrop:bg-black/45', className)}>
      <div className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <Button size="icon" variant="ghost" title="Close" icon={<X size={18} />} onClick={onClose} />
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Tooltip box shared by all charts. */
export function ChartTip({ title, rows }: { title?: ReactNode; rows: { color?: string; label: ReactNode; value?: ReactNode }[] }) {
  return (
    <div className="rounded-md border border-line bg-panel px-3 py-2 text-sm shadow-pop">
      {title && <div className="mb-0.5 font-semibold">{title}</div>}
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          {r.color && <span className="h-2.5 w-2.5 rounded-xs" style={{ background: r.color }} />}
          <span className="text-muted">{r.label}</span>
          {r.value !== undefined && <span className="ml-auto pl-3 font-medium">{r.value}</span>}
        </div>
      ))}
    </div>
  );
}

/** Axis styling shared by all charts. */
export const AXIS = { tick: { fill: 'var(--c-muted)', fontSize: 12 }, stroke: 'var(--c-control)', tickLine: false } as const;
export const axisLabel = (value: string) => ({ value, fill: 'var(--c-muted)', fontSize: 12 });

export function downloadBlob(data: BlobPart, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export class Boundary extends Component<{ children: ReactNode; label: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Empty title={`${this.props.label} stopped working`} hint={<>Your saved work is not affected. <span className="block pt-1 font-mono text-sm">{this.state.error.message}</span></>}>
        <Button variant="primary" onClick={() => this.setState({ error: null })}>Try again</Button>
        <Button onClick={() => location.reload()}>Reload the page</Button>
      </Empty>
    );
  }
}
