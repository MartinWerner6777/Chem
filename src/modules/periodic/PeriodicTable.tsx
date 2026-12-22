import { useEffect, useMemo, useRef, useState } from 'react';
import { ELEMENTS, type ElementCategory, type ElementData } from '../../data/elements';
import { useApp } from '../../store/app';
import { viridis, textOn } from '../../lib/util/color';
import { shellOccupancy } from '../../lib/chem/electrons';
import { Button, Dialog, Fact, Page, Select, cx } from '../../components/ui';

type Mode = 'category' | 'en' | 'radius' | 'ie' | 'ea' | 'mass' | 'density' | 'mp' | 'bp';

const MODES: { id: Mode; label: string; unit: string; key?: keyof ElementData; log?: boolean }[] = [
  { id: 'category', label: 'Family', unit: '' },
  { id: 'en', label: 'Electronegativity (Pauling)', unit: '', key: 'en' },
  { id: 'radius', label: 'Van der Waals radius', unit: 'pm', key: 'radius' },
  { id: 'ie', label: 'First ionisation energy', unit: 'eV', key: 'ie' },
  { id: 'ea', label: 'Electron affinity', unit: 'eV', key: 'ea' },
  { id: 'mass', label: 'Molar mass', unit: 'g/mol', key: 'mass' },
  { id: 'density', label: 'Density', unit: 'g/cm³', key: 'density', log: true },
  { id: 'mp', label: 'Melting point', unit: 'K', key: 'mp' },
  { id: 'bp', label: 'Boiling point', unit: 'K', key: 'bp' },
];

export const CATEGORY_STYLE: Record<ElementCategory, { label: string; color: string }> = {
  'alkali-metal': { label: 'Alkali metal', color: '#c2562e' },
  'alkaline-earth': { label: 'Alkaline earth', color: '#c08a1e' },
  'transition-metal': { label: 'Transition metal', color: '#2f6db3' },
  'post-transition': { label: 'Post-transition', color: '#5c8a9c' },
  metalloid: { label: 'Metalloid', color: '#6f7f3a' },
  nonmetal: { label: 'Nonmetal', color: '#2d8a63' },
  halogen: { label: 'Halogen', color: '#7a5bb5' },
  'noble-gas': { label: 'Noble gas', color: '#a3407f' },
  lanthanide: { label: 'Lanthanide', color: '#8a6d4f' },
  actinide: { label: 'Actinide', color: '#a65a62' },
  unknown: { label: 'Unknown', color: '#7d8896' },
};

