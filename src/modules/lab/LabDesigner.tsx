import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { ArrowUpRight, Copy, Download, FolderOpen, Grid3x3, LayoutTemplate, Maximize, Minus, Plus, Redo2, RotateCw, Save, Spline, Trash2, Type, Undo2, ChevronUp, ChevronDown } from 'lucide-react';
import { useApp } from '../../store/app';
import { APPARATUS_GROUPS, ApparatusShape, SHAPES } from './apparatus';
import { TEMPLATES, makeApparatus, makeArrow, makeText, makeTube } from './templates';
import { PAPERS, SNAPSHOT_KEY, uid, type ApparatusItem, type ApparatusType, type LabItem, type Layer, type Paper, type Scene, type TextItem, type TubeItem } from './types';
import { Button, Field, Input, Select, cx, downloadBlob } from '../../components/ui';

const isLine = (i: LabItem): i is TubeItem => i.kind === 'tube' || i.kind === 'arrow';

const STORAGE_KEY = 'chemlab-lab-scene';
const LIQUID_SWATCHES = ['#38bdf8', '#60a5fa', '#22d3ee', '#34d399', '#86efac', '#facc15', '#fb923c', '#ef4444', '#f472b6', '#a78bfa', '#e5e7eb', '#78350f'];

type View = { x: number; y: number; k: number };
type Drag =
  | { mode: 'move'; ids: string[]; start: { x: number; y: number }; orig: Record<string, LabItem> }
  | { mode: 'pan'; start: { x: number; y: number }; view: View }
  | { mode: 'end'; id: string; end: 1 | 2 }
  | { mode: 'rotate'; id: string }
  | null;

function loadScene(): LabItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return (JSON.parse(raw) as Scene).items;
  } catch {
    /* ignore */
  }
  return TEMPLATES[0].build();
}

function bbox(it: LabItem) {
  if (it.kind === 'apparatus') {
    const s = SHAPES[it.type];
    const r = (it.rotation * Math.PI) / 180;
    const hw = (s.w * it.scale) / 2;
    const hh = (s.h * it.scale) / 2;
    const ex = Math.abs(hw * Math.cos(r)) + Math.abs(hh * Math.sin(r));
    const ey = Math.abs(hw * Math.sin(r)) + Math.abs(hh * Math.cos(r));
    return { x0: it.x - ex, y0: it.y - ey, x1: it.x + ex, y1: it.y + ey };
  }
  if (it.kind === 'text') return { x0: it.x - 2, y0: it.y - it.size, x1: it.x + it.text.length * it.size * 0.6, y1: it.y + 4 };
  const pad = Math.abs(it.bend) + 6;
  return { x0: Math.min(it.x1, it.x2) - pad, y0: Math.min(it.y1, it.y2) - pad, x1: Math.max(it.x1, it.x2) + pad, y1: Math.max(it.y1, it.y2) + pad };
}

