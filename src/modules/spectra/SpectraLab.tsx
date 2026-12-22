import { useEffect, useMemo, useRef, useState } from 'react';
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, FileUp } from 'lucide-react';
import { SAMPLE_DATASETS, type Dataset, type SpectrumKind } from '../../data/spectra';
import { alsBaseline, derivative, findPeaks, linearFit, movingAverage, parseCsv, polyBaseline, polyFit, savitzkyGolay, stats, type ParsedTable, type Peak } from '../../lib/spectra/processing';
import { FUNCTIONAL_GROUPS, irAssignments, nmrAssignments } from '../../lib/chem/functionalGroups';
import { countMatches } from '../../lib/chem/rdkit';
import { useWorkspace } from '../../lib/workspace';
import { useRDKit } from '../molecule/useRDKit';
import { useApp } from '../../store/app';
import { fmt } from '../../lib/chem/calculators';
import { AXIS, Button, ChartTip, Checkbox, ErrorNote, Fact, Field, Menu, Note, NumberInput, Page, Result, Section, Select, Tabs, axisLabel, downloadBlob } from '../../components/ui';

type Smooth = 'none' | 'sg' | 'ma';
type Base = 'none' | 'als' | 'poly';
type Transform = 'none' | 'ln' | 'inv' | 'deriv';
type Num = number | '';
type View = 'peaks' | 'fit' | 'stats';

interface Settings {
  smooth: Smooth; sgWin: Num; sgOrd: Num;
  base: Base; lambda: Num; asym: Num; polyDeg: Num;
  transform: Transform; prom: Num; minDist: Num; maxPeaks: Num;
  tab: View; fitDeg: number;
}
const DEFAULTS: Settings = { smooth: 'none', sgWin: 9, sgOrd: 3, base: 'none', lambda: 6, asym: 0.001, polyDeg: 3, transform: 'none', prom: 5, minDist: 0, maxPeaks: 15, tab: 'peaks', fitDeg: 1 };

/** Sensible processing for each kind of measurement */
const PRESETS: Record<SpectrumKind, Partial<Settings>> = {
  IR: { smooth: 'sg', base: 'als' },
  NMR: { prom: 3 },
  'UV-Vis': { smooth: 'sg', base: 'als' },
  Chromatogram: { smooth: 'sg', base: 'als', prom: 3 },
  Titration: { smooth: 'sg', tab: 'stats' },
  Kinetics: { transform: 'ln', tab: 'fit' },
  Calibration: { tab: 'fit' },
  Generic: {},
};
const KINDS = Object.keys(PRESETS) as SpectrumKind[];

interface Imported { t: ParsedTable; name: string; cols: [number, number]; kind: SpectrumKind }
/** Larger files stay in memory only. Browsers cap the storage of a site at about 5 MB. */
const KEEP_LIMIT = 400_000;
let inMemory: Imported | null = null;

const SAMPLES = SAMPLE_DATASETS.map((f) => f());

/** Min/max bucket decimation keeps peaks visible while limiting points for rendering. */
function decimate<T extends { x: number; y: number }>(pts: T[], max = 1600): T[] {
  if (pts.length <= max) return pts;
  const bucket = Math.ceil(pts.length / (max / 2));
  const out: T[] = [];
  for (let i = 0; i < pts.length; i += bucket) {
    const seg = pts.slice(i, i + bucket);
    let lo = seg[0];
    let hi = seg[0];
    for (const p of seg) {
      if (p.y < lo.y) lo = p;
      if (p.y > hi.y) hi = p;
    }
    if (lo.x < hi.x) out.push(lo, hi);
    else out.push(hi, lo);
  }
  return out;
}

