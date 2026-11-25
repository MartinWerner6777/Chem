import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, RotateCcw } from 'lucide-react';
import {
  GREY_DEFAULTS,
  H2_DEFAULTS,
  H2_PER_NH3,
  NH3_DEFAULTS,
  breakEvenElectricity,
  greyH2,
  lcoa,
  lcoh,
  tornado,
  type GreyInputs,
  type H2Inputs,
  type NH3Inputs,
} from '../../lib/economics/process';
import { Badge, Button, CopyButton, Panel, Tabs, cx, downloadBlob } from '../../components/ui';
import { useApp } from '../../store/app';

type Product = 'h2' | 'nh3';
interface Scenario {
  product: Product;
  h2: H2Inputs;
  grey: GreyInputs;
  nh3: NH3Inputs;
}

const STORAGE_KEY = 'chemlab-process-scenario';
const DEFAULT: Scenario = { product: 'h2', h2: H2_DEFAULTS, grey: GREY_DEFAULTS, nh3: NH3_DEFAULTS };

function loadScenario(): Scenario {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT;
    const s = JSON.parse(raw) as Partial<Scenario>;
    return { product: s.product === 'nh3' ? 'nh3' : 'h2', h2: { ...H2_DEFAULTS, ...s.h2 }, grey: { ...GREY_DEFAULTS, ...s.grey }, nh3: { ...NH3_DEFAULTS, ...s.nh3 } };
  } catch {
    return DEFAULT;
  }
}

const eur = (v: number, d = 2) => (Number.isFinite(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : 'n/a');

/** Slider plus exact numeric entry. `scale` maps stored values to display units (0.64 shows as 64 %). */
function Slider({ label, value, min, max, step, unit, scale = 1, onChange, hint }: { label: string; value: number; min: number; max: number; step: number; unit: string; scale?: number; onChange: (v: number) => void; hint?: string }) {
  const shown = +(value * scale).toFixed(6);
  return (
    <div className="py-1" title={hint}>
      <div className="flex items-baseline justify-between gap-2">
        <label className="truncate text-[12px] text-muted">{label}</label>
        <span className="flex items-baseline gap-1">
          <input
            type="number"
            aria-label={label}
            value={shown}
            step={step}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) onChange(v / scale);
            }}
            className="tabular h-5 w-16 rounded border border-transparent bg-transparent px-1 text-right font-mono text-[12px] text-fg hover:border-line focus:border-accent/60 focus:outline-none"
          />
          <span className="w-[62px] text-[11px] whitespace-nowrap text-faint">{unit}</span>
        </span>
      </div>
      <input type="range" min={min} max={max} step={step} value={Math.min(max, Math.max(min, shown))} onChange={(e) => onChange(Number(e.target.value) / scale)} className="range w-full" aria-label={`${label} slider`} />
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-line px-3 py-2 last:border-0">
      <div className="mb-0.5 text-[10.5px] font-semibold tracking-[0.08em] text-faint uppercase">{title}</div>
      {children}
    </div>
  );
}

function Tile({ label, value, unit, sub, tone }: { label: string; value: string; unit: string; sub?: React.ReactNode; tone?: 'accent' | 'ok' | 'warn' }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-panel px-3 py-2.5">
      <div className="truncate text-[11.5px] text-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className={cx('tabular font-mono text-[22px] leading-none font-semibold', tone === 'accent' && 'text-accent', tone === 'ok' && 'text-ok', tone === 'warn' && 'text-warn', !tone && 'text-fg')}>{value}</span>
        <span className="text-[11.5px] text-faint">{unit}</span>
      </div>
      {sub && <div className="mt-1.5 text-[11px] leading-snug text-faint">{sub}</div>}
    </div>
  );
}

const SEG_COLORS = ['var(--c-accent)', 'var(--c-accent-2)', '#a78bfa', '#f472b6', 'var(--c-faint)'];

const tipBox = 'rounded border border-line-strong bg-panel px-2 py-1.5 font-mono text-[11px] shadow-lg';