export default function PeriodicTable() {
  const [mode, setMode] = useState<Mode>('category');
  const [selected, setSelected] = useState<ElementData>(ELEMENTS[5]);
  const [hover, setHover] = useState<ElementData | null>(null);
  const [filter, setFilter] = useState<ElementCategory | null>(null);
  const consumeIntent = useApp((s) => s.consumeIntent);
  const intent = useApp((s) => s.intent);
  const sendToStoich = useApp((s) => s.sendToStoich);

  useEffect(() => {
    const i = consumeIntent('element');
    if (i) setSelected(ELEMENTS[i.z - 1]);
  }, [intent, consumeIntent]);

  const def = MODES.find((m) => m.id === mode)!;
  const range = useMemo(() => {
    if (!def.key) return null;
    const vals = ELEMENTS.map((e) => e[def.key!] as number | null).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const tr = (v: number) => (def.log ? Math.log10(Math.max(v, 1e-6)) : v);
    return { min: Math.min(...vals), max: Math.max(...vals), tr };
  }, [def]);

  const cellStyle = (e: ElementData) => {
    if (mode === 'category') {
      const c = CATEGORY_STYLE[e.category].color;
      const dim = filter && filter !== e.category;
      return { background: `color-mix(in srgb, ${c} ${dim ? 5 : 24}%, var(--c-panel))`, borderColor: `color-mix(in srgb, ${c} ${dim ? 15 : 60}%, transparent)`, color: dim ? 'var(--c-muted)' : undefined };
    }
    const v = e[def.key!] as number | null;
    if (typeof v !== 'number' || !range) return { background: 'var(--c-panel)', color: 'var(--c-muted)' };
    const t = (range.tr(v) - range.tr(range.min)) / (range.tr(range.max) - range.tr(range.min) || 1);
    return { background: viridis(t), color: textOn(t), borderColor: 'transparent' };
  };

  const cells = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState(false);
  const focus = hover ?? selected;

  // Arrow keys walk through the table like through a spreadsheet
  const onKey = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    let [col, row] = [selected.col + step[0], selected.row + step[1]];
    while (col > 0 && col < 19 && row > 0 && row < 11) {
      const hit = ELEMENTS.find((x) => x.col === col && x.row === row);
      if (hit) {
        setSelected(hit);
        cells.current?.querySelector<HTMLButtonElement>(`[data-z="${hit.z}"]`)?.focus();
        return;
      }
      col += step[0];
      row += step[1];
    }
  };

  const pick = (e: ElementData) => {
    setSelected(e);
    if (window.innerWidth < 1024) setSheet(true);
  };

  return (
    <Page
      title="Elements"
      actions={
        <label className="flex items-center gap-2">
          <span className="text-muted">Colour by</span>
          <Select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
            {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </Select>
        </label>
      }
    >
      <div className="grid min-h-full lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 px-4 py-5 md:px-6">
          <div className="mb-4 min-h-8">
            {mode === 'category' ? (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {(Object.keys(CATEGORY_STYLE) as ElementCategory[]).filter((c) => c !== 'unknown').map((c) => (
                  <button key={c} type="button" aria-pressed={filter === c} onClick={() => setFilter(filter === c ? null : c)} className={cx('flex min-h-7 items-center gap-1.5 text-sm hover:text-accent', filter === c && 'font-semibold text-accent')}>
                    <span className="h-3 w-3 rounded-xs" style={{ background: CATEGORY_STYLE[c].color }} />{CATEGORY_STYLE[c].label}
                  </button>
                ))}
              </div>
            ) : (
              range && (
                <div className="flex max-w-lg items-center gap-3 text-sm">
                  <span>{fmtVal(range.min)}</span>
                  <div className="h-3 flex-1 rounded-xs" style={{ background: `linear-gradient(90deg, ${Array.from({ length: 10 }, (_, i) => viridis(i / 9)).join(',')})` }} />
                  <span>{fmtVal(range.max)} {def.unit}{def.log && ', logarithmic'}</span>
                </div>
              )
            )}
          </div>
          <div className="-mx-4 overflow-x-auto px-4 pb-2 md:-mx-6 md:px-6">
            <div ref={cells} role="group" aria-label="Periodic table" onKeyDown={onKey} className="grid min-w-[860px] gap-1" style={{ gridTemplateColumns: 'repeat(18, minmax(0, 1fr))', gridTemplateRows: 'repeat(7, auto) 12px repeat(2, auto)' }}>
              {ELEMENTS.map((e) => (
                <button
                  key={e.z}
                  type="button"
                  data-z={e.z}
                  tabIndex={selected.z === e.z ? 0 : -1}
                  onClick={() => pick(e)}
                  onPointerEnter={(ev) => ev.pointerType === 'mouse' && setHover(e)}
                  onPointerLeave={() => setHover(null)}
                  style={{ gridColumn: e.col, gridRow: e.row, ...cellStyle(e) }}
                  className={cx('flex aspect-[1/1.12] flex-col justify-between rounded-sm border px-1 py-0.5 text-left', selected.z === e.z && 'z-1 outline-2 outline-offset-1 outline-accent', hover?.z === e.z && 'border-fg!')}
                  aria-label={`${e.name}, atomic number ${e.z}`}
                  aria-pressed={selected.z === e.z}
                >
                  <span className="text-xs leading-tight">{e.z}</span>
                  <span className="text-lg leading-none font-semibold">{e.symbol}</span>
                  <span className="truncate text-xs leading-tight">{mode === 'category' || !def.key ? e.mass.toFixed(e.stableMassKnown ? 2 : 0) : fmtVal(e[def.key] as number | null)}</span>
                </button>
              ))}
              <div style={{ gridColumn: 3, gridRow: 6 }} className="grid place-items-center text-xs text-muted">57–71</div>
              <div style={{ gridColumn: 3, gridRow: 7 }} className="grid place-items-center text-xs text-muted">89–103</div>
              <div style={{ gridColumn: '4 / 13', gridRow: '1 / 4' }} className="flex flex-col justify-center" aria-live="polite">
                <div className="text-2xl font-semibold tracking-tight">{focus.name}</div>
                <div className="text-lg text-muted">{def.key ? `${def.label} ${fmtVal(focus[def.key] as number | null)} ${def.unit}` : `${CATEGORY_STYLE[focus.category].label}, ${focus.stableMassKnown ? focus.mass : `[${focus.mass}]`} g/mol`}</div>
              </div>
            </div>
          </div>
          <TrendHint mode={mode} />
        </div>
        <aside className="hidden border-l border-line px-6 py-5 lg:block"><ElementDetail e={selected} onStoich={() => sendToStoich(selected.symbol, selected.mass)} /></aside>
      </div>
      {sheet && <Dialog title={selected.name} onClose={() => setSheet(false)} className="max-h-[80dvh]"><ElementDetail e={selected} hideName onStoich={() => sendToStoich(selected.symbol, selected.mass)} /></Dialog>}
    </Page>
  );
}

