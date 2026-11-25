import { Atom, X } from 'lucide-react';
import { moduleById } from '../modules/registry';
import { useApp } from '../store/app';
import { Kbd } from './ui';

export function TopBar() {
  const { module, molecule, setMolecule, setModule } = useApp();
  const def = moduleById(module);
  return (
    <header className="flex h-10 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
      <div className="flex min-w-0 items-baseline gap-2">
        <h1 className="text-[13px] font-semibold">{def.label}</h1>
        <span className="hidden truncate text-[12px] text-faint sm:inline">{def.description}</span>
      </div>
      <div className="ml-auto flex items-center gap-2">
        {molecule && (
          <div className="flex h-6 max-w-[320px] items-center gap-1.5 rounded-md border border-line bg-bg pr-1 pl-2 text-[12px]" title="Active molecule, shared across modules">
            <Atom size={12} className="shrink-0 text-accent" />
            <button className="truncate text-fg hover:underline" onClick={() => setModule('molecule')}>
              {molecule.name}
            </button>
            {molecule.descriptors && <span className="tabular hidden font-mono text-faint lg:inline">{molecule.descriptors.formula}</span>}
            <button onClick={() => setMolecule(null)} className="text-faint hover:text-fg" aria-label="Clear active molecule">
              <X size={12} />
            </button>
          </div>
        )}
        <span className="hidden items-center gap-1 text-[11px] text-faint lg:flex">
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
          commands
        </span>
      </div>
    </header>
  );
}