export default function LabDesigner() {
  const theme = useApp((s) => s.theme);
  const toast = useApp((s) => s.toast);
  const consumeLabels = useApp((s) => s.consumeLabels);
  const labelQueue = useApp((s) => s.labLabelQueue);
  const [items, setItems] = useState<LabItem[]>(loadScene);
  const [past, setPast] = useState<LabItem[][]>([]);
  const [future, setFuture] = useState<LabItem[][]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [paperMode, setPaperMode] = useState<'dark' | 'light'>(theme);
  const [grid, setGrid] = useState(true);
  const [transparent, setTransparent] = useState(false);
  const drag = useRef<Drag>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const sceneRef = useRef<SVGGElement>(null);
  const paper = PAPERS[paperMode];

  useEffect(() => setPaperMode(theme), [theme]);

  // persist
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, items } satisfies Scene));
        // Self contained SVG snapshot for the lab report
        if (items.length && sceneRef.current) localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ svg: buildSvg().svg, at: Date.now(), count: items.length, dark: paperMode === 'dark' }));
        else localStorage.removeItem(SNAPSHOT_KEY);
      } catch {
        /* quota */
      }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, paperMode]);

  const commit = useCallback((next: LabItem[] | ((p: LabItem[]) => LabItem[])) => {
    setItems((prev) => {
      const n = typeof next === 'function' ? next(prev) : next;
      setPast((p) => [...p.slice(-80), prev]);
      setFuture([]);
      return n;
    });
  }, []);

  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      const prev = p[p.length - 1];
      setItems((cur) => {
        setFuture((f) => [cur, ...f]);
        return prev;
      });
      return p.slice(0, -1);
    });
  }, []);
  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const nxt = f[0];
      setItems((cur) => {
        setPast((p) => [...p, cur]);
        return nxt;
      });
      return f.slice(1);
    });
  }, []);

  // labels sent from Molecular Studio
  useEffect(() => {
    const labels = consumeLabels();
    if (labels.length) {
      commit((prev) => [...prev, ...labels.map((l, i) => makeText(80, 60 + i * 22, l, { size: 14 }))]);
    }
  }, [labelQueue, consumeLabels, commit]);

  const toWorld = (clientX: number, clientY: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: (clientX - r.left - view.x) / view.k, y: (clientY - r.top - view.y) / view.k };
  };

  const selected = items.filter((i) => sel.includes(i.id));
  const one = selected.length === 1 ? selected[0] : null;

  const update = (id: string, patch: Partial<LabItem>, record = true) => {
    const fn = (prev: LabItem[]) => prev.map((i) => (i.id === id ? ({ ...i, ...patch } as LabItem) : i));
    if (record) commit(fn);
    else setItems(fn);
  };

  const add = (it: LabItem) => {
    commit((p) => [...p, it]);
    setSel([it.id]);
  };

  const center = () => {
    const r = svgRef.current?.getBoundingClientRect();
    return r ? { x: (r.width / 2 - view.x) / view.k, y: (r.height / 2 - view.y) / view.k } : { x: 300, y: 250 };
  };

  const remove = () => {
    if (!sel.length) return;
    commit((p) => p.filter((i) => !sel.includes(i.id)));
    setSel([]);
  };
  const duplicate = () => {
    if (!selected.length) return;
    const copies = selected.map((i) => {
      const c = JSON.parse(JSON.stringify(i)) as LabItem;
      c.id = uid();
      if (isLine(c)) {
        c.x1 += 20; c.x2 += 20; c.y1 += 20; c.y2 += 20;
      } else {
        c.x += 20; c.y += 20;
      }
      return c;
    });
    commit((p) => [...p, ...copies]);
    setSel(copies.map((c) => c.id));
  };
  const reorder = (dir: 1 | -1) => {
    if (!one) return;
    commit((p) => {
      const idx = p.findIndex((i) => i.id === one.id);
      const j = dir === 1 ? p.length - 1 : 0;
      const arr = p.filter((i) => i.id !== one.id);
      arr.splice(dir === 1 ? j : 0, 0, p[idx]);
      return arr;
    });
  };

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement;
      if (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT') return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
      else if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
      else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); }
      else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); setSel(items.map((i) => i.id)); }
      else if (e.key === 'Escape') setSel([]);
      else if (e.key.startsWith('Arrow') && sel.length) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0;
        const dy = e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0;
        commit((p) => p.map((i) => (sel.includes(i.id) ? shift(i, dx, dy) : i)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const snap = (v: number) => (grid ? Math.round(v / 5) * 5 : v);

  const onItemDown = (e: RPointerEvent, it: LabItem) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const ids = e.shiftKey ? (sel.includes(it.id) ? sel.filter((s) => s !== it.id) : [...sel, it.id]) : sel.includes(it.id) ? sel : [it.id];
    setSel(ids);
    const w = toWorld(e.clientX, e.clientY);
    setPast((p) => [...p.slice(-80), items]);
    setFuture([]);
    drag.current = { mode: 'move', ids, start: w, orig: Object.fromEntries(items.filter((i) => ids.includes(i.id)).map((i) => [i.id, i])) };
  };

  const onBgDown = (e: RPointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    setSel([]);
    drag.current = { mode: 'pan', start: { x: e.clientX, y: e.clientY }, view };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };

  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.mode === 'pan') {
      setView({ ...d.view, x: d.view.x + e.clientX - d.start.x, y: d.view.y + e.clientY - d.start.y });
      return;
    }
    const w = toWorld(e.clientX, e.clientY);
    if (d.mode === 'move') {
      const dx = w.x - d.start.x;
      const dy = w.y - d.start.y;
      setItems((prev) => prev.map((i) => {
        const o = d.orig[i.id];
        if (!o) return i;
        if (isLine(o)) return { ...o, x1: snap(o.x1 + dx), y1: snap(o.y1 + dy), x2: snap(o.x2 + dx), y2: snap(o.y2 + dy) };
        return { ...o, x: snap(o.x + dx), y: snap(o.y + dy) };
      }));
    } else if (d.mode === 'end') {
      setItems((prev) => prev.map((i) => (i.id === d.id && isLine(i) ? { ...i, ...(d.end === 1 ? { x1: snap(w.x), y1: snap(w.y) } : { x2: snap(w.x), y2: snap(w.y) }) } : i)));
    } else if (d.mode === 'rotate') {
      setItems((prev) => prev.map((i) => {
        if (i.id !== d.id || isLine(i)) return i;
        let a = (Math.atan2(w.y - i.y, w.x - i.x) * 180) / Math.PI + 90;
        if (!e.shiftKey) a = Math.round(a / 15) * 15;
        return { ...i, rotation: ((a % 360) + 360) % 360 };
      }));
    }
  };
  const onUp = () => {
    drag.current = null;
  };

  const startHandle = (e: RPointerEvent, d: Drag) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setPast((p) => [...p.slice(-80), items]);
    setFuture([]);
    drag.current = d;
  };

  // wheel zoom (non-passive listener)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      setView((v) => {
        const k = Math.min(4, Math.max(0.25, v.k * Math.exp(-e.deltaY * 0.0015)));
        return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const fit = () => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r || !items.length) return;
    const b = sceneBounds(items);
    const k = Math.min(2.5, Math.min((r.width - 80) / (b.x1 - b.x0), (r.height - 80) / (b.y1 - b.y0)));
    setView({ k, x: r.width / 2 - ((b.x0 + b.x1) / 2) * k, y: r.height / 2 - ((b.y0 + b.y1) / 2) * k });
  };
  useEffect(() => {
    const t = setTimeout(fit, 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- export ----------
  const buildSvg = () => {
    const b = sceneBounds(items, 24);
    const clone = sceneRef.current!.cloneNode(true) as SVGGElement;
    clone.removeAttribute('transform');
    clone.querySelectorAll('.ui-only').forEach((n) => n.remove());
    const w = b.x1 - b.x0;
    const h = b.y1 - b.y0;
    const bg = transparent ? '' : `<rect x="${b.x0}" y="${b.y0}" width="${w}" height="${h}" fill="${paper.bg}"/>`;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x0} ${b.y0} ${w} ${h}" width="${w}" height="${h}" font-family="Inter, Arial, sans-serif">${defsMarkup(paper)}${bg}${clone.innerHTML}</svg>`,
      w,
      h,
    };
  };
  const exportSvg = () => downloadBlob(buildSvg().svg, 'lab-setup.svg', 'image/svg+xml');
  const exportPng = async () => {
    const { svg, w, h } = buildSvg();
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const scale = 4;
    const c = document.createElement('canvas');
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((blob) => blob && downloadBlob(blob, 'lab-setup.png', 'image/png'), 'image/png');
  };
  const exportJson = () => downloadBlob(JSON.stringify({ version: 1, items } satisfies Scene, null, 2), 'lab-setup.json', 'application/json');
  const importJson = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as Scene;
      if (!Array.isArray(data.items)) throw new Error('Not a ChemLab scene');
      commit(data.items);
      setSel([]);
      setTimeout(fit, 30);
      toast('Setup loaded', 'ok');
    } catch (e) {
      toast(`Import failed. ${(e as Error).message}`, 'err');
    }
  };

  return (
    <div className="grid h-full min-h-0 grid-cols-[200px_minmax(0,1fr)_260px] gap-0">
      {/* Palette */}
      <aside className="flex min-h-0 flex-col overflow-y-auto border-r border-line bg-panel">
        <div className="border-b border-line p-2">
          <div className="mb-1 flex items-center gap-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase"><LayoutTemplate size={11} /> Templates</div>
          {TEMPLATES.map((t) => (
            <button key={t.id} onClick={() => { commit(t.build()); setSel([]); setTimeout(fit, 30); }} className="block w-full rounded px-2 py-1 text-left text-[12px] text-muted hover:bg-hover hover:text-fg">
              {t.name}
            </button>
          ))}
        </div>
        {APPARATUS_GROUPS.map((g) => (
          <div key={g} className="border-b border-line p-2">
            <div className="mb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase">{g}</div>
            <div className="grid grid-cols-3 gap-1">
              {(Object.keys(SHAPES) as ApparatusType[]).filter((t) => SHAPES[t].group === g).map((t) => (
                <PaletteTile key={t} type={t} paper={paper} onAdd={() => { const c = center(); add(makeApparatus(t, snap(c.x), snap(c.y))); }} />
              ))}
            </div>
          </div>
        ))}
        <div className="p-2">
          <div className="mb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase">Annotate</div>
          <div className="grid grid-cols-3 gap-1">
            <ToolTile label="Tubing" icon={<Spline size={16} />} onClick={() => { const c = center(); add(makeTube(c.x - 60, c.y, c.x + 60, c.y, { bend: -30 })); }} />
            <ToolTile label="Arrow" icon={<ArrowUpRight size={16} />} onClick={() => { const c = center(); add(makeArrow(c.x - 50, c.y + 30, c.x + 30, c.y - 20)); }} />
            <ToolTile label="Text" icon={<Type size={16} />} onClick={() => { const c = center(); add(makeText(c.x, c.y, 'Label')); }} />
          </div>
        </div>
      </aside>

      {/* Canvas */}
      <div className="relative flex min-h-0 min-w-0 flex-col">
        <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line bg-panel px-2">
          <Button size="icon" variant="ghost" title="Undo (Ctrl+Z)" onClick={undo} disabled={!past.length} icon={<Undo2 size={14} />} />
          <Button size="icon" variant="ghost" title="Redo (Ctrl+Y)" onClick={redo} disabled={!future.length} icon={<Redo2 size={14} />} />
          <div className="mx-1 h-4 w-px bg-line" />
          <Button size="icon" variant="ghost" title="Duplicate (Ctrl+D)" onClick={duplicate} disabled={!sel.length} icon={<Copy size={14} />} />
          <Button size="icon" variant="ghost" title="Delete" onClick={remove} disabled={!sel.length} icon={<Trash2 size={14} />} />
          <Button size="icon" variant="ghost" title="Bring to front" onClick={() => reorder(1)} disabled={!one} icon={<ChevronUp size={14} />} />
          <Button size="icon" variant="ghost" title="Send to back" onClick={() => reorder(-1)} disabled={!one} icon={<ChevronDown size={14} />} />
          <div className="mx-1 h-4 w-px bg-line" />
          <Button size="icon" variant={grid ? 'primary' : 'ghost'} title="Snap to 5 px grid" onClick={() => setGrid(!grid)} icon={<Grid3x3 size={14} />} />
          <Button size="icon" variant="ghost" title="Zoom out" onClick={() => setView((v) => ({ ...v, k: Math.max(0.25, v.k / 1.2) }))} icon={<Minus size={14} />} />
          <span className="tabular w-10 text-center font-mono text-[11px] text-muted">{Math.round(view.k * 100)}%</span>
          <Button size="icon" variant="ghost" title="Zoom in" onClick={() => setView((v) => ({ ...v, k: Math.min(4, v.k * 1.2) }))} icon={<Plus size={14} />} />
          <Button size="icon" variant="ghost" title="Fit to content" onClick={fit} icon={<Maximize size={14} />} />
          <div className="ml-auto flex items-center gap-1">
            <Select value={paperMode} onChange={(e) => setPaperMode(e.target.value as 'dark' | 'light')} aria-label="Paper">
              <option value="light">Light paper</option>
              <option value="dark">Dark paper</option>
            </Select>
            <label className="flex items-center gap-1 px-1 text-[11.5px] text-muted"><input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} />Transparent</label>
            <Button size="sm" icon={<Download size={12} />} onClick={exportPng}>PNG</Button>
            <Button size="sm" icon={<Download size={12} />} onClick={exportSvg}>SVG</Button>
            <Button size="sm" icon={<Save size={12} />} onClick={exportJson} title="Save setup as JSON">JSON</Button>
            <label title="Open JSON setup" className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-line bg-panel-2 px-2 text-[11.5px] font-medium hover:bg-hover">
              <FolderOpen size={12} />
              <input type="file" accept=".json" className="hidden" onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
            </label>
          </div>
        </div>
        <svg
          ref={svgRef}
          className="min-h-0 flex-1 touch-none select-none"
          style={{ background: paper.bg, cursor: drag.current?.mode === 'pan' ? 'grabbing' : 'default' }}
          onPointerDown={onBgDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerLeave={onUp}
          role="application"
          aria-label="Lab setup canvas"
        >
          <defs dangerouslySetInnerHTML={{ __html: defsInner(paper) }} />
          {grid && (
            <>
              <defs>
                <pattern id="lab-grid" width={20 * view.k} height={20 * view.k} patternUnits="userSpaceOnUse" x={view.x} y={view.y}>
                  <circle cx={1} cy={1} r={0.9} fill={paper.grid} />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#lab-grid)" pointerEvents="none" />
            </>
          )}
          <g ref={sceneRef} transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {items.map((it) => (
              <ItemView key={it.id} it={it} paper={paper} selected={sel.includes(it.id)} onDown={(e) => onItemDown(e, it)} onEnd={(e, end) => startHandle(e, { mode: 'end', id: it.id, end })} onRotate={(e) => startHandle(e, { mode: 'rotate', id: it.id })} k={view.k} />
            ))}
          </g>
        </svg>
        <div className="pointer-events-none absolute bottom-2 left-2 rounded border border-line bg-panel/90 px-2 py-0.5 text-[11px] text-faint">
          Drag to move · wheel to zoom · drag empty space to pan · Shift click to multi-select · Del to remove
        </div>
      </div>

      {/* Inspector */}
      <aside className="min-h-0 overflow-y-auto border-l border-line bg-panel">
        <Inspector item={one} count={selected.length} update={update} paper={paper} total={items.length} />
      </aside>
    </div>
  );
}

