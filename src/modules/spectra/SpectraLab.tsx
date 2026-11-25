import { useEffect, useMemo, useRef, useState } from 'react';
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, FileUp, RotateCcw, ZoomIn } from 'lucide-react';
import { SAMPLE_DATASETS, type Dataset, type SpectrumKind } from '../../data/spectra';
import { alsBaseline, derivative, findPeaks, linearFit, movingAverage, parseCsv, polyBaseline, polyFit, savitzkyGolay, stats, type ParsedTable, type Peak } from '../../lib/spectra/processing';
import { FUNCTIONAL_GROUPS, irAssignments, nmrAssignments } from '../../lib/chem/functionalGroups';
import { countMatches } from '../../lib/chem/rdkit';
import { useRDKit } from '../molecule/useRDKit';
import { useApp } from '../../store/app';
import { fmt } from '../../lib/chem/calculators';
import { Badge, Button, ErrorNote, Field, Input, NumberInput, Panel, Select, Stat, Tabs, cx, downloadBlob } from '../../components/ui';

type Smooth = 'none' | 'sg' | 'ma';
type Base = 'none' | 'als' | 'poly';
type Transform = 'none' | 'ln' | 'inv' | 'deriv';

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
  const [ds, setDs] = useState<Dataset>(SAMPLES[0]);
  const [table, setTable] = useState<{ t: ParsedTable; name: string } | null>(null);
  const [cols, setCols] = useState<[number, number]>([0, 1]);
  const [smooth, setSmooth] = useState<Smooth>('sg');
  const [sgWin, setSgWin] = useState<number | ''>(9);
  const [sgOrd, setSgOrd] = useState<number | ''>(3);
  const [base, setBase] = useState<Base>('als');
  const [lambda, setLambda] = useState<number | ''>(6);
  const [asym, setAsym] = useState<number | ''>(0.001);
  const [polyDeg, setPolyDeg] = useState<number | ''>(3);
  const [transform, setTransform] = useState<Transform>('none');
  const [prom, setProm] = useState<number | ''>(5);
  const [minDist, setMinDist] = useState<number | ''>(0);
  const [maxPeaks, setMaxPeaks] = useState<number | ''>(15);
  const [showRaw, setShowRaw] = useState(true);
  const [overlay, setOverlay] = useState(true);
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  const [sel, setSel] = useState<[number, number] | null>(null);
  const [tab, setTab] = useState<'peaks' | 'fit' | 'stats'>('peaks');
  const [fitDeg, setFitDeg] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const dragStart = useRef<number | null>(null);
  const molecule = useApp((s) => s.molecule);
  const setSpectrum = useApp((s) => s.setSpectrum);
  const toast = useApp((s) => s.toast);
  const { R } = useRDKit();

  const loadSample = (d: Dataset) => {
    setDs(d);
    setTable(null);
    setZoom(null);
    setError(null);
    const defaults: Partial<Record<SpectrumKind, () => void>> = {
      IR: () => { setSmooth('sg'); setBase('als'); setTransform('none'); setProm(5); setTab('peaks'); },
      NMR: () => { setSmooth('none'); setBase('none'); setTransform('none'); setProm(3); setTab('peaks'); },
      'UV-Vis': () => { setSmooth('sg'); setBase('als'); setTransform('none'); setProm(5); setTab('peaks'); },
      Chromatogram: () => { setSmooth('sg'); setBase('als'); setTransform('none'); setProm(3); setTab('peaks'); },
      Titration: () => { setSmooth('sg'); setBase('none'); setTransform('none'); setTab('stats'); },
      Kinetics: () => { setSmooth('none'); setBase('none'); setTransform('ln'); setTab('fit'); setFitDeg(1); },
      Calibration: () => { setSmooth('none'); setBase('none'); setTransform('none'); setTab('fit'); setFitDeg(1); },
    };
    defaults[d.kind]?.();
  };
  useEffect(() => loadSample(SAMPLES[0]), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Active dataset from CSV or sample
  const active: Dataset = useMemo(() => {
    if (!table) return ds;
    const rows = table.t.rows.filter((r) => Number.isFinite(r[cols[0]]) && Number.isFinite(r[cols[1]])).sort((a, b) => a[cols[0]] - b[cols[0]]);
    return { ...ds, id: 'csv', name: table.name, x: rows.map((r) => r[cols[0]]), y: rows.map((r) => r[cols[1]]), xLabel: table.t.headers[cols[0]], yLabel: table.t.headers[cols[1]], note: `${rows.length} rows, delimiter "${table.t.delimiter === '\t' ? 'tab' : table.t.delimiter}"${table.t.decimalComma ? ', decimal comma' : ''}${table.t.skipped ? `, ${table.t.skipped} skipped` : ''}` };
  }, [ds, table, cols]);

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
  const presentGroups = useMemo(() => {
    const smi = active.smiles ?? molecule?.smiles;
    if (!R || !smi) return new Set<string>();
    return new Set(
      FUNCTIONAL_GROUPS.filter((g) => {
        try {
          return countMatches(R, smi, g.smarts).length > 0;
        } catch {
          return false;
        }
      }).map((g) => g.name),
    );
  }, [active, molecule, R]);

  const peaks: (Peak & { assignment: string })[] = useMemo(() => {
    if (['Kinetics', 'Calibration'].includes(active.kind) && transform !== 'deriv') return [];
    const idx = proc.x.map((_, i) => i).filter((i) => inZoom(proc.x[i]));
    const xs = idx.map((i) => proc.x[i]);
    const ys = idx.map((i) => proc.y[i]);
    if (xs.length < 5) return [];
    const range = Math.max(...ys) - Math.min(...ys);
    return findPeaks(xs, ys, { minProminence: (Number(prom) / 100) * range, minDistance: Number(minDist) || 0, maxPeaks: Number(maxPeaks) || 15 }).map((p) => ({
      ...p,
      assignment: active.kind === 'IR' ? irAssignments(p.x, presentGroups).slice(0, 2).map((a) => `${a.band.label} (${a.group})`).join('; ') : active.kind === 'NMR' ? nmrAssignments(p.x).map((a) => a.label).join('; ') : '',
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proc, prom, minDist, maxPeaks, zoom, active.kind, transform, presentGroups]);

  // Expected IR bands from the active molecule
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
      setTable({ t, name: f.name });
      setCols([0, Math.min(1, t.headers.length - 1)]);
      setZoom(null);
      setError(null);
      toast(`Imported ${t.rows.length} rows`, 'ok');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const exportProcessed = () => {
    const lines = ['x,raw,processed' + (proc.baseline ? ',baseline' : ''), ...proc.x.map((x, i) => [x, proc.raw[i], proc.y[i], ...(proc.baseline ? [proc.baseline[i]] : [])].join(','))];
    downloadBlob(lines.join('\n'), `${active.id}-processed.csv`, 'text/csv');
  };
  const exportPeaks = () => {
    const lines = ['x,height,prominence,fwhm,area,area_pct,assignment', ...peaks.map((p) => [p.x.toFixed(4), p.y.toFixed(5), p.prominence.toFixed(5), p.fwhm.toFixed(4), p.area.toPrecision(6), p.areaPct?.toFixed(2), `"${p.assignment}"`].join(','))];
    downloadBlob(lines.join('\n'), `${active.id}-peaks.csv`, 'text/csv');
  };

  const xDomain: [number, number] = zoom ?? [Math.min(...active.x), Math.max(...active.x)];
  const labelPeaks = [...peaks].sort((a, b) => b.prominence - a.prominence).slice(0, 8);

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-3 overflow-auto p-3 xl:grid-cols-[260px_minmax(0,1fr)_340px] xl:overflow-hidden">
      {/* Controls */}
      <div className="flex min-h-0 flex-col gap-3 xl:overflow-y-auto">
        <Panel title="Data">
          <Field label="Sample dataset">
            <Select value={table ? '' : ds.id} onChange={(e) => { const d = SAMPLES.find((s) => s.id === e.target.value); if (d) loadSample(d); }}>
              {table && <option value="">{table.name}</option>}
              {SAMPLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <label className="mt-2 flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-line-strong py-2 text-[12px] text-muted hover:border-accent/60 hover:text-fg">
            <FileUp size={13} /> Import CSV, TSV or TXT
            <input type="file" accept=".csv,.tsv,.txt,.dat" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          {table && (
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <Field label="X column"><Select value={cols[0]} onChange={(e) => setCols([+e.target.value, cols[1]])}>{table.t.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}</Select></Field>
              <Field label="Y column"><Select value={cols[1]} onChange={(e) => setCols([cols[0], +e.target.value])}>{table.t.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}</Select></Field>
              <Field label="Data type" className="col-span-2">
                <Select value={ds.kind} onChange={(e) => setDs({ ...ds, kind: e.target.value as SpectrumKind, reverseX: ['IR', 'NMR'].includes(e.target.value) })}>
                  {(['Generic', 'IR', 'NMR', 'UV-Vis', 'Chromatogram', 'Titration', 'Kinetics', 'Calibration'] as SpectrumKind[]).map((k) => <option key={k}>{k}</option>)}
                </Select>
              </Field>
            </div>
          )}
          <p className="mt-2 text-[11px] text-faint">{active.note}</p>
          {error && <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>}
        </Panel>
        <Panel title="Processing">
          <div className="space-y-2.5">
            <Field label="Transform">
              <Select value={transform} onChange={(e) => setTransform(e.target.value as Transform)}>
                <option value="none">None</option>
                <option value="ln">ln(y), first order kinetics</option>
                <option value="inv">1/y, second order kinetics</option>
                <option value="deriv">First derivative dy/dx</option>
              </Select>
            </Field>
            <Field label="Smoothing">
              <Select value={smooth} onChange={(e) => setSmooth(e.target.value as Smooth)}>
                <option value="none">None</option>
                <option value="sg">Savitzky–Golay</option>
                <option value="ma">Moving average</option>
              </Select>
            </Field>
            {smooth !== 'none' && (
              <div className="grid grid-cols-2 gap-1.5">
                <Field label="Window"><NumberInput value={sgWin} onChange={setSgWin} min={3} step={2} /></Field>
                {smooth === 'sg' && <Field label="Order"><NumberInput value={sgOrd} onChange={setSgOrd} min={1} max={6} /></Field>}
              </div>
            )}
            <Field label="Baseline">
              <Select value={base} onChange={(e) => setBase(e.target.value as Base)}>
                <option value="none">None</option>
                <option value="als">Asymmetric least squares</option>
                <option value="poly">Iterative polynomial</option>
              </Select>
            </Field>
            {base === 'als' && (
              <div className="grid grid-cols-2 gap-1.5">
                <Field label="log₁₀ λ"><NumberInput value={lambda} onChange={setLambda} step={0.5} /></Field>
                <Field label="p"><NumberInput value={asym} onChange={setAsym} step={0.001} /></Field>
              </div>
            )}
            {base === 'poly' && <Field label="Degree"><NumberInput value={polyDeg} onChange={setPolyDeg} min={1} max={8} /></Field>}
            <div className="grid grid-cols-3 gap-1.5">
              <Field label="Prom. %"><NumberInput value={prom} onChange={setProm} min={0} /></Field>
              <Field label="Min Δx"><NumberInput value={minDist} onChange={setMinDist} min={0} /></Field>
              <Field label="Max"><NumberInput value={maxPeaks} onChange={setMaxPeaks} min={1} /></Field>
            </div>
            {proc.err && <ErrorNote>{proc.err}</ErrorNote>}
          </div>
        </Panel>
      </div>

      {/* Chart */}
      <Panel
        className="min-h-[460px] xl:min-h-0"
        bodyClass="flex min-h-0 flex-1 flex-col p-2"
        title={<span className="flex items-center gap-2">{active.name} <Badge>{active.kind}</Badge></span>}
        actions={
          <>
            <label className="flex items-center gap-1 text-[11.5px] text-muted"><input type="checkbox" checked={showRaw} onChange={(e) => setShowRaw(e.target.checked)} /> Raw</label>
            {active.kind === 'IR' && <label className="ml-2 flex items-center gap-1 text-[11.5px] text-muted"><input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} /> Expected bands</label>}
            <Button size="sm" variant="ghost" icon={<RotateCcw size={12} />} onClick={() => setZoom(null)} disabled={!zoom}>Reset zoom</Button>
            <Button size="sm" variant="ghost" icon={<Download size={12} />} onClick={exportProcessed}>CSV</Button>
          </>
        }
      >
        <div className="min-h-0 flex-1 select-none">
          <ResponsiveContainer>
            <ComposedChart
              data={chartData}
              margin={{ top: 18, right: 16, bottom: 22, left: 4 }}
              onMouseDown={(s) => { const i = Number(s?.activeIndex); if (Number.isFinite(i) && chartData[i]) { dragStart.current = chartData[i].x; setSel([chartData[i].x, chartData[i].x]); } }}
              onMouseMove={(s) => { const i = Number(s?.activeIndex); if (dragStart.current !== null && Number.isFinite(i) && chartData[i]) setSel([dragStart.current, chartData[i].x]); }}
              onMouseUp={() => {
                if (sel && Math.abs(sel[1] - sel[0]) > 0) setZoom([Math.min(...sel), Math.max(...sel)]);
                dragStart.current = null;
                setSel(null);
              }}
            >
              <CartesianGrid stroke="var(--c-grid)" />
              <XAxis dataKey="x" type="number" domain={xDomain} allowDataOverflow reversed={active.reverseX} tickFormatter={(v) => fmt(v, 4)} tick={{ fill: 'var(--c-muted)', fontSize: 11 }} stroke="var(--c-border-strong)" label={{ value: active.xLabel, position: 'insideBottom', offset: -12, fill: 'var(--c-faint)', fontSize: 11 }} />
              <YAxis tickFormatter={(v) => fmt(v, 3)} tick={{ fill: 'var(--c-muted)', fontSize: 11 }} stroke="var(--c-border-strong)" width={52} label={{ value: transform === 'ln' ? `ln ${active.yLabel}` : transform === 'inv' ? `1 / ${active.yLabel}` : active.yLabel, angle: -90, position: 'insideLeft', fill: 'var(--c-faint)', fontSize: 11, dx: 10, dy: 40 }} />
              <Tooltip
                isAnimationActive={false}
                content={({ active: a, payload }) => {
                  const p = payload?.[0]?.payload as { x: number; y: number; raw: number } | undefined;
                  if (!a || !p) return null;
                  return <div className="rounded border border-line-strong bg-panel px-2 py-1 font-mono text-[11px]">x {fmt(p.x, 6)}<br />y {fmt(p.y, 5)}</div>;
                }}
              />
              {expected.map((b, i) => (
                <ReferenceArea key={i} x1={b.min} x2={b.max} fill="var(--c-accent-2)" fillOpacity={0.07} stroke="none" ifOverflow="hidden" label={i < 12 ? { value: b.group, position: 'insideTop', fill: 'var(--c-faint)', fontSize: 9.5 } : undefined} />
              ))}
              {showRaw && transform !== 'deriv' && <Line dataKey="raw" stroke="var(--c-faint)" strokeWidth={1} dot={false} isAnimationActive={false} strokeOpacity={0.6} />}
              {proc.baseline && showRaw && <Line dataKey="base" stroke="var(--c-warn)" strokeDasharray="4 3" strokeWidth={1} dot={false} isAnimationActive={false} />}
              {sparse ? (
                <Scatter dataKey="y" fill="var(--c-accent)" stroke="var(--c-panel)" strokeWidth={2} isAnimationActive={false} />
              ) : (
                <Line dataKey="y" stroke="var(--c-accent)" strokeWidth={1.6} dot={false} isAnimationActive={false} />
              )}
              {fitLine.length > 0 && <Line data={fitLine} dataKey="fit" stroke="var(--c-accent-2)" strokeWidth={2} dot={false} isAnimationActive={false} />}
              {titration && <ReferenceLine x={titration.veq} stroke="var(--c-warn)" strokeDasharray="4 3" label={{ value: `Veq ${titration.veq.toFixed(2)}`, fill: 'var(--c-warn)', fontSize: 11, position: 'insideTopRight' }} />}
              {peaks.map((p) => (
                <ReferenceDot key={p.index} x={p.x} y={p.y} r={3} fill="var(--c-warn)" stroke="var(--c-panel)" strokeWidth={1.5} ifOverflow="hidden"
                  label={labelPeaks.includes(p) ? { value: fmt(p.x, active.kind === 'NMR' ? 3 : 4), position: 'top', fill: 'var(--c-text)', fontSize: 10.5 } : undefined} />
              ))}
              {sel && <ReferenceArea x1={sel[0]} x2={sel[1]} fill="var(--c-accent)" fillOpacity={0.12} stroke="var(--c-accent)" strokeOpacity={0.5} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="flex items-center gap-2 px-2 pt-1 text-[11px] text-faint">
          <ZoomIn size={11} /> Drag across the chart to zoom. Peaks, fits and statistics use the visible window.
          {zoom && <span className="ml-auto font-mono">{fmt(zoom[0], 5)} to {fmt(zoom[1], 5)}</span>}
        </div>
      </Panel>

      {/* Results */}
      <Panel
        className="min-h-[360px] xl:min-h-0"
        bodyClass="min-h-0 flex-1 overflow-y-auto"
        title="Results"
        actions={<Tabs value={tab} onChange={setTab} items={[{ id: 'peaks', label: `Peaks ${peaks.length}` }, { id: 'fit', label: 'Fit' }, { id: 'stats', label: 'Stats' }]} />}
      >
        {tab === 'peaks' && (
          <div>
            <div className="flex items-center justify-between border-b border-line px-3 py-1.5 text-[11px] text-faint">
              {active.kind === 'Chromatogram' ? 'Area % is relative to all detected peaks' : 'Assignments from correlation tables'}
              <Button size="sm" variant="ghost" icon={<Download size={11} />} onClick={exportPeaks} disabled={!peaks.length}>CSV</Button>
            </div>
            {!peaks.length && <p className="p-3 text-muted">No peaks above the prominence threshold in this window.</p>}
            {peaks.map((p) => (
              <div key={p.index} className="border-b border-line/60 px-3 py-1.5">
                <div className="flex items-baseline justify-between font-mono text-[12px]">
                  <span className="text-fg">{fmt(p.x, active.kind === 'NMR' ? 4 : 5)}</span>
                  <span className="text-muted">h {fmt(p.y, 3)} · FWHM {fmt(p.fwhm, 3)} · A {fmt(p.area, 3)}{active.kind === 'Chromatogram' ? ` · ${p.areaPct?.toFixed(1)}%` : ''}</span>
                </div>
                {p.assignment && <div className="text-[11.5px] text-accent">{p.assignment}</div>}
              </div>
            ))}
            {active.kind === 'NMR' && peaks.length > 0 && <NmrIntegration peaks={peaks} />}
          </div>
        )}
        {tab === 'fit' && (
          <div className="space-y-3 p-3">
            <Field label="Model">
              <Select value={fitDeg} onChange={(e) => setFitDeg(+e.target.value)}>
                <option value={1}>Linear</option>
                <option value={2}>Quadratic</option>
                <option value={3}>Cubic</option>
                <option value={4}>Quartic</option>
              </Select>
            </Field>
            {fitData.err && <ErrorNote>{fitData.err}</ErrorNote>}
            {fitData.f && (
              <>
                <div className="rounded-md border border-line bg-bg p-2 font-mono text-[12px] break-words">{fitData.f.equation}</div>
                <Stat label="R²" value={fitData.f.r2.toFixed(6)} tone={fitData.f.r2 > 0.995 ? 'ok' : fitData.f.r2 > 0.98 ? 'warn' : 'err'} />
                <Stat label="RMSE" value={fmt(fitData.f.rmse, 4)} />
                <Stat label="Points" value={fitData.xs.length} />
                {fitData.lin && (
                  <>
                    <Stat label="Slope ± SE" value={`${fmt(fitData.lin.slope, 5)} ± ${fmt(fitData.lin.slopeSE, 2)}`} />
                    <Stat label="Intercept ± SE" value={`${fmt(fitData.lin.intercept, 5)} ± ${fmt(fitData.lin.interceptSE, 2)}`} />
                  </>
                )}
                {fitData.lin && transform === 'ln' && (
                  <div className="rounded-md border border-accent/30 bg-accent-soft p-2 text-[12px]">
                    First order. k = −slope = <b className="font-mono">{fmt(-fitData.lin.slope, 4)}</b>, t½ = ln 2 / k = <b className="font-mono">{fmt(Math.LN2 / -fitData.lin.slope, 4)}</b>
                  </div>
                )}
                {fitData.lin && transform === 'inv' && (
                  <div className="rounded-md border border-accent/30 bg-accent-soft p-2 text-[12px]">Second order. k = slope = <b className="font-mono">{fmt(fitData.lin.slope, 4)}</b></div>
                )}
                {fitData.lin && active.kind === 'Calibration' && (
                  <div className="rounded-md border border-accent/30 bg-accent-soft p-2 text-[12px]">
                    LOD = 3.3σ / slope = <b className="font-mono">{fmt((3.3 * fitData.f.rmse) / fitData.lin.slope, 3)}</b>, LOQ = 10σ / slope = <b className="font-mono">{fmt((10 * fitData.f.rmse) / fitData.lin.slope, 3)}</b> (ICH Q2, σ from residuals)
                  </div>
                )}
              </>
            )}
          </div>
        )}
        {tab === 'stats' && <StatsTab ys={fitData.ys} titration={titration} />}
      </Panel>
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
  const mult = ['s', 'd', 't', 'q', 'quint', 'sext', 'sept'];
  return (
    <div className="p-3">
      <div className="mb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase">Multiplets</div>
      {groups.map((g, i) => {
        const c = g.reduce((s, p) => s + p.x, 0) / g.length;
        const J = g.length > 1 ? ((g[g.length - 1].x - g[0].x) / (g.length - 1)) * 400 : 0;
        return (
          <div key={i} className="flex justify-between font-mono text-[12px]">
            <span>δ {c.toFixed(2)}</span>
            <span className="text-muted">{mult[g.length - 1] ?? 'm'}{J ? `, J ≈ ${J.toFixed(1)} Hz` : ''}</span>
            <span className="text-accent">{(areas[i] / ref).toFixed(2)}</span>
          </div>
        );
      })}
      <p className="mt-1 text-[10.5px] text-faint">Relative integrals, J computed for a 400 MHz spectrometer.</p>
    </div>
  );
}

function StatsTab({ ys, titration }: { ys: number[]; titration: { veq: number; slope: number; pHeq: number } | null }) {
  const [cT, setCT] = useState<number | ''>(0.1);
  const [vA, setVA] = useState<number | ''>(25);
  const s = ys.length ? stats(ys) : null;
  return (
    <div className="space-y-3 p-3">
      {titration && (
        <div className="space-y-2 rounded-md border border-warn/40 p-2">
          <div className="text-[10.5px] font-semibold tracking-wider text-warn uppercase">Equivalence point</div>
          <Stat label="V_eq (max dpH/dV)" value={titration.veq.toFixed(3)} unit="mL" />
          <Stat label="pH at V_eq" value={titration.pHeq.toFixed(2)} />
          <div className="grid grid-cols-2 gap-1.5">
            <Field label="c(titrant) M"><NumberInput value={cT} onChange={setCT} /></Field>
            <Field label="V(analyte) mL"><NumberInput value={vA} onChange={setVA} /></Field>
          </div>
          <div className={cx('rounded bg-accent-soft p-2 text-[12px]')}>
            c(analyte) = c·V_eq / V = <b className="font-mono">{fmt((Number(cT) * titration.veq) / Number(vA || 1), 5)} M</b> (1:1 stoichiometry)
          </div>
        </div>
      )}
      {s && (
        <div>
          <Stat label="n" value={s.n} />
          <Stat label="Mean" value={fmt(s.mean, 6)} />
          <Stat label="Std. deviation (n−1)" value={fmt(s.sd, 5)} />
          <Stat label="RSD" value={`${s.rsd.toFixed(2)} %`} />
          <Stat label="SEM" value={fmt(s.sem, 4)} />
          <Stat label="Median" value={fmt(s.median, 6)} />
          <Stat label="Min / Max" value={`${fmt(s.min, 4)} / ${fmt(s.max, 4)}`} />
        </div>
      )}
      <Input readOnly value="Statistics use the processed signal in the visible window." className="border-none bg-transparent px-0 text-[11px] text-faint" />
    </div>
  );
}
