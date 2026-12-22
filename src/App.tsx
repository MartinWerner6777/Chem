import { Suspense, useEffect } from 'react';
import { MobileHeader, MobileNav, Sidebar } from './components/Navigation';
import { CommandPalette } from './components/CommandPalette';
import { Toasts } from './components/Toasts';
import { Boundary, Loading } from './components/ui';
import { MODULES, moduleById, moduleBySlug } from './modules/registry';
import { useApp } from './store/app';


/** Keeps the address bar and the open page in step, so back, forward and bookmarks work. */
function useHashRoute() {
  const module = useApp((s) => s.module);
  useEffect(() => {
    const read = () => {
      const m = moduleBySlug(location.hash.slice(2));
      if (m && m.id !== useApp.getState().module) useApp.getState().setModule(m.id);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  useEffect(() => {
    const def = moduleById(useApp.getState().module);
    const hash = `#/${def.slug}`;
    if (location.hash !== hash) {
      if (location.hash) history.pushState(null, '', hash);
      else history.replaceState(null, '', hash);
    }
    document.title = def.id === 'home' ? 'CHEMLAB X' : `${def.label} · CHEMLAB X`;
  }, [module]);
}

export default function App() {
  const { module, theme, paletteOpen } = useApp();
  useHashRoute();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { setPalette, setModule, paletteOpen: palette } = useApp.getState();
      // A bare Alt press is the first half of the page shortcut. Ketcher would
      // queue a deferred handler for it that crashes if the page switches.
      if (e.key === 'Alt') {
        e.stopPropagation();
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') setPalette(!palette);
      else if (e.altKey && !mod && /^Digit[0-8]$/.test(e.code)) {
        // e.code keeps this layout independent (Alt+4 is "¢" on a Mac keyboard)
        setModule(MODULES.find((x) => x.key === e.code.slice(5))!.id);
      } else return;
      e.preventDefault();
      // Handled here, so keep it away from document level listeners (Ketcher
      // queues a deferred handler that would run after its editor unmounts)
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const { component: Active, label } = moduleById(module);

  return (
    <div className="flex h-dvh flex-col overflow-hidden md:flex-row md:py-2 md:pr-2 print:block print:h-auto print:overflow-visible print:p-0">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }} className="sr-only z-50 rounded-md bg-accent px-4 py-2 text-on-accent focus:not-sr-only focus:absolute focus:top-3 focus:left-3">
        Skip to content
      </a>
      <Sidebar />
      <MobileHeader />
      <main id="main" tabIndex={-1} className="relative min-h-0 min-w-0 flex-1 overflow-hidden border-line bg-panel outline-none max-md:border-y md:rounded-xl md:border print:overflow-visible print:border-0">
        <Boundary key={module} label={label}>
          <Suspense fallback={<Loading />}>
            <Active />
          </Suspense>
        </Boundary>
      </main>
      <MobileNav />
      {paletteOpen && <CommandPalette />}
      <Toasts />
    </div>
  );
}
