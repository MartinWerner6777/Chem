import { useState } from 'react';
import { ArrowRight, Plus, Save, Trash2 } from 'lucide-react';
import { useApp, type Intent, type ModuleId } from '../../store/app';
import { hasUnsavedWork, useExperiments, type Experiment } from '../../store/experiments';
import { loadSmiles } from '../molecule/actions';
import { SearchBar } from '../molecule/SearchBar';
import { EXAMPLE_MOLECULES } from '../../data/examples';
import { StructureThumb } from '../../components/Navigation';
import { Button, Dialog, Input, Note, Section, Suggestions } from '../../components/ui';
import { Formula } from '../../components/Formula';

/** Named by what someone wants to get done, not by the page that does it. */
const TASKS: { label: string; module: ModuleId; intent?: Intent }[] = [
  { label: 'Balance an equation', module: 'stoich', intent: { type: 'tab', tab: 'balance' } },
  { label: 'Prepare or dilute a solution', module: 'stoich', intent: { type: 'tab', tab: 'solution' } },
  { label: 'Work out a yield', module: 'stoich', intent: { type: 'tab', tab: 'limiting' } },
  { label: 'Calculate a pH', module: 'stoich', intent: { type: 'tab', tab: 'ph' } },
  { label: 'Evaluate a spectrum or titration', module: 'spectra' },
  { label: 'Screen a list of molecules', module: 'predict', intent: { type: 'tab', tab: 'batch' } },
  { label: 'Draw an experimental setup', module: 'lab' },
  { label: 'Look up an element', module: 'periodic' },
  { label: 'Compare hydrogen costs', module: 'process' },
  { label: 'Write and print the report', module: 'report' },
];

const when = (t: number) => {
  const d = new Date(t);
  const today = new Date().toDateString() === d.toDateString();
  return today ? `today, ${d.toLocaleTimeString('en-GB', { timeStyle: 'short' })}` : d.toLocaleDateString('en-GB', { dateStyle: 'medium' });
};

