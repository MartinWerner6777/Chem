import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { ArrowDownToLine, ArrowUpRight, ArrowUpToLine, Copy, Download, FolderOpen, Maximize, Minus, Plus, Redo2, RotateCw, Spline, Trash2, Type, Undo2, X } from 'lucide-react';
import { useApp } from '../../store/app';
import { LAB_SCENE, LAB_SNAPSHOT } from '../../lib/workspace';
import { APPARATUS_GROUPS, ApparatusShape, SHAPES } from './apparatus';
import { TEMPLATES, makeApparatus, makeArrow, makeText, makeTube } from './templates';
import { PAPERS, uid, type ApparatusItem, type ApparatusType, type LabItem, type Layer, type Paper, type Scene, type TubeItem } from './types';
import { Button, Checkbox, Dialog, Field, Input, Menu, Page, Section, Segmented, Slider, cx, downloadBlob } from '../../components/ui';

const isLine = (i: LabItem): i is TubeItem => i.kind === 'tube' || i.kind === 'arrow';
const nameOf = (i: LabItem) => (i.kind === 'apparatus' ? SHAPES[i.type].name : i.kind === 'text' ? `“${i.text}”` : i.kind === 'tube' ? 'Tubing' : 'Arrow');

/** Colours of real solutions and solids rather than interface colours */
const LIQUIDS: [string, string][] = [
  ['#dbe7f0', 'Colourless'], ['#93c5fd', 'Pale blue'], ['#2f7fd0', 'Copper(II) blue'], ['#5fae8b', 'Nickel green'], ['#f4dc6a', 'Chromate yellow'], ['#e98a2b', 'Dichromate orange'],
  ['#b4472f', 'Iron(III) red'], ['#f0a3c6', 'Phenolphthalein'], ['#7a3b93', 'Permanganate'], ['#8a5a33', 'Iodine brown'], ['#d6d3d1', 'White solid'], ['#4b4f57', 'Charcoal'],
];

type View = { x: number; y: number; k: number };
type Drag =
  | { mode: 'move'; ids: string[]; start: { x: number; y: number }; orig: Record<string, LabItem>; saved?: boolean }
  | { mode: 'pan'; start: { x: number; y: number }; view: View; saved?: boolean }
  | { mode: 'end'; id: string; end: 1 | 2; saved?: boolean }
  | { mode: 'rotate'; id: string; saved?: boolean }
  | null;
interface History { items: LabItem[]; past: LabItem[][]; future: LabItem[][] }