function shift(i: LabItem, dx: number, dy: number): LabItem {
  if (isLine(i)) return { ...i, x1: i.x1 + dx, x2: i.x2 + dx, y1: i.y1 + dy, y2: i.y2 + dy };
  return { ...i, x: i.x + dx, y: i.y + dy };
}

function sceneBounds(items: LabItem[], pad = 0) {
  const bs = items.map(bbox);
  if (!bs.length) return { x0: 0, y0: 0, x1: 400, y1: 300 };
  return { x0: Math.min(...bs.map((b) => b.x0)) - pad, y0: Math.min(...bs.map((b) => b.y0)) - pad, x1: Math.max(...bs.map((b) => b.x1)) + pad, y1: Math.max(...bs.map((b) => b.y1)) + pad };
}

const defsInner = (p: Paper) => `<marker id="lab-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${p.text}"/></marker>`;
const defsMarkup = (p: Paper) => `<defs>${defsInner(p)}</defs>`;

function tubePath(t: TubeItem) {
  const mx = (t.x1 + t.x2) / 2;
  const my = (t.y1 + t.y2) / 2;
  const dx = t.x2 - t.x1;
  const dy = t.y2 - t.y1;
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx + (-dy / len) * t.bend * 2;
  const cy = my + (dx / len) * t.bend * 2;
  return `M${t.x1} ${t.y1} Q${cx} ${cy} ${t.x2} ${t.y2}`;
}