export default function SpectraLab() {
  const [sampleId, setSampleId] = useWorkspace('spectra.sample', SAMPLES[0].id);
  const [stored, setStored] = useWorkspace<Imported | null>('spectra.import', null);
  const [big, setBig] = useState(inMemory);
  const [cfg, setCfg] = useWorkspace<Settings>('spectra.settings', { ...DEFAULTS, ...PRESETS[SAMPLES[0].kind] });
  const { smooth, sgWin, sgOrd, base, lambda, asym, polyDeg, transform, prom, minDist, maxPeaks, tab, fitDeg } = cfg;
  const set = <K extends keyof Settings>(k: K) => (v: Settings[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const [showRaw, setShowRaw] = useState(true);
  const [overlay, setOverlay] = useState(true);
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  const [sel, setSel] = useState<[number, number] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dragStart = useRef<number | null>(null);
  const molecule = useApp((s) => s.molecule);
  const setSpectrum = useApp((s) => s.setSpectrum);
  const toast = useApp((s) => s.toast);
  const { R } = useRDKit();
  const imported = big ?? stored;

  const setImported = (next: Imported | null) => {
    const keep = !next || JSON.stringify(next).length <= KEEP_LIMIT;
    inMemory = keep ? null : next;
    setBig(inMemory);
    setStored(keep ? next : null);
  };
  const applyKind = (kind: SpectrumKind) => {
    setCfg({ ...DEFAULTS, ...PRESETS[kind] });
    setZoom(null);
    setError(null);
  };
  const loadSample = (d: Dataset) => {
    setImported(null);
    setSampleId(d.id);
    applyKind(d.kind);
  };

  const active: Dataset = useMemo(() => {
    if (!imported) return SAMPLES.find((s) => s.id === sampleId) ?? SAMPLES[0];
    const { t, cols: [cx, cy], kind, name } = imported;
    const rows = t.rows.filter((r) => Number.isFinite(r[cx]) && Number.isFinite(r[cy])).sort((a, b) => a[cx] - b[cx]);
    return { id: 'import', name, kind, reverseX: kind === 'IR' || kind === 'NMR', x: rows.map((r) => r[cx]), y: rows.map((r) => r[cy]), xLabel: t.headers[cx], yLabel: t.headers[cy], note: `${rows.length} rows read${t.decimalComma ? ' with decimal commas' : ''}${t.skipped ? `, ${t.skipped} skipped` : ''}` };
  }, [imported, sampleId]);

  // Processing pipeline
  const proc = useMemo(() => {
    try {
      const { x } = active;
      let y = [...active.y];
      if (transform === 'ln') {
        if (y.some((v) => v <= 0)) throw new Error('ln requires positive values');
        y = y.map(Math.log);
      } else if (transform === 'inv') y = y.map((v) => 1 / v);
      let smoothed = y;
      if (smooth === 'sg' && y.length > 7) smoothed = savitzkyGolay(y, Number(sgWin) || 9, Number(sgOrd) || 2);
      else if (smooth === 'ma') smoothed = movingAverage(y, Number(sgWin) || 5);
      let baseline: number[] | null = null;
      if (base === 'als') baseline = alsBaseline(smoothed, 10 ** Number(lambda || 6), Number(asym) || 0.001);
      else if (base === 'poly') baseline = polyBaseline(x, smoothed, Number(polyDeg) || 3);
      let out = baseline ? smoothed.map((v, i) => v - baseline![i]) : smoothed;
      if (transform === 'deriv') out = derivative(x, out);
      return { x, y: out, raw: y, baseline, err: null as string | null };
    } catch (e) {
      return { x: active.x, y: active.y, raw: active.y, baseline: null, err: (e as Error).message };
    }
  }, [active, transform, smooth, sgWin, sgOrd, base, lambda, asym, polyDeg]);

  const inZoom = (v: number) => !zoom || (v >= zoom[0] && v <= zoom[1]);

  // Functional groups present in the structure behind this spectrum
  const structure = active.smiles ? { smiles: active.smiles, name: 'ethyl acetate' } : molecule;
  const presentGroups = useMemo(() => {
    if (!R || !structure?.smiles) return new Set<string>();
    return new Set(
      FUNCTIONAL_GROUPS.filter((g) => {
        try {
          return countMatches(R, structure.smiles, g.smarts).length > 0;
        } catch {
          return false;
        }
      }).map((g) => g.name),
    );
  }, [structure?.smiles, R]);

  const localArea = base === 'none' && active.kind !== 'NMR';
  const peaks: AssignedPeak[] = useMemo(() => {
    if (['Kinetics', 'Calibration', 'Titration'].includes(active.kind) && transform !== 'deriv') return [];
    const idx = proc.x.map((_, i) => i).filter((i) => inZoom(proc.x[i]));
    const xs = idx.map((i) => proc.x[i]);
    const ys = idx.map((i) => proc.y[i]);
    if (xs.length < 5) return [];
    const range = ys.reduce((a, v) => Math.max(a, v), -Infinity) - ys.reduce((a, v) => Math.min(a, v), Infinity);
    return findPeaks(xs, ys, { minProminence: (Number(prom) / 100) * range, minDistance: Number(minDist) || 0, maxPeaks: Number(maxPeaks) || 15, area: localArea ? 'local' : 'zero' }).map((p) => {
      if (active.kind === 'NMR') return { ...p, assignment: nmrAssignments(p.x).map((a) => a.label).join(', '), unexplained: false };
      if (active.kind !== 'IR') return { ...p, assignment: '', unexplained: false };
      const hits = irAssignments(p.x, presentGroups).slice(0, 2);
      const text = hits.map((a) => `${a.band.label} (${a.group})`).join(', ');
      // A band that fits no group of the known structure is a hint for an impurity or a wrong structure
      const unexplained = presentGroups.size > 0 && !hits.some((h) => h.confirmed);
      return { ...p, assignment: unexplained ? `Not explained by the structure${text ? `, would fit ${text}` : ''}` : text, unexplained };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proc, prom, minDist, maxPeaks, zoom, active.kind, transform, presentGroups, localArea]);

  // Expected IR bands of the structure
  const expected = useMemo(() => {
    if (!overlay || active.kind !== 'IR') return [];
    return FUNCTIONAL_GROUPS.filter((g) => presentGroups.has(g.name)).flatMap((g) => g.ir.map((b) => ({ ...b, group: g.name })));
  }, [overlay, active.kind, presentGroups]);

  useEffect(() => {
    setSpectrum({ name: active.name, kind: active.kind, peaks: peaks.map((p) => ({ x: +p.x.toFixed(3), y: +p.y.toFixed(4), area: +p.area.toPrecision(4), assignment: p.assignment })) });
  }, [peaks, active, setSpectrum]);

  // Regression on the zoomed window
  const fitData = useMemo(() => {
    const idx = proc.x.map((_, i) => i).filter((i) => inZoom(proc.x[i]));
    const xs = idx.map((i) => proc.x[i]);
    const ys = idx.map((i) => proc.y[i]);
    try {
      const lin = fitDeg === 1 ? linearFit(xs, ys) : null;
      const f = lin ?? polyFit(xs, ys, fitDeg);
      return { f, lin, xs, ys, err: null as string | null };
    } catch (e) {
      return { f: null, lin: null, xs, ys, err: (e as Error).message };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proc, fitDeg, zoom]);

  const titration = useMemo(() => {
    if (active.kind !== 'Titration') return null;
    const d = derivative(proc.x, savitzkyGolay(active.y, 7, 2));
    let k = 0;
    d.forEach((v, i) => (Math.abs(v) > Math.abs(d[k]) ? (k = i) : null));
    // refine with a parabola through the three points around the maximum
    const k0 = Math.min(Math.max(k, 1), d.length - 2);
    const [x0, x1, x2] = [proc.x[k0 - 1], proc.x[k0], proc.x[k0 + 1]];
    const [y0, y1, y2] = [d[k0 - 1], d[k0], d[k0 + 1]];
    const denom = (x0 - x1) * (x0 - x2) * (x1 - x2);
    const A = (x2 * (y1 - y0) + x1 * (y0 - y2) + x0 * (y2 - y1)) / denom;
    const B = (x2 * x2 * (y0 - y1) + x1 * x1 * (y2 - y0) + x0 * x0 * (y1 - y2)) / denom;
    const veq = A !== 0 ? -B / (2 * A) : x1;
    return { veq, slope: d[k], pHeq: active.y[k] };
  }, [active, proc]);

  const chartData = useMemo(() => {
    const pts = proc.x.map((x, i) => ({ x, y: proc.y[i], raw: proc.raw[i], base: proc.baseline?.[i] })).filter((p) => inZoom(p.x));
    return decimate(pts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proc, zoom]);
  const sparse = chartData.length < 80;
  const fitLine = useMemo(() => {
    if (tab !== 'fit' || !fitData.f || !fitData.xs.length) return [];
    const lo = Math.min(...fitData.xs);
    const hi = Math.max(...fitData.xs);
    return Array.from({ length: 60 }, (_, i) => {
      const x = lo + ((hi - lo) * i) / 59;
      return { x, fit: fitData.f!.predict(x) };
    });
  }, [tab, fitData]);

  const onFile = async (f: File) => {
    try {
      const t = parseCsv(await f.text());
      const next: Imported = { t, name: f.name.replace(/\.[^.]+$/, ''), cols: [0, Math.min(1, t.headers.length - 1)], kind: 'Generic' };
      setImported(next);
      applyKind('Generic');
      toast(inMemory ? `Imported ${t.rows.length} rows. The file is too large to keep after a reload` : `Imported ${t.rows.length} rows`, 'ok');
    } catch (e) {
      setError(`${f.name} could not be read. ${(e as Error).message}`);
    }
  };

  const file = active.name.replace(/[^\w-]+/g, '-').toLowerCase();
  const exportProcessed = () => {
    const lines = ['x,raw,processed' + (proc.baseline ? ',baseline' : ''), ...proc.x.map((x, i) => [x, proc.raw[i], proc.y[i], ...(proc.baseline ? [proc.baseline[i]] : [])].join(','))];
    downloadBlob(lines.join('\n'), `${file}-processed.csv`, 'text/csv');
  };
  const exportPeaks = () => {
    const lines = ['x,height,prominence,fwhm,area,area_pct,assignment', ...peaks.map((p) => [p.x.toFixed(4), p.y.toFixed(5), p.prominence.toFixed(5), p.fwhm.toFixed(4), p.area.toPrecision(6), p.areaPct?.toFixed(2), `"${p.assignment}"`].join(','))];
    downloadBlob(lines.join('\n'), `${file}-peaks.csv`, 'text/csv');
  };

  const xDomain: [number, number] = zoom ?? [active.x[0] ?? 0, active.x[active.x.length - 1] ?? 1];
  const labelled = [...peaks].sort((a, b) => b.prominence - a.prominence).slice(0, 8);
  const yName = transform === 'ln' ? `ln ${active.yLabel}` : transform === 'inv' ? `1 / ${active.yLabel}` : transform === 'deriv' ? `Change of ${active.yLabel}` : active.yLabel;
  const pointAt = (s: { activeTooltipIndex?: unknown; activeIndex?: unknown } | null) => chartData[Number(s?.activeTooltipIndex ?? s?.activeIndex)]?.x;

  return (
    <Page
      title={active.name}
      meta={active.note}
      actions={
        <>
          <Select aria-label="Example measurement" className="max-w-52" value={imported ? '' : active.id} onChange={(e) => { const d = SAMPLES.find((s) => s.id === e.target.value); if (d) loadSample(d); }}>
            {imported && <option value="">Your file</option>}
            <optgroup label="Simulated examples">{SAMPLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
          </Select>
          <Menu label="Export" icon={<Download size={16} />} items={[
            { label: 'Processed curve', hint: 'CSV', onSelect: exportProcessed },
            { label: 'Peak table', hint: 'CSV', onSelect: exportPeaks, disabled: !peaks.length },
          ]} />
          <label className="control inline-flex h-9 items-center gap-2 rounded-md border border-accent bg-accent px-3.5 font-medium text-on-accent focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent hover:bg-accent-hover">
            <FileUp size={16} /> Import data
            <input type="file" accept=".csv,.tsv,.txt,.dat" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
          </label>
        </>
      }
    >
      <div className="grid min-h-full xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          {(error || proc.err) && <div className="space-y-2 px-4 pt-4 md:px-6"><ErrorNote>{error}</ErrorNote><ErrorNote>{proc.err}</ErrorNote></div>}
          <div className="flex min-h-11 flex-wrap items-center gap-x-5 px-4 pt-3 md:px-6">
            <Key color="var(--c-s1)">{proc.y === proc.raw ? 'Measured' : 'Processed'}</Key>
            {proc.y !== proc.raw && transform !== 'deriv' && <Checkbox checked={showRaw} onChange={setShowRaw}><Key color="var(--c-neutral)">Measured</Key></Checkbox>}
            {proc.baseline && showRaw && transform !== 'deriv' && <Key color="var(--c-s2)" dashed>Baseline</Key>}
            {active.kind === 'IR' && presentGroups.size > 0 && <Checkbox checked={overlay} onChange={setOverlay}>Bands expected for {structure?.name}</Checkbox>}
            <span className="ml-auto text-sm text-muted">{zoom ? <Button size="sm" onClick={() => setZoom(null)}>Show everything</Button> : <span className="pointer-coarse:hidden">Drag across the chart to zoom in</span>}</span>
          </div>
          <div className="h-[clamp(280px,46vh,520px)] px-1 select-none md:px-3" role="img" aria-label={`${active.name}, ${active.yLabel} against ${active.xLabel}. ${peaks.length} peaks, listed below.`}>
            <ResponsiveContainer>
              <ComposedChart
                data={chartData}
                margin={{ top: 22, right: 16, bottom: 24, left: 4 }}
                onMouseDown={(s) => { const x = pointAt(s); if (x !== undefined) { dragStart.current = x; setSel([x, x]); } }}
                onMouseMove={(s) => { const x = pointAt(s); if (dragStart.current !== null && x !== undefined) setSel([dragStart.current, x]); }}
                onMouseLeave={() => { dragStart.current = null; setSel(null); }}
                onMouseUp={() => {
                  if (sel && sel[1] !== sel[0]) setZoom([Math.min(...sel), Math.max(...sel)]);
                  dragStart.current = null;
                  setSel(null);
                }}
              >
                <CartesianGrid stroke="var(--c-grid)" vertical={false} />
                <XAxis {...AXIS} dataKey="x" type="number" domain={xDomain} allowDataOverflow reversed={active.reverseX} tickFormatter={(v) => fmt(v, 4)} label={{ ...axisLabel(active.xLabel), position: 'insideBottom', offset: -14 }} />
                <YAxis {...AXIS} tickFormatter={(v) => fmt(v, 3)} width={58} label={{ ...axisLabel(yName), angle: -90, position: 'insideLeft', dx: 6, style: { textAnchor: 'middle' } }} />
                <Tooltip isAnimationActive={false} cursor={{ stroke: 'var(--c-control)' }} content={({ active: a, payload }) => {
                  const p = payload?.[0]?.payload as { x: number; y: number } | undefined;
                  return a && p && !sel ? <ChartTip title={fmt(p.x, 5)} rows={[{ label: yName, value: fmt(p.y, 4) }]} /> : null;
                }} />
                {expected.map((b, i) => <ReferenceArea key={i} x1={b.min} x2={b.max} fill="var(--c-s1)" fillOpacity={0.09} stroke="none" ifOverflow="hidden" />)}
                {showRaw && proc.y !== proc.raw && transform !== 'deriv' && <Line dataKey="raw" stroke="var(--c-neutral)" strokeWidth={1} dot={false} activeDot={false} isAnimationActive={false} />}
                {proc.baseline && showRaw && transform !== 'deriv' && <Line dataKey="base" stroke="var(--c-s2)" strokeDasharray="5 4" strokeWidth={1.5} dot={false} activeDot={false} isAnimationActive={false} />}
                {sparse ? <Scatter dataKey="y" fill="var(--c-s1)" stroke="var(--c-panel)" strokeWidth={1.5} isAnimationActive={false} /> : <Line dataKey="y" stroke="var(--c-s1)" strokeWidth={2} dot={false} isAnimationActive={false} />}
                {fitLine.length > 0 && <Line data={fitLine} dataKey="fit" stroke="var(--c-s2)" strokeWidth={2} dot={false} activeDot={false} isAnimationActive={false} />}
                {titration && <ReferenceLine x={titration.veq} stroke="var(--c-s2)" strokeWidth={2} label={{ value: `Equivalence ${titration.veq.toFixed(2)}`, fill: 'var(--c-text)', fontSize: 12, position: 'insideTopLeft' }} />}
                {peaks.map((p) => (
                  <ReferenceDot key={p.index} x={p.x} y={p.y} r={4} fill={p.unexplained ? 'var(--c-s2)' : 'var(--c-accent)'} stroke="var(--c-panel)" strokeWidth={2} ifOverflow="hidden"
                    label={labelled.includes(p) ? { value: fmt(p.x, active.kind === 'NMR' ? 3 : 4), position: 'top', fill: 'var(--c-text)', fontSize: 12 } : undefined} />
                ))}
                {sel && <ReferenceArea x1={sel[0]} x2={sel[1]} fill="var(--c-accent)" fillOpacity={0.14} />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="border-t border-line px-4 pb-8 md:px-6">
            <Tabs<View> label="Results" value={tab} onChange={set('tab')} items={[{ id: 'peaks', label: peaks.length ? `Peaks, ${peaks.length}` : 'Peaks' }, { id: 'fit', label: 'Curve fit' }, { id: 'stats', label: active.kind === 'Titration' ? 'Equivalence point' : 'Statistics' }]} />
            <div className="border-t border-line pt-4">
              {tab === 'peaks' && <PeakTable peaks={peaks} kind={active.kind} localArea={localArea} zoomed={!!zoom} />}
              {tab === 'fit' && <FitTab fitDeg={fitDeg} setFitDeg={set('fitDeg')} data={fitData} transform={transform} kind={active.kind} />}
              {tab === 'stats' && <StatsTab ys={fitData.ys} titration={titration} />}
            </div>
          </div>
        </div>

        <aside className="space-y-7 border-t border-line px-4 py-5 md:px-6 xl:border-t-0 xl:border-l xl:px-5">
          {imported && (
            <Section title="Your file">
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-1">
                <Field label="Type of measurement" className="col-span-full"><Select value={imported.kind} onChange={(e) => { const kind = e.target.value as SpectrumKind; setImported({ ...imported, kind }); applyKind(kind); }}>{KINDS.map((k) => <option key={k} value={k}>{k === 'Generic' ? 'Other' : k}</option>)}</Select></Field>
                {(['Horizontal axis', 'Vertical axis'] as const).map((label, i) => (
                  <Field key={label} label={label}><Select value={imported.cols[i]} onChange={(e) => { const cols: [number, number] = [...imported.cols]; cols[i] = +e.target.value; setImported({ ...imported, cols }); setZoom(null); }}>{imported.t.headers.map((h, j) => <option key={j} value={j}>{h}</option>)}</Select></Field>
                ))}
              </div>
            </Section>
          )}
          <Section title="Processing" actions={<Button size="sm" variant="ghost" onClick={() => applyKind(active.kind)}>Reset</Button>}>
            <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-1">
              <Field label="Smoothing"><Select value={smooth} onChange={(e) => set('smooth')(e.target.value as Smooth)}><option value="none">Off</option><option value="sg">Savitzky–Golay</option><option value="ma">Moving average</option></Select></Field>
              <Field label="Baseline correction"><Select value={base} onChange={(e) => set('base')(e.target.value as Base)}><option value="none">Off</option><option value="als">Automatic (ALS)</option><option value="poly">Polynomial</option></Select></Field>
              <Field label="Transform"><Select value={transform} onChange={(e) => set('transform')(e.target.value as Transform)}><option value="none">Off</option><option value="ln">ln y, first order kinetics</option><option value="inv">1/y, second order kinetics</option><option value="deriv">First derivative</option></Select></Field>
            </div>
            <details className="mt-4 border-t border-line">
              <summary className="flex min-h-11 items-center font-medium text-accent">Fine tuning</summary>
              <div className="grid grid-cols-2 gap-3 pb-2 sm:grid-cols-4 xl:grid-cols-2">
                {smooth !== 'none' && <Field label="Window, points"><NumberInput value={sgWin} onChange={set('sgWin')} min={3} step={2} /></Field>}
                {smooth === 'sg' && <Field label="Order"><NumberInput value={sgOrd} onChange={set('sgOrd')} min={1} max={6} /></Field>}
                {base === 'als' && <><Field label="Stiffness, log λ"><NumberInput value={lambda} onChange={set('lambda')} step={0.5} /></Field><Field label="Asymmetry p"><NumberInput value={asym} onChange={set('asym')} step={0.001} /></Field></>}
                {base === 'poly' && <Field label="Degree"><NumberInput value={polyDeg} onChange={set('polyDeg')} min={1} max={8} /></Field>}
                <Field label="Peak threshold, %"><NumberInput value={prom} onChange={set('prom')} min={0} /></Field>
                <Field label="Minimum distance"><NumberInput value={minDist} onChange={set('minDist')} min={0} /></Field>
                <Field label="Most peaks"><NumberInput value={maxPeaks} onChange={set('maxPeaks')} min={1} /></Field>
              </div>
            </details>
          </Section>
          <p className="text-sm text-muted">Peaks, curve fit and statistics always describe the part of the curve that is visible.</p>
        </aside>
      </div>
    </Page>
  );
}

type AssignedPeak = Peak & { assignment: string; unexplained: boolean };

const Key = ({ color, dashed, children }: { color: string; dashed?: boolean; children: string }) => (
  <span className="flex items-center gap-2 text-sm"><i className="w-4 border-t-2" style={{ borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }} />{children}</span>
);

function PeakTable({ peaks, kind, localArea, zoomed }: { peaks: AssignedPeak[]; kind: SpectrumKind; localArea: boolean; zoomed: boolean }) {
  if (!peaks.length) return <p className="text-muted">No peaks above the threshold{zoomed && ' in the visible part'}. Lower the peak threshold under Fine tuning to find smaller ones.</p>;
  const assigned = kind === 'IR' || kind === 'NMR';
  const unexplained = peaks.filter((p) => p.unexplained).length;
  return (
    <div className="space-y-4">
      {unexplained > 0 && <Note tone="warn">{unexplained === 1 ? 'One band does' : `${unexplained} bands do`} not fit the structure. That can mean an impurity, solvent, or a different compound.</Note>}
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-control text-left text-sm whitespace-nowrap [&>th]:py-1.5 [&>th]:pr-5 [&>th]:font-medium">
              <th>Position</th>
              {assigned && <th className="w-1/2">Assignment</th>}
              <th className="text-right!">Height</th>
              <th className="text-right!">Width at half height</th>
              <th className="pr-0! text-right!">{kind === 'Chromatogram' ? 'Share of area' : 'Area'}</th>
            </tr>
          </thead>
          <tbody>
            {peaks.map((p) => (
              <tr key={p.index} className="border-b border-line align-top [&>td]:py-1.5 [&>td]:pr-5">
                <td className="font-semibold">{fmt(p.x, kind === 'NMR' ? 4 : 5)}</td>
                {assigned && <td className={p.unexplained ? 'min-w-52 text-warn' : 'min-w-52'}>{p.assignment || 'No common group'}</td>}
                <td className="text-right">{fmt(p.y, 3)}</td>
                <td className="text-right">{fmt(p.fwhm, 3)}</td>
                <td className="pr-0! text-right">{kind === 'Chromatogram' ? `${p.areaPct?.toFixed(1)} %` : fmt(p.area, 3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {localArea && <p className="text-sm text-muted">Without baseline correction each area is measured above a straight line between the feet of the peak.</p>}
      {kind === 'NMR' && <NmrIntegration peaks={peaks} />}
    </div>
  );
}

type FitData = { f: ReturnType<typeof polyFit> | null; lin: ReturnType<typeof linearFit> | null; xs: number[]; err: string | null };

function FitTab({ fitDeg, setFitDeg, data, transform, kind }: { fitDeg: number; setFitDeg: (n: number) => void; data: FitData; transform: Transform; kind: SpectrumKind }) {
  const { f, lin } = data;
  const slope = lin?.slope ?? 0;
  return (
    <div className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
      <div className="space-y-4">
        <Field label="Model" className="max-w-52"><Select value={fitDeg} onChange={(e) => setFitDeg(+e.target.value)}><option value={1}>Straight line</option><option value={2}>Quadratic</option><option value={3}>Cubic</option><option value={4}>Quartic</option></Select></Field>
        {data.err && <ErrorNote>{data.err}</ErrorNote>}
        {f && lin && transform === 'ln' && (slope < 0 ? <Result label="Rate constant, first order" value={fmt(-slope, 4)}>The half life is {fmt(Math.LN2 / -slope, 4)} in the unit of the time axis.</Result> : <Note tone="warn">The signal grows, so this is not a first order decay.</Note>)}
        {f && lin && transform === 'inv' && <Result label="Rate constant, second order" value={fmt(slope, 4)} />}
        {f && lin && transform === 'none' && kind === 'Calibration' && slope !== 0 && <Result label="Detection limit" value={fmt(Math.abs((3.3 * f.rmse) / slope), 3)}>Quantification starts at {fmt(Math.abs((10 * f.rmse) / slope), 3)}. Both follow ICH Q2 with the residual scatter.</Result>}
        {f && <p className="text-lg break-words">{f.equation}</p>}
      </div>
      {f && (
        <dl>
          <Fact label="R²" value={f.r2.toFixed(6)} />
          <Fact label="Typical deviation (RMSE)" value={fmt(f.rmse, 4)} />
          <Fact label="Points" value={data.xs.length} />
          {lin && <Fact label="Slope" value={`${fmt(lin.slope, 5)} ± ${fmt(lin.slopeSE, 2)}`} />}
          {lin && <Fact label="Intercept" value={`${fmt(lin.intercept, 5)} ± ${fmt(lin.interceptSE, 2)}`} />}
        </dl>
      )}
    </div>
  );
}

function NmrIntegration({ peaks }: { peaks: Peak[] }) {
  // group lines within 0.06 ppm into multiplets and integrate relative to the smallest group
  const groups: Peak[][] = [];
  [...peaks].sort((a, b) => a.x - b.x).forEach((p) => {
    const g = groups[groups.length - 1];
    if (g && Math.abs(p.x - g[g.length - 1].x) < 0.06) g.push(p);
    else groups.push([p]);
  });
  const areas = groups.map((g) => g.reduce((s, p) => s + p.area, 0));
  const ref = Math.min(...areas.filter((a) => a > 0));
  const mult = ['singlet', 'doublet', 'triplet', 'quartet', 'quintet', 'sextet', 'septet'];
  return (
    <Section title="Multiplets" hint="Lines grouped by distance. J is calculated for a 400 MHz spectrometer." className="max-w-xl pt-3">
      <dl>
        {groups.map((g, i) => {
          const c = g.reduce((s, p) => s + p.x, 0) / g.length;
          const J = g.length > 1 ? ((g[g.length - 1].x - g[0].x) / (g.length - 1)) * 400 : 0;
          return <Fact key={i} label={<><b className="font-semibold text-fg">δ {c.toFixed(2)}</b> {mult[g.length - 1] ?? 'multiplet'}{J > 0 && `, J ${J.toFixed(1)} Hz`}</>} value={(areas[i] / ref).toFixed(2)} unit="relative integral" />;
        })}
      </dl>
    </Section>
  );
}

function StatsTab({ ys, titration }: { ys: number[]; titration: { veq: number; slope: number; pHeq: number } | null }) {
  const [cT, setCT] = useWorkspace<Num>('spectra.titrant', 0.1);
  const [vA, setVA] = useWorkspace<Num>('spectra.analyte', 25);
  if (titration) {
    const ok = Number(cT) > 0 && Number(vA) > 0;
    return (
      <div className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
        <div className="space-y-4">
          <Result label="Concentration of the sample" value={ok ? fmt((Number(cT) * titration.veq) / Number(vA), 5) : 'Enter both values'} unit={ok ? 'mol/L' : undefined}>For a reaction in the ratio one to one.</Result>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Titrant" hint="mol/L"><NumberInput value={cT} onChange={setCT} min={0} /></Field>
            <Field label="Sample volume" hint="mL"><NumberInput value={vA} onChange={setVA} min={0} /></Field>
          </div>
        </div>
        <dl>
          <Fact label="Equivalence volume" value={titration.veq.toFixed(3)} unit="mL" />
          <Fact label="pH there" value={titration.pHeq.toFixed(2)} />
          <Fact label="Steepest slope" value={fmt(titration.slope, 3)} unit="pH per mL" />
        </dl>
      </div>
    );
  }
  if (!ys.length) return <p className="text-muted">No values in the visible part.</p>;
  const s = stats(ys);
  return (
    <dl className="grid gap-x-10 sm:grid-cols-2">
      <Fact label="Points" value={s.n} />
      <Fact label="Mean" value={fmt(s.mean, 6)} />
      <Fact label="Median" value={fmt(s.median, 6)} />
      <Fact label="Standard deviation" value={fmt(s.sd, 5)} />
      <Fact label="Relative deviation" value={s.rsd.toFixed(2)} unit="%" />
      <Fact label="Standard error" value={fmt(s.sem, 4)} />
      <Fact label="Smallest" value={fmt(s.min, 4)} />
      <Fact label="Largest" value={fmt(s.max, 4)} />
    </dl>
  );
}