function loadScene(): History {
  try {
    const raw = localStorage.getItem(LAB_SCENE);
    if (raw) return { items: (JSON.parse(raw) as Scene).items, past: [], future: [] };
  } catch {
    /* unreadable, start with the example */
  }
  return { items: TEMPLATES[0].build(), past: [], future: [] };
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
  const [{ items, past, future }, setHist] = useState<History>(loadScene);
  const [sel, setSel] = useState<string[]>([]);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [paperMode, setPaperMode] = useState<'dark' | 'light'>(theme);
  const [grid, setGrid] = useState(true);
  const [transparent, setTransparent] = useState(false);
  const [adding, setAdding] = useState(false);
  const drag = useRef<Drag>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const sceneRef = useRef<SVGGElement>(null);
  const moved = useRef(false); // true once the person has chosen their own view
  const lastEdit = useRef({ key: '', at: 0 });
  const paper = PAPERS[paperMode];

  useEffect(() => setPaperMode(theme), [theme]);

  const setItems = useCallback((fn: (p: LabItem[]) => LabItem[]) => setHist((h) => ({ ...h, items: fn(h.items) })), []);
  const commit = useCallback((next: LabItem[] | ((p: LabItem[]) => LabItem[])) => setHist((h) => ({ items: typeof next === 'function' ? next(h.items) : next, past: [...h.past.slice(-80), h.items], future: [] })), []);
  const checkpoint = () => setHist((h) => ({ ...h, past: [...h.past.slice(-80), h.items], future: [] }));
  const undo = () => setHist((h) => (h.past.length ? { items: h.past[h.past.length - 1], past: h.past.slice(0, -1), future: [h.items, ...h.future] } : h));
  const redo = () => setHist((h) => (h.future.length ? { items: h.future[0], past: [...h.past, h.items], future: h.future.slice(1) } : h));

  // The drawing is saved with every change. The picture for the report follows a moment later or on leaving.
  const saveSnapshot = useRef(() => {});
  const pending = useRef(false);
  const first = useRef(items);
  useLayoutEffect(() => {
    saveSnapshot.current = () => {
      if (!pending.current || !sceneRef.current) return;
      pending.current = false;
      try {
        if (items.length) localStorage.setItem(LAB_SNAPSHOT, JSON.stringify({ svg: buildSvg().svg, at: Date.now(), count: items.length, dark: paperMode === 'dark' }));
        else localStorage.removeItem(LAB_SNAPSHOT);
      } catch {
        /* storage full */
      }
    };
  });
  useEffect(() => {
    if (items === first.current) return; // the untouched example is not the person's work
    pending.current = true;
    try {
      localStorage.setItem(LAB_SCENE, JSON.stringify({ version: 1, items } satisfies Scene));
    } catch {
      /* storage full */
    }
    const t = setTimeout(() => saveSnapshot.current(), 300);
    return () => clearTimeout(t);
  }, [items, paperMode]);
  useLayoutEffect(() => () => saveSnapshot.current(), []);

  // labels sent from the Structure page
  useEffect(() => {
    const labels = consumeLabels();
    if (labels.length) commit((prev) => [...prev, ...labels.map((l, i) => makeText(80, 60 + i * 22, l, { size: 14 }))]);
  }, [labelQueue, consumeLabels, commit]);

  const toWorld = (clientX: number, clientY: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: (clientX - r.left - view.x) / view.k, y: (clientY - r.top - view.y) / view.k };
  };

  const selected = items.filter((i) => sel.includes(i.id));
  const one = selected.length === 1 ? selected[0] : null;

  /** Moving a slider is one step in the history, not fifty. */
  const update = (id: string, patch: Partial<LabItem>) => {
    const fn = (prev: LabItem[]) => prev.map((i) => (i.id === id ? ({ ...i, ...patch } as LabItem) : i));
    const key = `${id}:${Object.keys(patch).join()}`;
    const now = Date.now();
    if (lastEdit.current.key === key && now - lastEdit.current.at < 800) setItems(fn);
    else commit(fn);
    lastEdit.current = { key, at: now };
  };

  const add = (it: LabItem) => {
    commit((p) => [...p, it]);
    setSel([it.id]);
    setAdding(false);
  };

  const center = () => {
    const r = svgRef.current?.getBoundingClientRect();
    return r ? { x: snap((r.width / 2 - view.x) / view.k), y: snap((r.height / 2 - view.y) / view.k) } : { x: 300, y: 250 };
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
      const rest = p.filter((i) => i.id !== one.id);
      return dir === 1 ? [...rest, one] : [one, ...rest];
    });
  };

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement;
      if (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.closest('dialog,[role=menu],[role=radiogroup]')) return;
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
    drag.current = { mode: 'move', ids, start: toWorld(e.clientX, e.clientY), orig: Object.fromEntries(items.filter((i) => ids.includes(i.id)).map((i) => [i.id, i])) };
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
      moved.current = true;
      setView({ ...d.view, x: d.view.x + e.clientX - d.start.x, y: d.view.y + e.clientY - d.start.y });
      return;
    }
    if (!d.saved) {
      // A click alone is not a change
      if (d.mode === 'move') {
        const p = toWorld(e.clientX, e.clientY);
        if (Math.hypot(p.x - d.start.x, p.y - d.start.y) * view.k < 3) return;
      }
      d.saved = true;
      checkpoint();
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
    drag.current = d;
  };

  // wheel zoom (non-passive listener)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      moved.current = true;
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

  const zoom = (f: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    moved.current = true;
    setView((v) => {
      const k = Math.min(4, Math.max(0.25, v.k * f));
      return { k, x: r.width / 2 - ((r.width / 2 - v.x) * k) / v.k, y: r.height / 2 - ((r.height / 2 - v.y) * k) / v.k };
    });
  };

  const fitRef = useRef(() => {});
  const fit = () => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r || !items.length || r.width < 80 || r.height < 80) return;
    const b = sceneBounds(items);
    const pad = Math.min(80, r.width * 0.12);
    const k = Math.max(0.25, Math.min(2.2, (r.width - pad) / (b.x1 - b.x0), (r.height - pad) / (b.y1 - b.y0)));
    setView({ k, x: r.width / 2 - ((b.x0 + b.x1) / 2) * k, y: r.height / 2 - ((b.y0 + b.y1) / 2) * k });
  };
  useEffect(() => {
    fitRef.current = fit;
  });
  const refit = () => {
    moved.current = false;
    setTimeout(() => fitRef.current(), 30);
  };
  // Keep everything in view while the window changes, until the person moves the canvas
  useEffect(() => {
    const ro = new ResizeObserver(() => !moved.current && !drag.current && fitRef.current());
    ro.observe(svgRef.current!);
    return () => ro.disconnect();
  }, []);

  // ---------- export ----------
  const buildSvg = (transparent = false) => {
    const b = sceneBounds(items, 24);
    const clone = sceneRef.current!.cloneNode(true) as SVGGElement;
    clone.removeAttribute('transform');
    clone.querySelectorAll('.ui-only').forEach((n) => n.remove());
    const w = b.x1 - b.x0;
    const h = b.y1 - b.y0;
    const bg = transparent ? '' : `<rect x="${b.x0}" y="${b.y0}" width="${w}" height="${h}" fill="${paper.bg}"/>`;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x0} ${b.y0} ${w} ${h}" width="${w}" height="${h}" font-family="IBM Plex Sans, Arial, sans-serif">${defsMarkup(paper)}${bg}${clone.innerHTML}</svg>`,
      w,
      h,
    };
  };
  const exportSvg = () => downloadBlob(buildSvg(transparent).svg, 'lab-setup.svg', 'image/svg+xml');
  const exportPng = async () => {
    const { svg, w, h } = buildSvg(transparent);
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
      if (!Array.isArray(data.items)) throw new Error('This is not a CHEMLAB X setup');
      commit(data.items);
      setSel([]);
      refit();
      toast('Setup loaded', 'ok');
    } catch (e) {
      toast(`The file could not be opened. ${(e as Error).message}`, 'err');
    }
  };

  const palette = (
    <Palette
      paper={paper}
      onApparatus={(t) => { const c = center(); add(makeApparatus(t, c.x, c.y)); }}
      onTube={() => { const c = center(); add(makeTube(c.x - 60, c.y, c.x + 60, c.y, { bend: -30 })); }}
      onArrow={() => { const c = center(); add(makeArrow(c.x - 50, c.y + 30, c.x + 30, c.y - 20)); }}
      onText={() => { const c = center(); add(makeText(c.x, c.y, 'Label')); }}
    />
  );

  return (
    <Page
      title="Apparatus"
      meta={<span className="max-sm:hidden">Draw your setup. It is saved as you go and appears in the report.</span>}
      actions={
        <>
          <Menu label="Templates" align="left" items={TEMPLATES.map((t) => ({ label: t.name, onSelect: () => { commit(t.build()); setSel([]); refit(); if (items.length) toast(`${t.name} loaded. Undo brings your drawing back`, 'ok'); } }))} />
          <label title="Open a saved setup file" className="control inline-flex h-9 items-center gap-2 rounded-md border border-control px-3.5 font-medium focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent hover:bg-hover max-sm:hidden">
            <FolderOpen size={16} /> Open
            <input type="file" accept=".json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }} />
          </label>
          <Menu label="Export" icon={<Download size={16} />} items={[
            { label: 'Picture', hint: 'PNG', onSelect: exportPng, disabled: !items.length },
            { label: 'Vector graphic', hint: 'SVG', onSelect: exportSvg, disabled: !items.length },
            { label: 'Setup file to reopen', hint: 'JSON', onSelect: exportJson, disabled: !items.length },
          ]} />
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col lg:grid lg:grid-cols-[212px_minmax(0,1fr)_276px]">
        <aside className="hidden min-h-0 overflow-y-auto border-r border-line p-4 lg:block" aria-label="Add to the drawing">{palette}</aside>

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-line px-2 py-1.5 [scrollbar-width:none]">
            <Button size="sm" variant="primary" className="mr-2 lg:hidden" icon={<Plus size={16} />} onClick={() => setAdding(true)}>Add</Button>
            <Button size="icon" variant="ghost" title="Undo (Ctrl+Z)" onClick={undo} disabled={!past.length} icon={<Undo2 size={17} />} />
            <Button size="icon" variant="ghost" title="Redo (Ctrl+Y)" onClick={redo} disabled={!future.length} icon={<Redo2 size={17} />} />
            {sel.length > 0 && (
              <>
                <span className="mx-1.5 h-5 w-px shrink-0 bg-line" />
                <Button size="icon" variant="ghost" title="Duplicate (Ctrl+D)" onClick={duplicate} icon={<Copy size={17} />} />
                {one && <Button size="icon" variant="ghost" title="Bring to front" onClick={() => reorder(1)} icon={<ArrowUpToLine size={17} />} />}
                {one && <Button size="icon" variant="ghost" title="Send to back" onClick={() => reorder(-1)} icon={<ArrowDownToLine size={17} />} />}
                <Button size="icon" variant="ghost" title="Remove (Delete)" onClick={remove} icon={<Trash2 size={17} />} />
              </>
            )}
            <span className="ml-auto" />
            <Button size="icon" variant="ghost" title="Zoom out" onClick={() => zoom(1 / 1.25)} icon={<Minus size={17} />} />
            <span className="w-11 shrink-0 text-center text-sm text-muted">{Math.round(view.k * 100)} %</span>
            <Button size="icon" variant="ghost" title="Zoom in" onClick={() => zoom(1.25)} icon={<Plus size={17} />} />
            <Button size="icon" variant="ghost" title="Show the whole setup" onClick={refit} icon={<Maximize size={17} />} />
          </div>
          <div className="relative min-h-0 flex-1">
            <svg
              ref={svgRef}
              className="absolute inset-0 h-full w-full touch-none select-none"
              style={{ background: paper.bg }}
              onPointerDown={onBgDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              role="application"
              aria-label={`Drawing with ${items.length} items. Use the list beside it to select one, then the arrow keys to move it.`}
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
            {!items.length && <p className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center text-lg text-muted">Add glassware or start from a template</p>}
          </div>
        </div>

        <aside className={cx('min-h-0 shrink-0 overflow-y-auto border-line p-4 max-lg:max-h-[45%] max-lg:border-t lg:border-l', !one && 'max-lg:hidden')} aria-label="Selected item">
          {one ? (
            <Inspector key={one.id} item={one} set={(p) => update(one.id, p)} onClose={() => setSel([])} />
          ) : (
            <div className="space-y-7">
              {sel.length > 1 ? (
                <Section title={`${sel.length} items selected`}><p className="text-muted">Drag one of them to move all together.</p></Section>
              ) : (
                <Section title="On the canvas">
                  {items.length ? (
                    <ul className="-mx-2">
                      {items.map((i) => (
                        <li key={i.id}><button type="button" onClick={() => setSel([i.id])} className="block min-h-7 w-full truncate rounded-md px-2 text-left hover:bg-hover">{nameOf(i)}{'label' in i && i.label && <span className="text-muted"> {i.label}</span>}</button></li>
                      ))}
                    </ul>
                  ) : <p className="text-muted">Nothing yet.</p>}
                </Section>
              )}
              <Section title="Canvas">
                <Segmented<'light' | 'dark'> label="Paper" className="mb-2 flex w-full" value={paperMode} onChange={setPaperMode} items={[{ id: 'light', label: 'Light paper' }, { id: 'dark', label: 'Dark paper' }]} />
                <div className="flex flex-col">
                  <Checkbox checked={grid} onChange={setGrid}>Snap to grid</Checkbox>
                  <Checkbox checked={transparent} onChange={setTransparent}>Export without background</Checkbox>
                </div>
              </Section>
              <p className="text-sm text-muted">Scroll to zoom and drag empty space to pan. Shift and click selects several items. Arrow keys nudge, with Shift in larger steps.</p>
            </div>
          )}
        </aside>
      </div>
      {adding && <Dialog title="Add to the drawing" onClose={() => setAdding(false)} className="max-h-[80dvh]">{palette}</Dialog>}
    </Page>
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
  const hs = 6 / k;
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
            <path d={d} stroke={paper.select} strokeWidth={1 / k} fill="none" strokeDasharray={`${4 / k} ${3 / k}`} />
            <circle cx={it.x1} cy={it.y1} r={hs} fill={paper.select} style={{ cursor: 'crosshair' }} onPointerDown={(e) => onEnd(e, 1)} />
            <circle cx={it.x2} cy={it.y2} r={hs} fill={paper.select} style={{ cursor: 'crosshair' }} onPointerDown={(e) => onEnd(e, 2)} />
          </g>
        )}
      </g>
    );
  }
  if (it.kind === 'text') {
    return (
      <g transform={`translate(${it.x} ${it.y}) rotate(${it.rotation})`} onPointerDown={onDown} style={{ cursor: 'move' }}>
        <text fontSize={it.size} fill={it.color || paper.text} fontFamily="IBM Plex Sans, Arial, sans-serif">{it.text}</text>
        {selected && <rect className="ui-only" x={-3} y={-it.size} width={it.text.length * it.size * 0.58 + 6} height={it.size * 1.35} fill="none" stroke={paper.select} strokeWidth={1 / k} strokeDasharray={`${4 / k} ${3 / k}`} />}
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
          <rect x={-4} y={-4} width={s.w + 8} height={s.h + 8} fill="none" stroke={paper.select} strokeWidth={1 / (k * it.scale)} strokeDasharray={`${4 / k} ${3 / k}`} />
          <line x1={s.w / 2} x2={s.w / 2} y1={-4} y2={-22 / (k * it.scale)} stroke={paper.select} strokeWidth={1 / (k * it.scale)} />
          <circle cx={s.w / 2} cy={-22 / (k * it.scale)} r={hs / it.scale} fill={paper.select} style={{ cursor: 'grab' }} onPointerDown={onRotate} />
        </g>
      )}
    </g>
  );
}