function ItemView({ it, paper, selected, onDown, onEnd, onRotate, k }: { it: LabItem; paper: Paper; selected: boolean; onDown: (e: RPointerEvent) => void; onEnd: (e: RPointerEvent, end: 1 | 2) => void; onRotate: (e: RPointerEvent) => void; k: number }) {
  const hs = 5 / k;
  if (isLine(it)) {
    const d = tubePath(it);
    return (
      <g onPointerDown={onDown} style={{ cursor: 'move' }}>
        <path d={d} stroke="transparent" strokeWidth={14} fill="none" className="ui-only" />
        {it.kind === 'tube' ? (
          <>
            <path d={d} stroke={paper.glass} strokeWidth={6} fill="none" strokeLinecap="round" />
            <path d={d} stroke={it.color} strokeWidth={3.6} fill="none" strokeLinecap="round" />
          </>
        ) : (
          <path d={d} stroke={it.color || paper.text} strokeWidth={1.4} fill="none" markerEnd="url(#lab-arrow)" />
        )}
        {selected && (
          <g className="ui-only">
            <path d={d} stroke="#22d3ee" strokeWidth={1 / k} fill="none" strokeDasharray={`${4 / k} ${3 / k}`} />
            <circle cx={it.x1} cy={it.y1} r={hs} fill="#22d3ee" style={{ cursor: 'crosshair' }} onPointerDown={(e) => onEnd(e, 1)} />
            <circle cx={it.x2} cy={it.y2} r={hs} fill="#22d3ee" style={{ cursor: 'crosshair' }} onPointerDown={(e) => onEnd(e, 2)} />
          </g>
        )}
      </g>
    );
  }
  if (it.kind === 'text') {
    return (
      <g transform={`translate(${it.x} ${it.y}) rotate(${it.rotation})`} onPointerDown={onDown} style={{ cursor: 'move' }}>
        <text fontSize={it.size} fill={it.color || paper.text} fontFamily="Inter, Arial, sans-serif">{it.text}</text>
        {selected && <rect className="ui-only" x={-3} y={-it.size} width={it.text.length * it.size * 0.58 + 6} height={it.size * 1.35} fill="none" stroke="#22d3ee" strokeWidth={1 / k} strokeDasharray={`${4 / k} ${3 / k}`} />}
      </g>
    );
  }
  const s = SHAPES[it.type];
  return (
    <g transform={`translate(${it.x} ${it.y}) rotate(${it.rotation}) scale(${it.scale * (it.flip ? -1 : 1)} ${it.scale}) translate(${-s.w / 2} ${-s.h / 2})`} onPointerDown={onDown} style={{ cursor: 'move' }}>
      <rect className="ui-only" width={s.w} height={s.h} fill="transparent" />
      <ApparatusShape it={it} paper={paper} />
      {selected && (
        <g className="ui-only">
          <rect x={-4} y={-4} width={s.w + 8} height={s.h + 8} fill="none" stroke="#22d3ee" strokeWidth={1 / (k * it.scale)} strokeDasharray={`${4 / k} ${3 / k}`} />
          <line x1={s.w / 2} x2={s.w / 2} y1={-4} y2={-22 / (k * it.scale)} stroke="#22d3ee" strokeWidth={1 / (k * it.scale)} />
          <circle cx={s.w / 2} cy={-22 / (k * it.scale)} r={hs / it.scale} fill="#22d3ee" style={{ cursor: 'grab' }} onPointerDown={onRotate} />
        </g>
      )}
    </g>
  );
}

