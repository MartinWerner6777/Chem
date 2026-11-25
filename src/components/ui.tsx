import { clsx } from 'clsx';
import { Component, forwardRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Check, Copy, Loader2 } from 'lucide-react';
import { useApp } from '../store/app';

export const cx = clsx;

type BtnVariant = 'default' | 'primary' | 'ghost' | 'danger';
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'icon'; icon?: ReactNode }>(
  ({ variant = 'default', size = 'md', icon, className, children, ...rest }, ref) => (
    <button
      ref={ref}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md border font-medium whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-40',
        size === 'sm' && 'h-6 px-2 text-[11.5px]',
        size === 'md' && 'h-7 px-2.5 text-[12.5px]',
        size === 'icon' && 'h-7 w-7 p-0',
        variant === 'default' && 'border-line bg-panel-2 text-fg hover:bg-hover hover:border-line-strong',
        variant === 'primary' && 'border-accent/60 bg-accent-soft text-accent hover:bg-accent/20',
        variant === 'ghost' && 'border-transparent text-muted hover:bg-hover hover:text-fg',
        variant === 'danger' && 'border-line bg-panel-2 text-err hover:border-err/50',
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

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...rest }, ref) => (
  <input
    ref={ref}
    className={cx(
      'h-7 w-full min-w-0 rounded-md border border-line bg-bg px-2 text-[12.5px] text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none',
      className,
    )}
    {...rest}
  />
));
Input.displayName = 'Input';

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx('h-7 rounded-md border border-line bg-bg px-1.5 text-[12.5px] text-fg focus:border-accent/60 focus:outline-none', className)} {...rest}>
      {children}
    </select>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('flex min-w-0 flex-col gap-1', className)}>
      <span className="flex items-baseline justify-between text-[11px] font-medium tracking-wide text-muted uppercase">
        {label}
        {hint && <span className="font-normal tracking-normal text-faint normal-case">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function NumberInput({ value, onChange, step = 'any', ...rest }: { value: number | ''; onChange: (v: number | '') => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <Input
      type="number"
      step={step}
      value={value}
      onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
      className="tabular font-mono"
      {...rest}
    />
  );
}

export function Panel({ title, actions, children, className, bodyClass }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cx('flex min-h-0 min-w-0 flex-col rounded-lg border border-line bg-panel', className)}>
      {(title || actions) && (
        <header className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
          <h3 className="truncate text-[12px] font-semibold tracking-wide text-fg">{title}</h3>
          <div className="flex items-center gap-1">{actions}</div>
        </header>
      )}
      <div className={cx('min-h-0 flex-1', bodyClass ?? 'p-3')}>{children}</div>
    </section>
  );
}

export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; icon?: ReactNode }[]; className?: string }) {
  return (
    <div role="tablist" className={cx('inline-flex h-7 items-center gap-0.5 rounded-md border border-line bg-bg p-0.5', className)}>
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          aria-selected={value === it.id}
          onClick={() => onChange(it.id)}
          className={cx(
            'inline-flex h-full items-center gap-1 rounded-[4px] px-2 text-[12px] font-medium transition-colors',
            value === it.id ? 'bg-panel-2 text-fg shadow-[inset_0_0_0_1px_var(--c-border-strong)]' : 'text-muted hover:text-fg',
          )}
        >
          {it.icon}
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-panel-2 px-1 font-mono text-[10.5px] text-muted">{children}</kbd>;
}

export function Stat({ label, value, unit, mono = true, tone }: { label: string; value: ReactNode; unit?: string; mono?: boolean; tone?: 'ok' | 'warn' | 'err' }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3 border-b border-line/70 py-1.5 last:border-0">
      <span className="truncate text-muted">{label}</span>
      <span className={cx('truncate text-right', mono && 'tabular font-mono', tone === 'ok' && 'text-ok', tone === 'warn' && 'text-warn', tone === 'err' && 'text-err')}>
        {value}
        {unit && <span className="ml-1 text-faint">{unit}</span>}
      </span>
    </div>
  );
}

export function Badge({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'ok' | 'warn' | 'err' | 'accent' }) {
  return (
    <span
      className={cx(
        'inline-flex h-5 items-center rounded border px-1.5 text-[11px] font-medium',
        tone === 'default' && 'border-line text-muted',
        tone === 'ok' && 'border-ok/40 text-ok',
        tone === 'warn' && 'border-warn/40 text-warn',
        tone === 'err' && 'border-err/40 text-err',
        tone === 'accent' && 'border-accent/40 text-accent',
      )}
    >
      {children}
    </span>
  );
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  const toast = useApp((s) => s.toast);
  return (
    <Button
      size="sm"
      variant="ghost"
      title={`Copy ${label ?? ''}`.trim()}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        } catch {
          toast('Clipboard is not available', 'err');
        }
      }}
      icon={done ? <Check size={12} /> : <Copy size={12} />}
    >
      {label}
    </Button>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <div className="rounded-md border border-err/30 bg-err/5 px-2.5 py-1.5 text-[12px] text-err">{children}</div>;
}

export function Empty({ icon, title, hint, children }: { icon?: ReactNode; title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
      {icon && <div className="text-faint">{icon}</div>}
      <div className="font-medium text-fg">{title}</div>
      {hint && <div className="max-w-sm text-muted">{hint}</div>}
      {children}
    </div>
  );
}

export function StepList({ steps }: { steps: { label: string; expr: string; value?: string }[] }) {
  return (
    <ol className="space-y-0">
      {steps.map((s, i) => (
        <li key={i} className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-baseline gap-2 border-b border-line/60 py-1.5 last:border-0">
          <span className="tabular font-mono text-[11px] text-faint">{i + 1}</span>
          <div className="min-w-0">
            <div className="text-[11.5px] text-muted">{s.label}</div>
            <div className="font-mono text-[12px] break-words text-fg">{s.expr}</div>
          </div>
          {s.value && <span className="tabular font-mono text-[12px] text-accent">{s.value}</span>}
        </li>
      ))}
    </ol>
  );
}

export function downloadBlob(data: BlobPart, filename: string, type: string) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Loading({ label = 'Loading module' }: { label?: string }) {
  return (
    <div className="flex h-full items-center justify-center gap-2 text-muted">
      <Loader2 size={15} className="animate-spin" />
      {label}
    </div>
  );
}

export class SoftBoundary extends Component<{ children: ReactNode; label: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
          <div className="font-medium text-err">{this.props.label} failed to load</div>
          <div className="max-w-sm font-mono text-[11px] text-muted">{this.state.error.message}</div>
          <button className="text-accent underline" onClick={() => this.setState({ error: null })}>Retry</button>
        </div>
      );
    return this.props.children;
  }
}