function Palette({ paper, onApparatus, onTube, onArrow, onText }: { paper: Paper; onApparatus: (t: ApparatusType) => void; onTube: () => void; onArrow: () => void; onText: () => void }) {
  return (
    <div className="space-y-5">
      <PaletteGroup title="Labels and tubing">
        <Tile label="Text" onClick={onText}><Type size={22} /></Tile>
        <Tile label="Arrow" onClick={onArrow}><ArrowUpRight size={24} /></Tile>
        <Tile label="Tubing" onClick={onTube}><Spline size={22} /></Tile>
      </PaletteGroup>
      {APPARATUS_GROUPS.map((g) => (
        <PaletteGroup key={g} title={g}>
          {(Object.keys(SHAPES) as ApparatusType[]).filter((t) => SHAPES[t].group === g).map((t) => <Tile key={t} label={SHAPES[t].name} onClick={() => onApparatus(t)}><Preview type={t} paper={paper} /></Tile>)}
        </PaletteGroup>
      ))}
    </div>
  );
}
const PaletteGroup = ({ title, children }: { title: string; children: ReactNode }) => (
  <div><h2 className="mb-1.5 font-semibold">{title}</h2><div className="grid grid-cols-3 gap-x-1 gap-y-2 lg:grid-cols-2">{children}</div></div>
);
const Tile = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} aria-label={`Add ${label}`} className="flex min-w-0 flex-col items-center gap-1 rounded-md px-1 pt-2 pb-1.5 hover:bg-hover">
    <span className="grid h-12 place-items-center">{children}</span>
    <span className="text-center text-xs leading-tight text-balance">{label}</span>
  </button>
);