function PaletteTile({ type, paper, onAdd }: { type: ApparatusType; paper: Paper; onAdd: () => void }) {
  const s = SHAPES[type];
  const preview: ApparatusItem = useMemo(() => ({ kind: 'apparatus', id: 'pv-' + type, type, x: 0, y: 0, rotation: 0, scale: 1, flip: false, fill: s.defaultFill, color: s.defaultColor, layers: null, label: '' }), [type, s]);
  const pad = 4;
  return (
    <button onClick={onAdd} title={`Add ${s.name}`} className="flex aspect-square flex-col items-center justify-center rounded-md border border-line bg-bg p-1 hover:border-accent/50">
      <svg viewBox={`${-pad} ${-pad} ${s.w + pad * 2} ${s.h + pad * 2}`} className="h-9 w-9">
        <ApparatusShape it={preview} paper={paper} />
      </svg>
      <span className="mt-0.5 w-full truncate text-center text-[9.5px] text-muted">{s.name.split(' ')[0]}</span>
    </button>
  );
}

function ToolTile({ label, icon, onClick }: { label: string; icon: React.ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-md border border-line bg-bg text-muted hover:border-accent/50 hover:text-fg">
      {icon}
      <span className="text-[9.5px]">{label}</span>
    </button>
  );
}

function Inspector({ item, count, update, total }: { item: LabItem | null; count: number; update: (id: string, p: Partial<LabItem>, record?: boolean) => void; paper: Paper; total: number }) {
  if (!item)
    return (
      <div className="p-3 text-[12px] text-muted">
        <div className="mb-2 text-[10.5px] font-semibold tracking-wider text-faint uppercase">Inspector</div>
        {count > 1 ? `${count} items selected. Drag to move them together.` : `Select an item to edit fill, colour, phases, rotation and labels. ${total} items on the canvas.`}
        <div className="mt-4 space-y-1 text-[11.5px] text-faint">
          <div>Ctrl+Z, Ctrl+Y undo and redo</div>
          <div>Ctrl+D duplicate</div>
          <div>Arrows nudge, Shift for 10 px</div>
          <div>Shift while rotating disables 15° snap</div>
        </div>
      </div>
    );
  const set = (p: Partial<LabItem>) => update(item.id, p);
  return (
    <div className="space-y-3 p-3">
      <div className="text-[10.5px] font-semibold tracking-wider text-faint uppercase">
        {item.kind === 'apparatus' ? SHAPES[item.type].name : item.kind === 'text' ? 'Text label' : item.kind === 'tube' ? 'Tubing' : 'Arrow'}
      </div>
      {item.kind === 'apparatus' && <ApparatusInspector it={item} set={set} />}
      {item.kind === 'text' && (
        <>
          <Field label="Text"><Input value={item.text} onChange={(e) => set({ text: e.target.value })} /></Field>
          <Field label="Size" hint={`${item.size}px`}><input type="range" min={8} max={40} value={item.size} onChange={(e) => set({ size: +e.target.value })} className="w-full accent-[var(--c-accent)]" /></Field>
          <Field label="Rotation" hint={`${item.rotation}°`}><input type="range" min={-180} max={180} value={item.rotation} onChange={(e) => set({ rotation: +e.target.value })} className="w-full accent-[var(--c-accent)]" /></Field>
          <ColorField value={item.color || '#000000'} onChange={(c) => set({ color: c })} label="Colour" allowAuto onAuto={() => set({ color: '' })} />
          <FormulaHint />
        </>
      )}
      {isLine(item) && (
        <>
          <Field label="Curvature" hint={String(item.bend)}><input type="range" min={-120} max={120} value={item.bend} onChange={(e) => set({ bend: +e.target.value })} className="w-full accent-[var(--c-accent)]" /></Field>
          <ColorField value={item.color || '#000000'} onChange={(c) => set({ color: c })} label={item.kind === 'tube' ? 'Tubing colour' : 'Arrow colour'} allowAuto={item.kind === 'arrow'} onAuto={() => set({ color: '' })} />
          <p className="text-[11.5px] text-faint">Drag the cyan end points to connect apparatus.</p>
        </>
      )}
    </div>
  );
}

