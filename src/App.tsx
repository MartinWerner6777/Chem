import { Component, Suspense, lazy, useEffect, type ReactNode } from 'react';
import { Sidebar } from './components/Sidebar';
import { CommandPalette } from './components/CommandPalette';
import { Toasts } from './components/Toasts';
import { Loading } from './components/ui';
import { TopBar } from './components/TopBar';
import { MODULES, moduleById } from './modules/registry';
import { useApp } from './store/app';

const AIPanel = lazy(() => import('./components/AIPanel'));

export default function App() {
  const { module, theme, setPalette, paletteOpen, aiOpen, setAi, setModule } = useApp();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette(!useApp.getState().paletteOpen);
      } else if (mod && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setAi(!useApp.getState().aiOpen);
      } else if (e.altKey && /^[1-8]$/.test(e.key)) {
        const m = MODULES.find((x) => x.key === e.key);
        if (m) {
          e.preventDefault();
          setModule(m.id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPalette, setAi, setModule]);

  const Active = moduleById(module).component;

  return (
    <div className="flex h-full overflow-hidden">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="relative min-h-0 flex-1 overflow-hidden">
          <ErrorBoundary key={module}>
            <Suspense fallback={<Loading />}>
              <Active />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      {aiOpen && (
        <Suspense fallback={null}>
          <AIPanel />
        </Suspense>
      )}
      {paletteOpen && <CommandPalette />}
      <Toasts />
    </div>
  );
}


class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <div className="m-6 rounded-lg border border-err/30 bg-err/5 p-4">
          <div className="font-semibold text-err">This module crashed</div>
          <pre className="mt-2 font-mono text-[12px] whitespace-pre-wrap text-muted">{this.state.error.message}</pre>
          <button className="mt-3 text-accent underline" onClick={() => this.setState({ error: null })}>
            Reload module
          </button>
        </div>
      );
    return this.props.children;
  }
}