function Preview({ type, paper }: { type: ApparatusType; paper: Paper }) {
  const s = SHAPES[type];
  const preview: ApparatusItem = useMemo(() => ({ kind: 'apparatus', id: 'pv-' + type, type, x: 0, y: 0, rotation: 0, scale: 1, flip: false, fill: s.defaultFill, color: s.defaultColor, layers: null, label: '' }), [type, s]);
  return (
    <svg viewBox={`-4 -4 ${s.w + 8} ${s.h + 8}`} className="h-12 w-14" aria-hidden>
      <ApparatusShape it={preview} paper={paper} />
    </svg>
  );
}

function Inspector({ item, set, onClose }: { item: LabItem; set: (p: Partial<LabItem>) => void; onClose: () => void }) {
  return (
    <Section title={nameOf(item)} actions={<Button size="icon" variant="ghost" title="Deselect (Esc)" onClick={onClose} icon={<X size={17} />} />}>
      <div className="space-y-4">
        {item.kind === 'apparatus' && <ApparatusInspector it={item} set={set} />}
        {item.kind === 'text' && (
          <>
            <Field label="Text"><Input value={item.text} onChange={(e) => set({ text: e.target.value })} /></Field>
            <Slider label="Size" min={8} max={40} value={item.size} onChange={(size) => set({ size })} unit="px" />
            <Slider label="Rotation" min={-180} max={180} value={item.rotation} onChange={(rotation) => set({ rotation })} unit="°" />
            <ColorField label="Colour" value={item.color} onChange={(color) => set({ color })} auto />
          </>
        )}
        {isLine(item) && (
          <>
            <p className="text-muted">Drag the round handles at both ends to connect it.</p>
            <Slider label="Curve" min={-120} max={120} value={item.bend} onChange={(bend) => set({ bend })} />
            <ColorField label="Colour" value={item.color} onChange={(color) => set({ color })} auto={item.kind === 'arrow'} />
          </>
        )}
      </div>
    </Section>
  );
}