export default function Home() {
  const { setModule, dispatchIntent, toast } = useApp();
  const go = (t: (typeof TASKS)[number]) => (t.intent ? dispatchIntent(t.intent, t.module) : setModule(t.module));
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 pt-8 pb-12 md:px-10 md:pt-14">
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Which compound are you working on?</h1>
        <p className="mt-2 mb-5 max-w-2xl text-lg text-muted">Pick it once. Properties, spectra, calculations and the report all follow.</p>
        <div className="max-w-3xl">
          <SearchBar large onLoaded={() => setModule('molecule')} />
          <div className="mt-3">
            <Suggestions
              label="Examples"
              items={EXAMPLE_MOLECULES.slice(0, 5).map((m) => ({ label: m.name, value: m.smiles }))}
              onPick={(s) => {
                loadSmiles(s, EXAMPLE_MOLECULES.find((m) => m.smiles === s)?.name, 'example').catch((e: Error) => toast(e.message, 'err'));
                setModule('molecule');
              }}
            />
          </div>
        </div>
        <div className="mt-10 grid gap-10 border-t border-line pt-8 md:mt-14 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-16">
          <Experiments />
          <Section title="Start with a task">
            <ul className="divide-y divide-line border-y border-line">
              {TASKS.map((t) => (
                <li key={t.label}>
                  <button type="button" onClick={() => go(t)} className="control group flex min-h-10 w-full items-center justify-between gap-3 text-left hover:text-accent">
                    {t.label}
                    <ArrowRight size={16} aria-hidden className="text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </div>
  );
}

function Experiments() {
  const { list, current, save, update, open, startNew, remove, undoRemove } = useExperiments();
  const molecule = useApp((s) => s.molecule);
  const { setModule, toast } = useApp.getState();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [pending, setPending] = useState<Experiment | 'new' | null>(null);
  const [removed, setRemoved] = useState<Experiment | null>(null);
  const active = list.find((e) => e.id === current);
  const dirty = hasUnsavedWork();

  const run = (target: Experiment | 'new') => {
    setPending(null);
    if (target === 'new') {
      startNew();
      toast('Started with an empty workspace', 'ok');
    } else if (open(target.id)) {
      toast(`Opened ${target.name}`, 'ok');
      setModule(target.molecule ? 'molecule' : 'report');
    }
  };
  const ask = (target: Experiment | 'new') => (dirty ? setPending(target) : run(target));
  const beginSave = () => {
    setName(molecule?.name ?? '');
    setNaming(true);
  };

  return (
    <Section
      title="Experiments"
      actions={
        <>
          {active && dirty && <Button size="sm" variant="primary" icon={<Save size={15} />} onClick={() => { if (update()) toast(`Saved ${active.name}`, 'ok'); }}>Save changes</Button>}
          {!active && <Button size="sm" icon={<Save size={15} />} onClick={beginSave}>Save current work</Button>}
          {(active || dirty) && <Button size="sm" variant="ghost" icon={<Plus size={15} />} onClick={() => ask('new')}>New</Button>}
        </>
      }
    >
      {removed && (
        <div className="mb-3">
          <Note action={<Button size="sm" onClick={() => { undoRemove(removed); setRemoved(null); }}>Undo</Button>}>Deleted {removed.name}.</Note>
        </div>
      )}
      {list.length === 0 ? (
        <div className="border-y border-line py-6 text-muted">
          <p className="max-w-lg">Save your compound, spectrum, calculations, apparatus and report under one name and come back to them later. Experiments stay in this browser and are not uploaded.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {list.map((e) => {
            const f = e.molecule?.descriptors?.formula;
            return (
              <li key={e.id} className="flex items-center gap-2">
                <button type="button" onClick={() => (e.id === current ? setModule('molecule') : ask(e))} className="group flex min-w-0 flex-1 items-center gap-4 py-2 text-left">
                  {e.molecule ? <StructureThumb smiles={e.molecule.smiles} w={112} h={64} className="h-14 w-24 shrink-0" /> : <span className="h-14 w-24 shrink-0" />}
                  <span className="min-w-0">
                    <span className="block truncate font-semibold group-hover:text-accent">{e.name}</span>
                    <span className="block truncate text-sm text-muted">
                      {f && <><Formula f={f} />, </>}saved {when(e.savedAt)}{e.id === current && (dirty ? ', open with changes' : ', open now')}
                    </span>
                  </span>
                </button>
                <Button size="icon" variant="ghost" title={`Delete ${e.name}`} icon={<Trash2 size={16} />} onClick={() => setRemoved(remove(e.id) ?? null)} />
              </li>
            );
          })}
        </ul>
      )}

      {naming && (
        <Dialog title="Save current work" onClose={() => setNaming(false)}>
          <form onSubmit={(e) => { e.preventDefault(); if (name.trim() && save(name.trim())) { setNaming(false); toast(`Saved ${name.trim()}`, 'ok'); } }}>
            <label className="block font-medium">Name<Input autoFocus value={name} onChange={(e) => setName(e.target.value)} className="mt-1" placeholder="Caffeine extraction, 12 May" /></label>
            <div className="mt-4 flex justify-end gap-2">
              <Button onClick={() => setNaming(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={!name.trim()}>Save</Button>
            </div>
          </form>
        </Dialog>
      )}
      {pending && (
        <Dialog title="Keep your current work?" onClose={() => setPending(null)}>
          <p>{active ? `${active.name} has changes that are not saved.` : 'Your current work is not saved as an experiment.'} It will be replaced.</p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button variant="danger" onClick={() => run(pending)}>Replace it</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!active) { setPending(null); beginSave(); }
                else if (update()) run(pending);
              }}
            >
              {active ? 'Save and continue' : 'Save it first'}
            </Button>
          </div>
        </Dialog>
      )}
    </Section>
  );
}