function FormulaHint() {
  return <p className="text-[11px] text-faint">Tip. Use Unicode subscripts like H₂SO₄ for formulas in labels.</p>;
}

function ApparatusInspector({ it, set }: { it: ApparatusItem; set: (p: Partial<ApparatusItem>) => void }) {
  const s = SHAPES[it.type];
  const hasLiquid = !!s.interior || it.type === 'hotplate';
  const layers = it.layers ?? [];
  return (
    <>
      {hasLiquid && !it.layers && (
        <>
          <Field label={s.fillLabel ?? 'Liquid level'} hint={`${it.fill}%`}>
            <input type="range" min={0} max={100} value={it.fill} onChange={(e) => set({ fill: +e.target.value })} className="w-full accent-[var(--c-accent)]" />
          </Field>
          {it.type !== 'hotplate' && <ColorField label="Liquid colour" value={it.color} onChange={(c) => set({ color: c })} />}
        </>
      )}
      {s.interior && (
        <div>
          <div className="mb-1 flex items-center justify-between text-[11px] font-medium tracking-wide text-muted uppercase">
            Phases
            <Button size="sm" variant="ghost" onClick={() => set({ layers: [...(layers.length ? layers : [{ color: it.color, amount: it.fill }]), { color: '#fcd34d', amount: 20 }] })}><Plus size={11} /> Layer</Button>
          </div>
          {layers.length === 0 && <p className="text-[11.5px] text-faint">Single phase. Add a layer for immiscible liquids, precipitate or column bands.</p>}
          {[...layers].map((l, idx) => ({ l, idx })).reverse().map(({ l, idx }) => (
            <div key={idx} className="mb-1 flex items-center gap-1.5">
              <input type="color" value={l.color} onChange={(e) => set({ layers: layers.map((x, j) => (j === idx ? { ...x, color: e.target.value } : x)) })} className="h-6 w-7 shrink-0 cursor-pointer rounded border border-line bg-transparent" />
              <input type="range" min={0} max={100} value={l.amount} onChange={(e) => set({ layers: normalize(layers.map((x, j) => (j === idx ? { ...x, amount: +e.target.value } : x)), idx) })} className="min-w-0 flex-1 accent-[var(--c-accent)]" />
              <span className="tabular w-8 text-right font-mono text-[10.5px] text-muted">{l.amount}%</span>
              <button className="text-faint hover:text-err" onClick={() => { const n = layers.filter((_, j) => j !== idx); set({ layers: n.length ? n : null }); }} aria-label="Remove layer"><Trash2 size={11} /></button>
            </div>
          ))}
          {layers.length > 0 && <p className="text-[10.5px] text-faint">Top row is the upper phase. Total {layers.reduce((a, l) => a + l.amount, 0)}% of the volume.</p>}
        </div>
      )}
      <Field label="Rotation" hint={`${Math.round(it.rotation)}°`}>
        <div className="flex items-center gap-1">
          <input type="range" min={0} max={359} value={Math.round(it.rotation)} onChange={(e) => set({ rotation: +e.target.value })} className="min-w-0 flex-1 accent-[var(--c-accent)]" />
          <Button size="icon" variant="ghost" title="Rotate 90°" onClick={() => set({ rotation: (it.rotation + 90) % 360 })} icon={<RotateCw size={12} />} />
        </div>
      </Field>
      <Field label="Scale" hint={`${it.scale.toFixed(2)}×`}>
        <input type="range" min={0.3} max={3} step={0.05} value={it.scale} onChange={(e) => set({ scale: +e.target.value })} className="w-full accent-[var(--c-accent)]" />
      </Field>
      <label className="flex items-center gap-2 text-[12px] text-muted"><input type="checkbox" checked={it.flip} onChange={(e) => set({ flip: e.target.checked })} /> Mirror horizontally</label>
      <Field label="Content label" hint="shown in report and tooltips">
        <Input value={it.label} onChange={(e) => set({ label: e.target.value })} placeholder="e.g. 0.1 M HCl" />
      </Field>
      <div className="font-mono text-[10.5px] text-faint">x {Math.round(it.x)} · y {Math.round(it.y)}</div>
    </>
  );
}