export default function ProcessSim() {
  const [sc, setSc] = useState<Scenario>(loadScenario);
  const setModuleNote = useApp((s) => s.setModuleNote);
  const { product, h2, grey, nh3 } = sc;
  const setH2 = (k: keyof H2Inputs) => (v: number) => setSc((s) => ({ ...s, h2: { ...s.h2, [k]: v } }));
  const setGrey = (k: keyof GreyInputs) => (v: number) => setSc((s) => ({ ...s, grey: { ...s.grey, [k]: v } }));
  const setNh3 = (k: keyof NH3Inputs) => (v: number) => setSc((s) => ({ ...s, nh3: { ...s.nh3, [k]: v } }));

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sc));
    } catch {
      /* storage unavailable, scenario stays in memory */
    }
  }, [sc]);

  const valid = h2.efficiencyLHV > 0 && h2.capacityFactor > 0 && h2.sizeMw > 0 && h2.lifetime >= 1;

  const res = useMemo(() => {
    if (!valid) return null;
    const g = greyH2(grey);
    const h = lcoh(h2);
    const beH2 = breakEvenElectricity(h2, g.cost);
    if (product === 'h2') {
      const unit = 'EUR/kg';
      return {
        unit,
        green: h.lcoh,
        grey: g.cost,
        greyLabel: 'SMR with CO₂ cost',
        breakEven: beH2,
        output: `${eur(h.annualTonnes, 0)} t H₂ per year`,
        segments: [
          { key: 'Electricity', v: h.breakdown.electricity },
          { key: 'Electrolyser CAPEX', v: h.breakdown.capex },
          { key: 'Fixed O&M', v: h.breakdown.om },
          { key: 'Stack replacement', v: h.breakdown.stack },
          { key: 'Water', v: h.breakdown.water },
        ],
        greySegments: [
          { key: 'Natural gas', v: g.gas },
          { key: 'CO₂ certificates', v: g.co2 },
          { key: 'Other', v: g.other },
        ],
        sec: h.sec,
        capexTotal: h.capexTotal,
        cost: (i: H2Inputs) => lcoh(i).lcoh,
      };
    }
    // Ammonia. Grey benchmark uses the same synthesis loop fed with SMR hydrogen.
    const a = lcoa(h2, nh3);
    const greyNh3 = a.lcoa - a.breakdown.hydrogen + g.cost * H2_PER_NH3 * 1000;
    // Break even electricity price for ammonia, cost is linear in electricity price
    const a0 = lcoa({ ...h2, electricityPrice: 0 }, nh3).lcoa;
    const a1 = lcoa({ ...h2, electricityPrice: 100 }, nh3).lcoa;
    const slope = (a1 - a0) / 100;
    return {
      unit: 'EUR/t',
      green: a.lcoa,
      grey: greyNh3,
      greyLabel: 'Same loop on SMR H₂',
      breakEven: (greyNh3 - a0) / slope,
      output: `${eur(a.tonnesPerYear, 0)} t NH₃ per year`,
      segments: [
        { key: 'Hydrogen', v: a.breakdown.hydrogen },
        { key: 'Synthesis CAPEX', v: a.breakdown.synthesisCapex },
        { key: 'Synthesis O&M', v: a.breakdown.synthesisOm },
        { key: 'ASU and loop power', v: a.breakdown.power },
      ],
      greySegments: [
        { key: 'SMR hydrogen', v: g.cost * H2_PER_NH3 * 1000 },
        { key: 'Synthesis', v: a.breakdown.synthesisCapex + a.breakdown.synthesisOm + a.breakdown.power },
      ],
      sec: h.sec,
      capexTotal: h.capexTotal + nh3.hbCapexPerTpa * a.tonnesPerYear,
      cost: (i: H2Inputs) => lcoa(i, nh3).lcoa,
    };
  }, [valid, h2, grey, nh3, product]);

  const sweep = useMemo(() => {
    if (!res) return [];
    const max = Math.max(150, Math.ceil((Math.max(h2.electricityPrice, res.breakEven) * 1.25) / 10) * 10);
    const pts = [];
    for (let p = 0; p <= max; p += max / 60) pts.push({ price: +p.toFixed(2), green: res.cost({ ...h2, electricityPrice: p }), grey: res.grey });
    return pts;
  }, [res, h2]);

  const tor = useMemo(() => {
    if (!res) return [];
    const base = res.green;
    if (product === 'h2') return tornado(h2).map((t) => ({ label: t.label, low: t.low, high: t.high }));
    // Same one at a time scheme on the ammonia cost
    return tornado(h2)
      .map((t) => {
        const lo = res.cost({ ...h2, [t.key]: Math.min(t.key === 'capacityFactor' || t.key === 'efficiencyLHV' ? 0.99 : Infinity, h2[t.key] * 0.8) });
        const hi = res.cost({ ...h2, [t.key]: Math.min(t.key === 'capacityFactor' || t.key === 'efficiencyLHV' ? 0.99 : Infinity, h2[t.key] * 1.2) });
        return { label: t.label, low: lo - base, high: hi - base, swing: Math.abs(hi - lo) };
      })
      .sort((a, b) => b.swing - a.swing);
  }, [res, h2, product]);

  // CO2 price at which grey hydrogen costs as much as the current green case
  const co2Parity = useMemo(() => {
    if (!res) return NaN;
    const greenH2 = lcoh(h2).lcoh;
    const g = greyH2({ ...grey, co2Price: 0 });
    return ((greenH2 - g.cost) / 9) * 1000;
  }, [res, h2, grey]);

  const total = res ? res.segments.reduce((a, b) => a + b.v, 0) : 0;
  const gap = res ? res.green - res.grey : 0;
  const dp = product === 'h2' ? 2 : 0;

  // Publish a compact summary for the assistant and the lab report
  useEffect(() => {
    if (!res) return;
    setModuleNote(
      'process',
      [
        `${product === 'h2' ? 'Green hydrogen (PEM/alkaline electrolysis)' : 'Green ammonia (electrolysis plus Haber-Bosch)'} levelized cost ${eur(res.green, dp)} ${res.unit}`,
        `Grey benchmark ${eur(res.grey, dp)} ${res.unit} (gas ${grey.gasPrice} EUR/MWh, CO2 ${grey.co2Price} EUR/t)`,
        res.breakEven < 0 ? `No break even electricity price, fixed costs alone exceed grey (CO2 parity at ${eur(co2Parity, 0)} EUR/t)` : `Break even electricity price ${eur(res.breakEven, 1)} EUR/MWh`,
        `Inputs electricity ${h2.electricityPrice} EUR/MWh, capacity factor ${(h2.capacityFactor * 100).toFixed(0)} %, efficiency ${(h2.efficiencyLHV * 100).toFixed(0)} % LHV, CAPEX ${h2.capexPerKw} EUR/kW, WACC ${(h2.wacc * 100).toFixed(1)} %, lifetime ${h2.lifetime} a, size ${h2.sizeMw} MW`,
        `Cost shares ${res.segments.map((s) => `${s.key} ${((s.v / total) * 100).toFixed(0)} %`).join(', ')}`,
        `Largest sensitivity ${tor[0]?.label ?? 'n/a'}`,
      ].join('\n'),
    );
  }, [res, product, grey, h2, total, tor, dp, co2Parity, setModuleNote]);

  const exportCsv = () => {
    if (!res) return;
    const rows = [
      ['parameter', 'value', 'unit'],
      ['product', product === 'h2' ? 'hydrogen' : 'ammonia', ''],
      ...Object.entries(h2).map(([k, v]) => [k, String(v), '']),
      ...Object.entries(grey).map(([k, v]) => [k, String(v), '']),
      ...(product === 'nh3' ? Object.entries(nh3).map(([k, v]) => [k, String(v), '']) : []),
      ['levelized_cost', res.green.toFixed(4), res.unit],
      ['grey_benchmark', res.grey.toFixed(4), res.unit],
      ['break_even_electricity', res.breakEven.toFixed(3), 'EUR/MWh'],
      ...res.segments.map((s) => [`share_${s.key.toLowerCase().replace(/\W+/g, '_')}`, s.v.toFixed(4), res.unit]),
      [],
      ['electricity_price_EUR_per_MWh', `green_${res.unit}`, `grey_${res.unit}`],
      ...sweep.map((p) => [String(p.price), p.green.toFixed(4), p.grey.toFixed(4)]),
    ];
    downloadBlob(rows.map((r) => r.join(',')).join('\n'), `process-${product}-scenario.csv`, 'text/csv');
  };

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-3 overflow-auto p-3 lg:grid-cols-[300px_minmax(0,1fr)] lg:overflow-hidden">
      {/* Inputs */}
      <Panel
        title="Scenario"
        bodyClass="overflow-y-auto"
        className="lg:min-h-0"
        actions={
          <Button size="sm" variant="ghost" icon={<RotateCcw size={12} />} onClick={() => setSc({ ...DEFAULT, product })} title="Reset inputs to the reference case">
            Reset
          </Button>
        }
      >
        <div className="border-b border-line p-3">
          <Tabs<Product>
            value={product}
            onChange={(p) => setSc((s) => ({ ...s, product: p }))}
            items={[
              { id: 'h2', label: 'Green hydrogen' },
              { id: 'nh3', label: 'Green ammonia' },
            ]}
            className="w-full [&>button]:flex-1 [&>button]:justify-center"
          />
        </div>
        <Group title="Power">
          <Slider label="Electricity price" value={h2.electricityPrice} min={0} max={200} step={1} unit="EUR/MWh" onChange={setH2('electricityPrice')} />
          <Slider label="Capacity factor" value={h2.capacityFactor} min={5} max={98} step={1} unit="%" scale={100} onChange={setH2('capacityFactor')} hint="Full load hours divided by 8760" />
        </Group>
        <Group title="Electrolyser">
          <Slider label="System efficiency" value={h2.efficiencyLHV} min={40} max={85} step={1} unit="% LHV" scale={100} onChange={setH2('efficiencyLHV')} />
          <Slider label="CAPEX" value={h2.capexPerKw} min={300} max={3500} step={50} unit="EUR/kW" onChange={setH2('capexPerKw')} />
          <Slider label="Fixed O&M" value={h2.fixedOmPct} min={0} max={8} step={0.5} unit="% CAPEX" onChange={setH2('fixedOmPct')} />
          <Slider label="Stack replacement" value={h2.stackReplacementPct} min={0} max={50} step={1} unit="% CAPEX" onChange={setH2('stackReplacementPct')} />
          <Slider label="Plant size" value={h2.sizeMw} min={1} max={1000} step={1} unit="MW" onChange={setH2('sizeMw')} />
        </Group>
        <Group title="Finance">
          <Slider label="WACC" value={h2.wacc} min={0} max={15} step={0.5} unit="%" scale={100} onChange={setH2('wacc')} />
          <Slider label="Lifetime" value={h2.lifetime} min={5} max={35} step={1} unit="years" onChange={setH2('lifetime')} />
        </Group>
        {product === 'nh3' && (
          <Group title="Haber-Bosch loop">
            <Slider label="Synthesis CAPEX" value={nh3.hbCapexPerTpa} min={300} max={2000} step={25} unit="EUR/(t/a)" onChange={setNh3('hbCapexPerTpa')} hint="ASU, compression and synthesis loop per tonne of annual NH₃ capacity" />
            <Slider label="Loop power demand" value={nh3.hbPowerMwhPerT} min={0.3} max={1.2} step={0.01} unit="MWh/t" onChange={setNh3('hbPowerMwhPerT')} />
            <Slider label="Synthesis O&M" value={nh3.hbOmPct} min={0} max={6} step={0.5} unit="% CAPEX" onChange={setNh3('hbOmPct')} />
          </Group>
        )}
        <Group title="Grey benchmark">
          <Slider label="Natural gas" value={grey.gasPrice} min={5} max={150} step={1} unit="EUR/MWh" onChange={setGrey('gasPrice')} />
          <Slider label="CO₂ price" value={grey.co2Price} min={0} max={300} step={5} unit="EUR/t" onChange={setGrey('co2Price')} hint="EU ETS allowance price" />
        </Group>
      </Panel>

      {/* Results */}
      <div className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto">
        {!res ? (
          <Panel title="Results">
            <p className="text-muted">Efficiency, capacity factor and plant size must be above zero, lifetime at least one year.</p>
          </Panel>
        ) : (
          <>
            <div className="grid shrink-0 grid-cols-2 gap-3 xl:grid-cols-4">
              <Tile label={product === 'h2' ? 'Levelized cost of hydrogen' : 'Levelized cost of ammonia'} value={eur(res.green, dp)} unit={res.unit} tone="accent" sub={`${eur(res.sec, 1)} kWh per kg H₂`} />
              <Tile label="Grey benchmark" value={eur(res.grey, dp)} unit={res.unit} sub={res.greyLabel} />
              <Tile
                label={gap > 0 ? 'Green premium' : 'Green advantage'}
                value={`${gap > 0 ? '+' : '−'}${eur(Math.abs(gap), dp)}`}
                unit={res.unit}
                tone={gap > 0 ? 'warn' : 'ok'}
                sub={`${eur((Math.abs(gap) / res.grey) * 100, 0)} % ${gap > 0 ? 'above' : 'below'} grey`}
              />
              <Tile
                label="Break even electricity"
                value={res.breakEven < 0 ? 'none' : eur(res.breakEven, 1)}
                unit={res.breakEven < 0 ? '' : 'EUR/MWh'}
                tone={res.breakEven < 0 ? 'warn' : undefined}
                sub={res.breakEven < 0 ? `Fixed costs exceed grey. Parity at CO₂ ${eur(co2Parity, 0)} EUR/t` : res.output}
              />
            </div>

            <div className="grid shrink-0 grid-cols-1 gap-3 2xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <Panel
                title="Cost versus electricity price"
                actions={
                  <Button size="sm" variant="ghost" icon={<Download size={12} />} onClick={exportCsv}>
                    CSV
                  </Button>
                }
              >
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={sweep} margin={{ top: 8, right: 16, bottom: 20, left: 4 }}>
                      <CartesianGrid stroke="var(--c-grid)" />
                      <XAxis dataKey="price" type="number" domain={[0, 'dataMax']} tick={{ fill: 'var(--c-muted)', fontSize: 11 }} stroke="var(--c-border-strong)" label={{ value: 'Electricity price (EUR/MWh)', position: 'insideBottom', offset: -10, fill: 'var(--c-faint)', fontSize: 11 }} />
                      <YAxis tick={{ fill: 'var(--c-muted)', fontSize: 11 }} stroke="var(--c-border-strong)" width={54} tickFormatter={(v: number) => eur(v, product === 'h2' ? 1 : 0)} label={{ value: res.unit, angle: -90, position: 'insideLeft', fill: 'var(--c-faint)', fontSize: 11, dx: 8, dy: 20 }} />
                      <Tooltip
                        isAnimationActive={false}
                        cursor={{ stroke: 'var(--c-border-strong)' }}
                        content={({ active, payload }) => {
                          const p = payload?.[0]?.payload as { price: number; green: number; grey: number } | undefined;
                          if (!active || !p) return null;
                          return (
                            <div className={tipBox}>
                              <div className="text-muted">{eur(p.price, 1)} EUR/MWh</div>
                              <div className="flex items-center gap-1.5"><i className="inline-block h-0.5 w-3 bg-accent" />green {eur(p.green, dp)}</div>
                              <div className="flex items-center gap-1.5"><i className="inline-block h-0.5 w-3 bg-muted" />grey {eur(p.grey, dp)}</div>
                            </div>
                          );
                        }}
                      />
                      <Legend verticalAlign="top" height={24} iconType="plainline" wrapperStyle={{ fontSize: 11, color: 'var(--c-muted)' }} />
                      <Line name="Green" dataKey="green" stroke="var(--c-accent)" strokeWidth={2} dot={false} isAnimationActive={false} />
                      <Line name="Grey benchmark" dataKey="grey" stroke="var(--c-muted)" strokeDasharray="5 4" strokeWidth={2} dot={false} isAnimationActive={false} />
                      <ReferenceLine x={h2.electricityPrice} stroke="var(--c-border-strong)" label={{ value: 'current', fill: 'var(--c-faint)', fontSize: 10, position: 'insideTopLeft' }} />
                      {res.breakEven >= 0 && <ReferenceDot x={res.breakEven} y={res.grey} r={5} fill="var(--c-warn)" stroke="var(--c-panel)" strokeWidth={2} label={{ value: `break even ${eur(res.breakEven, 0)}`, position: 'top', fill: 'var(--c-warn)', fontSize: 11 }} />}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </Panel>

              <Panel title="Cost structure" actions={<Badge>{res.unit}</Badge>}>
                <div className="space-y-4">
                  {[
                    { name: 'Green', segs: res.segments, tot: total },
                    { name: 'Grey', segs: res.greySegments, tot: res.grey },
                  ].map((row) => (
                    <div key={row.name}>
                      <div className="mb-1 flex justify-between text-[12px]">
                        <span className="text-muted">{row.name}</span>
                        <span className="tabular font-mono">{eur(row.tot, dp)}</span>
                      </div>
                      {/* width relative to the larger of both totals so the bars compare */}
                      <div className="flex h-3 gap-[2px] overflow-hidden rounded" style={{ width: `${(row.tot / Math.max(total, res.grey)) * 100}%` }}>
                        {row.segs.map((s, i) => (
                          <div key={s.key} title={`${s.key} ${eur(s.v, dp)} ${res.unit}`} style={{ flexGrow: Math.max(s.v, 0), background: row.name === 'Grey' ? `color-mix(in srgb, var(--c-muted) ${80 - i * 22}%, transparent)` : SEG_COLORS[i] }} />
                        ))}
                      </div>
                      <ul className="mt-2 space-y-0.5 text-[12px]">
                        {row.segs.map((s, i) => (
                          <li key={s.key} className="flex items-center justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-1.5 text-muted">
                              <i className="inline-block h-2 w-2 shrink-0 rounded-sm" style={{ background: row.name === 'Grey' ? `color-mix(in srgb, var(--c-muted) ${80 - i * 22}%, transparent)` : SEG_COLORS[i] }} />
                              <span className="truncate">{s.key}</span>
                            </span>
                            <span className="tabular font-mono">
                              {eur(s.v, dp)} <span className="text-faint">{((s.v / row.tot) * 100).toFixed(0)} %</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </Panel>
            </div>

            <div className="grid shrink-0 grid-cols-1 gap-3 2xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <Panel title="Sensitivity, each input ±20 %">
                <div className="h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={tor} layout="vertical" stackOffset="sign" margin={{ top: 4, right: 16, bottom: 18, left: 8 }} barCategoryGap={6}>
                      <CartesianGrid stroke="var(--c-grid)" horizontal={false} />
                      <XAxis type="number" tick={{ fill: 'var(--c-muted)', fontSize: 11 }} stroke="var(--c-border-strong)" tickFormatter={(v: number) => `${v > 0 ? '+' : ''}${eur(v, product === 'h2' ? 2 : 0)}`} label={{ value: `Change in cost (${res.unit})`, position: 'insideBottom', offset: -8, fill: 'var(--c-faint)', fontSize: 11 }} />
                      <YAxis type="category" dataKey="label" width={118} tick={{ fill: 'var(--c-muted)', fontSize: 11 }} stroke="var(--c-border-strong)" />
                      <Tooltip
                        isAnimationActive={false}
                        cursor={{ fill: 'var(--c-hover)' }}
                        content={({ active, payload }) => {
                          const p = payload?.[0]?.payload as { label: string; low: number; high: number } | undefined;
                          if (!active || !p) return null;
                          return (
                            <div className={tipBox}>
                              <div className="text-muted">{p.label}</div>
                              <div>−20 % → {p.low > 0 ? '+' : ''}{eur(p.low, dp)}</div>
                              <div>+20 % → {p.high > 0 ? '+' : ''}{eur(p.high, dp)}</div>
                            </div>
                          );
                        }}
                      />
                      <Legend verticalAlign="top" height={22} iconType="square" wrapperStyle={{ fontSize: 11, color: 'var(--c-muted)' }} />
                      <ReferenceLine x={0} stroke="var(--c-border-strong)" />
                      <Bar name="Input −20 %" dataKey="low" stackId="s" fill="var(--c-accent-2)" radius={2} isAnimationActive={false} />
                      <Bar name="Input +20 %" dataKey="high" stackId="s" fill="var(--c-accent)" radius={2} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>

              <Panel title="Method" actions={<CopyButton text={JSON.stringify(sc, null, 2)} label="Scenario JSON" />}>
                <div className="space-y-2 text-[12px] leading-relaxed text-muted">
                  <p>
                    Levelized cost uses annualised CAPEX with the capital recovery factor <span className="font-mono text-fg">CRF = r(1+r)ⁿ / ((1+r)ⁿ − 1)</span>, fixed O&amp;M as a share of CAPEX and one stack replacement at mid life, discounted to today.
                  </p>
                  <p>
                    Specific energy is <span className="font-mono text-fg">33.33 kWh/kg ÷ η</span> on the lower heating value. Output is plant size × 8760 h × capacity factor ÷ specific energy.
                  </p>
                  {product === 'nh3' && (
                    <p>
                      Ammonia needs <span className="font-mono text-fg">{eur(H2_PER_NH3 * 1000, 1)} kg H₂ per t NH₃</span> from 3 H₂ + N₂ → 2 NH₃. The grey case runs the same loop on SMR hydrogen.
                    </p>
                  )}
                  <p>Grey hydrogen assumes 0.045 MWh gas and 9 kg CO₂ per kg H₂ plus 0.25 EUR/kg other costs. Real terms, no subsidies, no grid fees or taxes.</p>
                  <p className="text-faint">Screening model for teaching and early stage comparisons, not an investment appraisal.</p>
                </div>
              </Panel>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