function ApparatusInspector({ it, set }: { it: ApparatusItem; set: (p: Partial<ApparatusItem>) => void }) {
  const s = SHAPES[it.type];
  const layers = it.layers ?? [];
  return (
    <>
      <Field label="Contents" hint="named in the drawing list"><Input value={it.label} onChange={(e) => set({ label: e.target.value })} placeholder="0.1 M HCl" /></Field>
      {(s.interior || it.type === 'hotplate') && !it.layers && (
        <>
          <Slider label={s.fillLabel ?? 'Fill level'} min={0} max={100} value={it.fill} onChange={(fill) => set({ fill })} unit="%" />
          {it.type !== 'hotplate' && <ColorField label="Colour of the contents" value={it.color} onChange={(color) => set({ color })} />}
        </>
      )}
      {s.interior && (
        <div className="space-y-2">
          {layers.length > 0 && <div className="font-medium">Layers, top first</div>}
          {layers.map((l, idx) => ({ l, idx })).reverse().map(({ l, idx }) => (
            <div key={idx} className="flex items-end gap-2">
              <input type="color" aria-label={`Colour of layer ${idx + 1}`} value={l.color} onChange={(e) => set({ layers: layers.map((x, j) => (j === idx ? { ...x, color: e.target.value } : x)) })} className="h-9 w-10 shrink-0 rounded-md border border-control bg-panel p-0.5" />
              <div className="min-w-0 flex-1"><Slider label={`Layer ${idx + 1}`} min={0} max={100} value={l.amount} unit="%" onChange={(amount) => set({ layers: normalize(layers.map((x, j) => (j === idx ? { ...x, amount } : x)), idx) })} /></div>
              <Button size="icon" variant="ghost" title={`Remove layer ${idx + 1}`} onClick={() => { const n = layers.filter((_, j) => j !== idx); set({ layers: n.length ? n : null }); }} icon={<X size={16} />} />
            </div>
          ))}
          <Button size="sm" icon={<Plus size={15} />} onClick={() => set({ layers: normalize([...(layers.length ? layers : [{ color: it.color, amount: it.fill }]), { color: '#f4dc6a', amount: 20 }], layers.length || 1) })}>Add a layer</Button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1"><Slider label="Rotation" min={0} max={359} value={Math.round(it.rotation)} onChange={(rotation) => set({ rotation })} unit="°" /></div>
        <Button size="icon" variant="ghost" title="Rotate by 90°" onClick={() => set({ rotation: (it.rotation + 90) % 360 })} icon={<RotateCw size={16} />} />
      </div>
      <Slider label="Size" min={30} max={300} step={5} value={Math.round(it.scale * 100)} onChange={(v) => set({ scale: v / 100 })} unit="%" />
      <Checkbox checked={it.flip} onChange={(flip) => set({ flip })}>Mirror</Checkbox>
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

function ColorField({ label, value, onChange, auto }: { label: string; value: string; onChange: (c: string) => void; auto?: boolean }) {
  return (
    <div role="group" aria-label={label}>
      <div className="mb-1.5 text-sm font-medium">{label}</div>
      <div className="grid grid-cols-6 gap-1.5">
        {LIQUIDS.map(([c, name]) => (
          <button key={c} type="button" onClick={() => onChange(c)} title={name} aria-label={name} aria-pressed={value.toLowerCase() === c} className={cx('h-7 rounded-sm border', value.toLowerCase() === c ? 'border-fg outline-2 outline-accent' : 'border-control')} style={{ background: c }} />
        ))}
      </div>
      <div className="mt-2 flex items-center gap-3">
        <label className="flex items-center gap-2 text-sm"><input type="color" value={value || '#16202c'} onChange={(e) => onChange(e.target.value)} className="h-7 w-9 rounded-sm border border-control bg-panel p-0.5" />Other colour</label>
        {auto && value && <Button size="sm" variant="ghost" onClick={() => onChange('')}>Same as text</Button>}
      </div>
    </div>
  );
}
