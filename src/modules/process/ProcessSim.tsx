import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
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
import { PROCESS } from '../../lib/workspace';
import { AXIS, Button, ChartTip, Fact, Menu, Note, Page, Section, Segmented, axisLabel, cx, downloadBlob } from '../../components/ui';
import { useApp } from '../../store/app';

type Product = 'h2' | 'nh3';
interface Scenario {
  product: Product;
  h2: H2Inputs;
  grey: GreyInputs;
  nh3: NH3Inputs;
}

const DEFAULT: Scenario = { product: 'h2', h2: H2_DEFAULTS, grey: GREY_DEFAULTS, nh3: NH3_DEFAULTS };

function loadScenario(): Scenario {
  try {
    const raw = localStorage.getItem(PROCESS);
    if (!raw) return DEFAULT;
    const s = JSON.parse(raw) as Partial<Scenario>;
    return { product: s.product === 'nh3' ? 'nh3' : 'h2', h2: { ...H2_DEFAULTS, ...s.h2 }, grey: { ...GREY_DEFAULTS, ...s.grey }, nh3: { ...NH3_DEFAULTS, ...s.nh3 } };
  } catch {
    return DEFAULT;
  }
}

const eur = (v: number, d = 2) => (Number.isFinite(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : 'n/a');

/** Slider plus exact numeric entry. `scale` maps stored values to display units (0.64 shows as 64 %). */
function Assumption({ label, value, min, max, step, unit, scale = 1, onChange, hint }: { label: string; value: number; min: number; max: number; step: number; unit: string; scale?: number; onChange: (v: number) => void; hint?: string }) {
  const shown = +(value * scale).toFixed(6);
  const onTrack = Math.min(max, Math.max(min, shown));
  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0">{label}{hint && <span className="block text-xs text-muted">{hint}</span>}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          <input
            type="number"
            aria-label={`${label} in ${unit}`}
            value={shown}
            step={step}
            min={0}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v >= 0) onChange(v / scale);
            }}
            className="h-7 w-16 rounded border border-control bg-panel px-1.5 text-right"
          />
          <span className="w-[74px] text-sm text-muted">{unit}</span>
        </span>
      </div>
      <input type="range" min={min} max={max} step={step} value={onTrack} style={{ '--fill': `${((onTrack - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => onChange(Number(e.target.value) / scale)} aria-label={`${label} slider`} />
    </div>
  );
}

const SEG_COLORS = ['var(--c-s1)', 'var(--c-s2)', 'var(--c-s3)', 'var(--c-s4)', 'var(--c-s5)'];
const greyShade = (i: number) => `color-mix(in srgb, var(--c-neutral) ${100 - i * 28}%, var(--c-panel))`;
const signed = (v: number, d: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${eur(Math.abs(v), d)}`;

export default function ProcessSim() {
  const [sc, setSc] = useState<Scenario>(loadScenario);
  const setModuleNote = useApp((s) => s.setModuleNote);
  const { product, h2, grey, nh3 } = sc;
  const setH2 = (k: keyof H2Inputs) => (v: number) => setSc((s) => ({ ...s, h2: { ...s.h2, [k]: v } }));
  const setGrey = (k: keyof GreyInputs) => (v: number) => setSc((s) => ({ ...s, grey: { ...s.grey, [k]: v } }));
  const setNh3 = (k: keyof NH3Inputs) => (v: number) => setSc((s) => ({ ...s, nh3: { ...s.nh3, [k]: v } }));

  useEffect(() => {
    try {
      localStorage.setItem(PROCESS, JSON.stringify(sc));
    } catch {
      /* storage unavailable, scenario stays in memory */
    }
  }, [sc]);

  const valid = h2.efficiencyLHV > 0 && h2.efficiencyLHV <= 1 && h2.capacityFactor <= 1 && h2.capacityFactor > 0 && h2.sizeMw > 0 && h2.lifetime >= 1;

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
                breakEven: beH2,
        output: `${eur(h.annualTonnes, 0)} t H₂ per year`,
        segments: [
          { key: 'Electricity', v: h.breakdown.electricity },
          { key: 'Electrolyser', v: h.breakdown.capex },
          { key: 'Upkeep', v: h.breakdown.om },
          { key: 'New stack', v: h.breakdown.stack },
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
            breakEven: (greyNh3 - a0) / slope,
      output: `${eur(a.tonnesPerYear, 0)} t NH₃ per year`,
      segments: [
        { key: 'Hydrogen', v: a.breakdown.hydrogen },
        { key: 'Synthesis plant', v: a.breakdown.synthesisCapex },
        { key: 'Synthesis upkeep', v: a.breakdown.synthesisOm },
        { key: 'Synthesis electricity', v: a.breakdown.power },
      ],
      greySegments: [
        { key: 'Hydrogen from gas', v: g.cost * H2_PER_NH3 * 1000 },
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

  // Publish a compact summary for the report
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

  const name = product === 'h2' ? 'hydrogen' : 'ammonia';
  const parity = Number.isFinite(co2Parity) && co2Parity > 0 ? `a CO₂ price of ${eur(co2Parity, 0)} EUR/t` : null;

  return (
    <Page
      title="Process cost"
      meta="What green hydrogen and ammonia cost, and when they beat the fossil route"
      actions={
        <>
          <Segmented<Product> label="Product" value={product} onChange={(p) => setSc((s) => ({ ...s, product: p }))} items={[{ id: 'h2', label: 'Hydrogen' }, { id: 'nh3', label: 'Ammonia' }]} />
          <Menu label="Export" icon={<Download size={16} />} items={[
            { label: 'Results and curve', hint: 'CSV', onSelect: exportCsv, disabled: !res },
            { label: 'Assumptions', hint: 'JSON', onSelect: () => downloadBlob(JSON.stringify(sc, null, 2), `process-${product}-scenario.json`, 'application/json') },
          ]} />
        </>
      }
    >
      <div className="grid min-h-full lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-10 px-4 py-6 md:px-6">
          {!res ? (
            <Note tone="warn">This cannot be calculated. Efficiency and running time must lie between 0 and 100 %, the plant size above zero and the lifetime at one year or more.</Note>
          ) : (
            <>
              <div aria-live="polite">
                <p className="max-w-3xl text-2xl font-semibold tracking-tight text-balance">
                  Green {name} costs {eur(res.green, dp)} {res.unit}, {gap > 0 ? `${eur((gap / res.grey) * 100, 0)} % more` : `${eur((-gap / res.grey) * 100, 0)} % less`} than the fossil route.
                </p>
                <p className="mt-2 max-w-3xl text-lg text-muted">
                  {res.breakEven >= 0
                    ? `It breaks even once electricity costs ${eur(res.breakEven, 1)} EUR/MWh. You assume ${eur(h2.electricityPrice, 0)}.`
                    : `Even free electricity would not close the gap, because the plant alone costs more.${parity ? ` It would take ${parity}.` : ''}`}
                </p>
              </div>

              <Section title="Where the money goes" hint={`${res.unit}, both bars on the same scale`}>
                <div className="space-y-6">
                  {[
                    { name: `Green ${name}`, segs: res.segments, tot: total, color: (i: number) => SEG_COLORS[i] },
                    { name: 'Fossil route', segs: res.greySegments, tot: res.grey, color: greyShade },
                  ].map((row) => (
                    <div key={row.name}>
                      <div className="flex items-baseline justify-between"><span className="font-medium">{row.name}</span><span className="font-semibold">{eur(row.tot, dp)}</span></div>
                      <div className="my-2 flex h-7 gap-0.5" style={{ width: `${(row.tot / Math.max(total, res.grey)) * 100}%` }}>
                        {row.segs.map((s, i) => <div key={s.key} title={`${s.key} ${eur(s.v, dp)} ${res.unit}`} className="min-w-px first:rounded-l-sm last:rounded-r-sm" style={{ flexGrow: Math.max(s.v, 0), flexBasis: 0, background: row.color(i) }} />)}
                      </div>
                      <ul className="flex flex-wrap gap-x-6 gap-y-1">
                        {row.segs.map((s, i) => (
                          <li key={s.key} className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-xs" style={{ background: row.color(i) }} /><span className="text-muted">{s.key}</span><span className="font-medium">{eur(s.v, dp)}</span></li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </Section>

              <div className="grid gap-x-10 gap-y-10 2xl:grid-cols-2">
                <Section title="How the electricity price moves it">
                  <Legend items={[['var(--c-s1)', `Green ${name}`], ['var(--c-neutral)', 'Fossil route']]} />
                  <div className="h-72" role="img" aria-label={`Cost of green ${name} against electricity price, compared with a constant fossil cost of ${eur(res.grey, dp)} ${res.unit}`}>
                    <ResponsiveContainer>
                      <ComposedChart data={sweep} margin={{ top: 22, right: 16, bottom: 22, left: 0 }}>
                        <CartesianGrid stroke="var(--c-grid)" vertical={false} />
                        <XAxis {...AXIS} dataKey="price" type="number" domain={[0, 'dataMax']} label={{ ...axisLabel('Electricity price (EUR/MWh)'), position: 'insideBottom', offset: -14 }} />
                        <YAxis {...AXIS} width={56} tickFormatter={(v: number) => eur(v, product === 'h2' ? 1 : 0)} />
                        <Tooltip isAnimationActive={false} cursor={{ stroke: 'var(--c-control)' }} content={({ active, payload }) => {
                          const p = payload?.[0]?.payload as { price: number; green: number; grey: number } | undefined;
                          return active && p ? <ChartTip title={`${eur(p.price, 1)} EUR/MWh`} rows={[{ color: 'var(--c-s1)', label: 'Green', value: eur(p.green, dp) }, { color: 'var(--c-neutral)', label: 'Fossil', value: eur(p.grey, dp) }]} /> : null;
                        }} />
                        <ReferenceLine x={h2.electricityPrice} stroke="var(--c-control)" label={{ value: 'your price', fill: 'var(--c-muted)', fontSize: 12, position: 'top' }} />
                        <Line dataKey="grey" stroke="var(--c-neutral)" strokeWidth={2} dot={false} activeDot={false} isAnimationActive={false} />
                        <Line dataKey="green" stroke="var(--c-s1)" strokeWidth={2} dot={false} isAnimationActive={false} />
                        {res.breakEven >= 0 && <ReferenceDot x={res.breakEven} y={res.grey} r={5} fill="var(--c-accent)" stroke="var(--c-panel)" strokeWidth={2} label={{ value: `break even ${eur(res.breakEven, 0)}`, position: 'bottom', offset: 10, fill: 'var(--c-text)', fontSize: 12 }} />}
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </Section>
                <Section title="What matters most" hint={`Change in ${res.unit} when one assumption moves by 20 %`}>
                  <Legend items={[['var(--c-s1)', '20 % lower'], ['var(--c-s2)', '20 % higher']]} />
                  <div className="h-64" role="img" aria-label={`Sensitivity chart. The largest influence is ${tor[0]?.label}.`}>
                    <ResponsiveContainer>
                      <BarChart data={tor} layout="vertical" stackOffset="sign" margin={{ top: 4, right: 16, bottom: 4, left: 0 }} barCategoryGap={8}>
                        <CartesianGrid stroke="var(--c-grid)" horizontal={false} />
                        <XAxis {...AXIS} type="number" tickFormatter={(v: number) => signed(v, dp)} />
                        <YAxis {...AXIS} type="category" dataKey="label" width={118} axisLine={false} />
                        <Tooltip isAnimationActive={false} cursor={{ fill: 'var(--c-hover)' }} content={({ active, payload }) => {
                          const p = payload?.[0]?.payload as { label: string; low: number; high: number } | undefined;
                          return active && p ? <ChartTip title={p.label} rows={[{ color: 'var(--c-s1)', label: '20 % lower', value: signed(p.low, dp) }, { color: 'var(--c-s2)', label: '20 % higher', value: signed(p.high, dp) }]} /> : null;
                        }} />
                        <Bar dataKey="low" stackId="s" fill="var(--c-s1)" barSize={14} isAnimationActive={false} />
                        <Bar dataKey="high" stackId="s" fill="var(--c-s2)" barSize={14} isAnimationActive={false} />
                        <ReferenceLine x={0} stroke="var(--c-control)" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Section>
              </div>

              <div className="grid gap-x-10 gap-y-8 2xl:grid-cols-2">
                <Section title="Plant">
                  <dl>
                    <Fact label="Output" value={res.output} />
                    <Fact label="Investment" value={eur(res.capexTotal / 1e6, 0)} unit="million EUR" />
                    <Fact label="Electricity for hydrogen" value={eur(res.sec, 1)} unit="kWh/kg" />
                  </dl>
                </Section>
                <Section title="How this is calculated">
                  <div className="max-w-prose space-y-2 text-muted">
                    <p>The investment is spread over the lifetime with the capital recovery factor r(1+r)ⁿ / ((1+r)ⁿ − 1). Upkeep is a share of the investment. The stack is replaced once at half the lifetime and discounted to today.</p>
                    <p>The energy demand is 33.33 kWh/kg divided by the efficiency, based on the lower heating value.</p>
                    {product === 'nh3' && <p>One tonne of ammonia needs {eur(H2_PER_NH3 * 1000, 1)} kg of hydrogen. The fossil route feeds the same synthesis loop with hydrogen from natural gas.</p>}
                    <p>Fossil hydrogen assumes 0.045 MWh of gas and 9 kg of CO₂ per kilogram plus 0.25 EUR/kg of other costs. No subsidies, grid fees or taxes are included. This is a screening model for learning and first comparisons and does not replace an investment appraisal.</p>
                  </div>
                </Section>
              </div>
            </>
          )}
        </div>

        <aside className="space-y-6 border-t border-line px-4 py-5 md:px-6 lg:border-t-0 lg:border-l lg:px-5">
          <Section title="Assumptions" actions={<Button size="sm" variant="ghost" onClick={() => setSc({ ...DEFAULT, product })}>Reset</Button>}>
            <Group title="Electricity" first>
              <Assumption label="Price" value={h2.electricityPrice} min={0} max={200} step={1} unit="EUR/MWh" onChange={setH2('electricityPrice')} />
              <Assumption label="Running time" hint="Share of the year at full load" value={h2.capacityFactor} min={5} max={98} step={1} unit="%" scale={100} onChange={setH2('capacityFactor')} />
            </Group>
            <Group title="Electrolyser">
              <Assumption label="Efficiency" value={h2.efficiencyLHV} min={40} max={85} step={1} unit="% LHV" scale={100} onChange={setH2('efficiencyLHV')} />
              <Assumption label="Investment" value={h2.capexPerKw} min={300} max={3500} step={50} unit="EUR/kW" onChange={setH2('capexPerKw')} />
              <Assumption label="Plant size" value={h2.sizeMw} min={1} max={1000} step={1} unit="MW" onChange={setH2('sizeMw')} />
              <Assumption label="Upkeep per year" value={h2.fixedOmPct} min={0} max={8} step={0.5} unit="% of invest" onChange={setH2('fixedOmPct')} />
              <Assumption label="New stack" value={h2.stackReplacementPct} min={0} max={50} step={1} unit="% of invest" onChange={setH2('stackReplacementPct')} />
            </Group>
            <Group title="Financing">
              <Assumption label="Cost of capital (WACC)" value={h2.wacc} min={0} max={15} step={0.5} unit="%" scale={100} onChange={setH2('wacc')} />
              <Assumption label="Lifetime" value={h2.lifetime} min={5} max={35} step={1} unit="years" onChange={setH2('lifetime')} />
            </Group>
            {product === 'nh3' && (
              <Group title="Ammonia synthesis">
                <Assumption label="Investment" value={nh3.hbCapexPerTpa} min={300} max={2000} step={25} unit="EUR/(t/a)" onChange={setNh3('hbCapexPerTpa')} />
                <Assumption label="Electricity demand" value={nh3.hbPowerMwhPerT} min={0.3} max={1.2} step={0.01} unit="MWh/t" onChange={setNh3('hbPowerMwhPerT')} />
                <Assumption label="Upkeep per year" value={nh3.hbOmPct} min={0} max={6} step={0.5} unit="% of invest" onChange={setNh3('hbOmPct')} />
              </Group>
            )}
            <Group title="Fossil route">
              <Assumption label="Natural gas" value={grey.gasPrice} min={5} max={150} step={1} unit="EUR/MWh" onChange={setGrey('gasPrice')} />
              <Assumption label="CO₂ price" hint="EU emissions trading" value={grey.co2Price} min={0} max={300} step={5} unit="EUR/t" onChange={setGrey('co2Price')} />
            </Group>
          </Section>
        </aside>
      </div>
    </Page>
  );
}

const Group = ({ title, first, children }: { title: string; first?: boolean; children: ReactNode }) => (
  <div className={cx('pt-3 pb-2', !first && 'border-t border-line')}><h3 className="font-semibold">{title}</h3>{children}</div>
);
const Legend = ({ items }: { items: [string, string][] }) => (
  <div className="mb-2 flex flex-wrap gap-5 text-sm">{items.map(([c, l]) => <span key={l} className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-xs" style={{ background: c }} />{l}</span>)}</div>
);
