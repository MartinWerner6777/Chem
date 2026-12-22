import { useEffect, useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { autocomplete, detectQueryKind, type PubChemCompound } from '../../lib/chem/pubchem';
import { EXAMPLE_MOLECULES } from '../../data/examples';
import { loadCid, loadSmiles, searchPubChem } from './actions';
import { Button, Note, cx, useDismiss } from '../../components/ui';
import { useApp } from '../../store/app';
import { Formula } from '../../components/Formula';

const KIND = { name: 'name', smiles: 'SMILES', formula: 'formula', inchikey: 'InChIKey', cid: 'PubChem number' } as const;

/** One field for every way to name a compound. The kind of input is detected and shown. */
export function SearchBar({ large, onLoaded }: { large?: boolean; onLoaded?: () => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<PubChemCompound[] | null>(null);
  const [suggest, setSuggest] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(-1);
  const intent = useApp((s) => s.intent);
  const consumeIntent = useApp((s) => s.consumeIntent);
  const box = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  useDismiss(box, open, () => setOpen(false));

  const act = async (fn: () => Promise<boolean>) => {
    ++request.current;
    setBusy(true);
    setError(null);
    setSuggest([]);
    try {
      if (await fn()) {
        setQ('');
        setResults(null);
        setOpen(false);
        onLoaded?.();
      }
    } catch (e) {
      const offline = e instanceof TypeError; // fetch rejects with TypeError when the network fails
      setError(offline ? 'PubChem cannot be reached. A SMILES still works offline.' : `${(e as Error).message}. Check the spelling or try another identifier.`);
    } finally {
      setBusy(false);
    }
  };

  const run = (query: string) => {
    const s = query.trim();
    if (!s) return;
    void act(async () => {
      const example = EXAMPLE_MOLECULES.find((m) => m.name.toLowerCase() === s.toLowerCase());
      if (example || detectQueryKind(s) === 'smiles') {
        // PubChem enriches in the background, the structure is there at once
        const loading = loadSmiles(example?.smiles ?? s, example?.name, example ? 'example' : 'smiles');
        await (example ? Promise.race([loading, new Promise((r) => setTimeout(r, 400))]) : loading);
        return true;
      }
      const r = await searchPubChem(s);
      if (r.length === 1) {
        await loadCid(r[0].cid);
        return true;
      }
      setResults(r);
      setOpen(true);
      return false;
    });
  };

  useEffect(() => {
    const i = consumeIntent('search');
    if (i) {
      setQ(i.q);
      run(i.q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent]);

  const onType = (v: string) => {
    setQ(v);
    setResults(null);
    setError(null);
    setSel(-1);
    const my = ++request.current;
    if (v.trim().length < 3 || detectQueryKind(v) !== 'name') return setSuggest([]);
    setTimeout(() => {
      if (my !== request.current) return;
      autocomplete(v)
        .then((s) => {
          if (my !== request.current) return;
          setSuggest(s);
          setOpen(true);
        })
        .catch(() => setSuggest([]));
    }, 300);
  };

  const kind = q.trim() ? detectQueryKind(q) : null;
  const row = 'control flex min-h-10 w-full items-center gap-4 rounded-md px-3 text-left hover:bg-hover';

  return (
    <div>
      <form ref={box as never} className="relative flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); run(sel >= 0 && suggest[sel] ? suggest[sel] : q); }}>
        <div className="relative min-w-0 flex-1">
          <Search size={large ? 19 : 16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden />
          <input
            id="compound-search"
            value={q}
            onChange={(e) => onType(e.target.value)}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (!suggest.length) return;
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, suggest.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, -1)); }
            }}
            placeholder="Name, formula, SMILES or InChIKey"
            className={cx('control w-full rounded-md border border-control bg-panel hover:border-fg focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent', large ? 'h-12 pr-32 pl-10 text-lg' : 'h-9 pr-28 pl-9 text-base')}
            spellCheck={false}
            autoComplete="off"
            aria-label="Find a compound"
          />
          {kind && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted">{KIND[kind]}</span>}
        </div>
        <Button variant="primary" type="submit" className={large ? 'h-12 px-6 text-lg' : undefined} disabled={busy || !q.trim()} icon={busy ? <Loader2 size={16} className="animate-spin" /> : undefined}>
          Find
        </Button>
        {open && (suggest.length > 0 || results) && (
          <div className="enter absolute top-full right-0 left-0 z-30 mt-1 max-h-80 overflow-auto rounded-lg border border-line bg-panel p-1 shadow-pop">
            {results
              ? results.map((r) => (
                  <button key={r.cid} type="button" onClick={() => act(async () => { await loadCid(r.cid); return true; })} className={row}>
                    <span className="min-w-0 flex-1 truncate font-medium">{r.title}</span>
                    <Formula f={r.formula} className="text-muted" />
                    <span className="w-24 text-right text-muted">{r.mw.toFixed(2)} g/mol</span>
                  </button>
                ))
              : suggest.map((s, i) => (
                  <button key={s} type="button" onClick={() => run(s)} className={cx(row, i === sel && 'bg-accent-soft')}>{s}</button>
                ))}
          </div>
        )}
      </form>
      {error && <div className="mt-2"><Note tone="err">{error}</Note></div>}
      {large && !error && <p className="mt-2 text-sm text-muted">Names and formulas are looked up on PubChem (NIH, USA). A pasted SMILES is read in your browser and not sent.</p>}
    </div>
  );
}