/** Keeps the summed layer volume at or below 100 % by shrinking the other layers. */
function normalize(layers: Layer[], changed: number): Layer[] {
  const total = layers.reduce((a, l) => a + l.amount, 0);
  if (total <= 100) return layers;
  const over = total - 100;
  const others = layers.reduce((a, l, i) => (i === changed ? a : a + l.amount), 0) || 1;
  return layers.map((l, i) => (i === changed ? l : { ...l, amount: Math.max(0, Math.round(l.amount - (over * l.amount) / others)) }));
}

function ColorField({ label, value, onChange, allowAuto, onAuto }: { label: string; value: string; onChange: (c: string) => void; allowAuto?: boolean; onAuto?: () => void }) {
  return (
    <Field label={label}>
      <div className="flex flex-wrap items-center gap-1">
        {LIQUID_SWATCHES.map((c) => (
          <button key={c} onClick={() => onChange(c)} title={c} className={cx('h-5 w-5 rounded border', value.toLowerCase() === c ? 'border-fg' : 'border-line')} style={{ background: c }} />
        ))}
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-5 w-7 cursor-pointer rounded border border-line bg-transparent" />
        {allowAuto && <button onClick={onAuto} className="ml-1 text-[11px] text-muted underline">auto</button>}
      </div>
    </Field>
  );
}

export type { TextItem };
