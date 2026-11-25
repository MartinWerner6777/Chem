import { useEffect, useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { autocomplete, detectQueryKind, type PubChemCompound, type QueryKind } from '../../lib/chem/pubchem';
import { searchPubChem, loadCid } from './actions';
import { Button, cx, Select } from '../../components/ui';
import { useApp } from '../../store/app';
import { Formula } from '../../components/Formula';

export function SearchBar() {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'auto' | QueryKind>('auto');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<PubChemCompound[] | null>(null);
  const [suggest, setSuggest] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(-1);
  const toast = useApp((s) => s.toast);
  const intent = useApp((s) => s.intent);
  const consumeIntent = useApp((s) => s.consumeIntent);
  const box = useRef<HTMLDivElement>(null);

  const run = async (query = q) => {
    if (!query.trim()) return;
    setBusy(true);
    setSuggest([]);
    try {
      const r = await searchPubChem(query, kind === 'auto' ? undefined : kind);
      if (r.length === 1) {
        await loadCid(r[0].cid);
        setResults(null);
        setOpen(false);
      } else {
        setResults(r);
        setOpen(true);
      }
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const i = consumeIntent('search');
    if (i) {
      setQ(i.q);
      run(i.q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent]);

  // autocomplete for names
  useEffect(() => {
    const k = kind === 'auto' ? detectQueryKind(q) : kind;
    if (k !== 'name' || q.trim().length < 3) {
      setSuggest([]);
      return;
    }
    const t = setTimeout(() => {
      autocomplete(q)
        .then((s) => {
          setSuggest(s);
          setSel(-1);
          setOpen(true);
        })
        .catch(() => setSuggest([]));
    }, 350);
    return () => clearTimeout(t);
  }, [q, kind]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const detected = kind === 'auto' && q.trim() ? detectQueryKind(q) : null;

  return (
    <div ref={box} className="relative flex min-w-0 flex-1 items-center gap-1.5">
      <div className="relative min-w-0 flex-1">
        <Search size={13} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-faint" />
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setResults(null); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && suggest.length) { e.preventDefault(); setSel((s) => Math.min(s + 1, suggest.length - 1)); }
            else if (e.key === 'ArrowUp' && suggest.length) { e.preventDefault(); setSel((s) => Math.max(s - 1, -1)); }
            else if (e.key === 'Enter') {
              const v = sel >= 0 && suggest[sel] ? suggest[sel] : q;
              setQ(v);
              run(v);
            } else if (e.key === 'Escape') setOpen(false);
          }}
          placeholder="Search PubChem by name, formula, SMILES, InChIKey or CID"
          className="h-8 w-full rounded-md border border-line bg-bg pr-20 pl-7 text-[12.5px] placeholder:text-faint focus:border-accent/60 focus:outline-none"
          spellCheck={false}
          aria-label="PubChem search"
        />
        {detected && <span className="absolute top-1/2 right-2 -translate-y-1/2 rounded border border-line px-1 font-mono text-[10px] text-faint">{detected}</span>}
        {open && (suggest.length > 0 || (results && results.length > 0)) && (
          <div className="absolute top-9 right-0 left-0 z-30 max-h-80 overflow-auto rounded-md border border-line-strong bg-panel p-1 shadow-xl shadow-black/40">
            {results
              ? results.map((r) => (
                  <button
                    key={r.cid}
                    onClick={async () => { setOpen(false); setBusy(true); try { await loadCid(r.cid); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); } }}
                    className="flex w-full items-center gap-3 rounded px-2 py-1.5 text-left hover:bg-hover"
                  >
                    <span className="w-14 shrink-0 font-mono text-[11px] text-faint">{r.cid}</span>
                    <span className="min-w-0 flex-1 truncate">{r.title}</span>
                    <span className="text-muted"><Formula f={r.formula} /></span>
                    <span className="tabular w-16 text-right font-mono text-[11px] text-faint">{r.mw.toFixed(2)}</span>
                  </button>
                ))
              : suggest.map((s, i) => (
                  <button key={s} onMouseDown={(e) => e.preventDefault()} onClick={() => { setQ(s); run(s); }} className={cx('block w-full truncate rounded px-2 py-1 text-left', i === sel ? 'bg-hover text-fg' : 'text-muted hover:bg-hover')}>
                    {s}
                  </button>
                ))}
          </div>
        )}
      </div>
      <Select value={kind} onChange={(e) => setKind(e.target.value as 'auto' | QueryKind)} aria-label="Query type" className="h-8">
        <option value="auto">Auto</option>
        <option value="name">Name</option>
        <option value="formula">Formula</option>
        <option value="smiles">SMILES</option>
        <option value="inchikey">InChIKey</option>
        <option value="cid">CID</option>
      </Select>
      <Button variant="primary" className="h-8" onClick={() => run()} disabled={busy} icon={busy ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}>
        Search
      </Button>
    </div>
  );
}
