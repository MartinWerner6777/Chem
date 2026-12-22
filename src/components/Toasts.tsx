import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react';
import { useApp } from '../store/app';

export function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-20 z-60 flex flex-col items-end gap-2 md:bottom-5 print:hidden" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="enter pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-lg border border-line bg-panel py-2.5 pr-2 pl-3 shadow-pop">
          {t.kind === 'ok' ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-ok" /> : t.kind === 'err' ? <CircleAlert size={17} className="mt-0.5 shrink-0 text-err" /> : <Info size={17} className="mt-0.5 shrink-0 text-accent" />}
          <span className="min-w-0 flex-1 break-words">{t.text}</span>
          <button type="button" onClick={() => dismiss(t.id)} className="rounded p-1 text-muted hover:bg-hover hover:text-fg" aria-label="Dismiss">
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
