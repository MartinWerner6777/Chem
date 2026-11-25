import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useApp } from '../store/app';

export function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div className="pointer-events-none fixed right-3 bottom-3 z-[60] flex flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto flex max-w-sm items-start gap-2 rounded-md border border-line-strong bg-panel px-3 py-2 text-[12.5px] shadow-lg shadow-black/30">
          {t.kind === 'ok' ? <CheckCircle2 size={14} className="mt-0.5 text-ok" /> : t.kind === 'err' ? <AlertCircle size={14} className="mt-0.5 text-err" /> : <Info size={14} className="mt-0.5 text-accent" />}
          <span className="flex-1">{t.text}</span>
          <button onClick={() => dismiss(t.id)} className="text-faint hover:text-fg" aria-label="Dismiss">
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