const TRENDS: Partial<Record<Mode, string>> = {
  en: 'Electronegativity rises across a period as nuclear charge grows and falls down a group as shielding increases. Fluorine has the maximum with 3.98.',
  radius: 'Radii shrink across a period because the effective nuclear charge increases. They grow down a group as new shells are added.',
  ie: 'Noble gases peak and alkali metals sit at the minima. The dips at groups 13 and 16 come from subshell effects.',
  ea: 'Halogens release the most energy when they gain an electron. Noble gases and group 2 have values near zero or below.',
};
const TrendHint = ({ mode }: { mode: Mode }) => (TRENDS[mode] ? <p className="mt-4 max-w-3xl text-lg">{TRENDS[mode]}</p> : null);

function fmtVal(v: number | null) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–';
  if (Math.abs(v) >= 1000) return v.toFixed(0);
  if (Math.abs(v) < 0.01) return v.toExponential(1);
  return Number(v.toPrecision(3)).toString();
}

function ElementDetail({ e, onStoich, hideName }: { e: ElementData; onStoich: () => void; hideName?: boolean }) {
  const shells = shellOccupancy(e.config);
  const some = (v: number | null | undefined, unit?: string) => (v === null || v === undefined ? <span className="font-normal text-muted">not known</span> : <>{v}{unit && <span className="font-normal text-muted"> {unit}</span>}</>);
  return (
    <div>
      {!hideName && <h2 className="text-xl font-semibold">{e.name}</h2>}
      <div className="flex items-center gap-4 py-3">
        <BohrModel shells={shells} symbol={e.symbol} />
        <div><div className="text-muted">Electrons per shell</div><div className="font-medium">{shells.join(', ')}</div><Button size="sm" className="mt-3" onClick={onStoich}>Use in a calculation</Button></div>
      </div>
      <dl>
        <Fact label="Molar mass" value={e.stableMassKnown ? e.mass : `[${e.mass}]`} unit="g/mol" />
        <Fact label="Family" value={CATEGORY_STYLE[e.category].label} />
        <Fact label="Group, period, block" value={`${e.group ?? 'none'}, ${e.period}, ${e.block}`} />
        <Fact label="Configuration" value={e.config} />
        <Fact label="Oxidation states" value={e.ox || some(null)} />
        <Fact label="Electronegativity" value={some(e.en)} />
        <Fact label="Van der Waals radius" value={some(e.radius, 'pm')} />
        <Fact label="First ionisation energy" value={some(e.ie, 'eV')} />
        <Fact label="Electron affinity" value={some(e.ea, 'eV')} />
        <Fact label="Melting point" value={some(e.mp, 'K')} />
        <Fact label="Boiling point" value={some(e.bp, 'K')} />
        <Fact label="Density" value={some(e.density, 'g/cm³')} />
        <Fact label="Normal state" value={e.state || some(null)} />
        <Fact label="Discovered" value={e.year} />
      </dl>
      {!e.stableMassKnown && <p className="mt-2 text-sm text-muted">No stable isotope. The bracket shows the mass number of the longest lived one.</p>}
    </div>
  );
}

function BohrModel({ shells, symbol }: { shells: number[]; symbol: string }) {
  const size = 110;
  const c = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label="Shell diagram" className="shrink-0">
      <circle cx={c} cy={c} r={9} fill="var(--c-accent-soft)" stroke="var(--c-accent)" />
      <text x={c} y={c + 3.5} textAnchor="middle" fontSize="9" fontWeight="600" fill="var(--c-text)">
        {symbol}
      </text>
      {shells.map((n, i) => {
        const r = 14 + (i + 1) * ((c - 16) / Math.max(shells.length, 1));
        return (
          <g key={i}>
            <circle cx={c} cy={c} r={r} fill="none" stroke="var(--c-control)" strokeWidth={0.8} />
            {Array.from({ length: n }, (_, k) => {
              const a = (k / n) * Math.PI * 2 - Math.PI / 2;
              return <circle key={k} cx={c + r * Math.cos(a)} cy={c + r * Math.sin(a)} r={1.7} fill="var(--c-accent)" />;
            })}
          </g>
        );
      })}
    </svg>
  );
}
