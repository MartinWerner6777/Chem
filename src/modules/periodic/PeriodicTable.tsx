import { useEffect, useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import { ELEMENTS, type ElementCategory, type ElementData } from '../../data/elements';
import { useApp } from '../../store/app';
import { viridis, textOn } from '../../lib/util/color';
import { shellOccupancy } from '../../lib/chem/electrons';
import { Button, cx, Panel, Select, Stat } from '../../components/ui';

type Mode = 'category' | 'en' | 'radius' | 'ie' | 'ea' | 'mass' | 'density' | 'mp' | 'bp';

const MODES: { id: Mode; label: string; unit: string; key?: keyof ElementData; log?: boolean }[] = [
  { id: 'category', label: 'Category', unit: '' },
  { id: 'en', label: 'Electronegativity (Pauling)', unit: '', key: 'en' },
  { id: 'radius', label: 'Atomic radius (van der Waals)', unit: 'pm', key: 'radius' },
  { id: 'ie', label: 'First ionization energy', unit: 'eV', key: 'ie' },
  { id: 'ea', label: 'Electron affinity', unit: 'eV', key: 'ea' },
  { id: 'mass', label: 'Atomic mass', unit: 'u', key: 'mass' },
  { id: 'density', label: 'Density', unit: 'g/cm³', key: 'density', log: true },
  { id: 'mp', label: 'Melting point', unit: 'K', key: 'mp' },
  { id: 'bp', label: 'Boiling point', unit: 'K', key: 'bp' },
];

export const CATEGORY_STYLE: Record<ElementCategory, { label: string; color: string }> = {
  'alkali-metal': { label: 'Alkali metal', color: '#f97316' },
  'alkaline-earth': { label: 'Alkaline earth', color: '#eab308' },
  'transition-metal': { label: 'Transition metal', color: '#3b82f6' },
  'post-transition': { label: 'Post-transition', color: '#14b8a6' },
  metalloid: { label: 'Metalloid', color: '#22c55e' },
  nonmetal: { label: 'Nonmetal', color: '#22d3ee' },
  halogen: { label: 'Halogen', color: '#a78bfa' },
  'noble-gas': { label: 'Noble gas', color: '#ec4899' },
  lanthanide: { label: 'Lanthanide', color: '#f472b6' },
  actinide: { label: 'Actinide', color: '#fb7185' },
  unknown: { label: 'Unknown', color: '#64748b' },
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
      return { background: `color-mix(in srgb, ${c} ${dim ? 4 : 16}%, var(--c-panel))`, borderColor: `color-mix(in srgb, ${c} ${dim ? 10 : 45}%, transparent)`, color: dim ? 'var(--c-faint)' : undefined };
    }
    const v = e[def.key!] as number | null;
    if (typeof v !== 'number' || !range) return { background: 'var(--c-panel)', color: 'var(--c-faint)' };
    const t = (range.tr(v) - range.tr(range.min)) / (range.tr(range.max) - range.tr(range.min) || 1);
    return { background: viridis(t), color: textOn(t), borderColor: 'transparent' };
  };

  const focus = hover ?? selected;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-auto p-3 lg:flex-row">
      <Panel
        className="min-w-0 flex-1"
        title="Periodic table"
        actions={
          <Select value={mode} onChange={(e) => setMode(e.target.value as Mode)} aria-label="Colour mode">
            {MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </Select>
        }
      >
        <div className="overflow-x-auto">
          <div className="grid min-w-[760px] gap-[3px]" style={{ gridTemplateColumns: 'repeat(18, minmax(0, 1fr))', gridTemplateRows: 'repeat(7, auto) 10px repeat(2, auto)' }}>
            {ELEMENTS.map((e) => (
              <button
                key={e.z}
                onClick={() => setSelected(e)}
                onMouseEnter={() => setHover(e)}
                onMouseLeave={() => setHover(null)}
                style={{ gridColumn: e.col, gridRow: e.row >= 9 ? e.row : e.row, ...cellStyle(e) }}
                className={cx(
                  'relative flex aspect-square flex-col items-center justify-center rounded-[5px] border text-center transition-[transform,box-shadow] hover:z-10 hover:scale-[1.08]',
                  selected.z === e.z && 'ring-2 ring-accent ring-offset-1 ring-offset-panel',
                )}
                aria-label={`${e.name}, atomic number ${e.z}`}
              >
                <span className="absolute top-[2px] left-[4px] font-mono text-[9px] opacity-70">{e.z}</span>
                <span className="text-[15px] leading-none font-semibold">{e.symbol}</span>
                <span className="mt-[2px] font-mono text-[8.5px] opacity-70">{mode === 'category' || !def.key ? e.mass.toFixed(e.stableMassKnown ? 2 : 0) : fmtVal(e[def.key] as number | null)}</span>
              </button>
            ))}
            <div style={{ gridColumn: 3, gridRow: 6 }} className="flex items-center justify-center rounded-[5px] border border-dashed border-line font-mono text-[9px] text-faint">57–71</div>
            <div style={{ gridColumn: 3, gridRow: 7 }} className="flex items-center justify-center rounded-[5px] border border-dashed border-line font-mono text-[9px] text-faint">89–103</div>
            {/* Legend inside the empty d-block gap */}
            <div style={{ gridColumn: '3 / 13', gridRow: '1 / 4' }} className="flex flex-col justify-center gap-2 px-3">
              <div className="text-[18px] font-semibold tracking-tight">
                {focus.name} <span className="font-mono text-[13px] text-faint">Z {focus.z}</span>
              </div>
              <div className="font-mono text-[11.5px] text-muted">{focus.config}</div>
              {mode === 'category' ? (
                <div className="flex flex-wrap gap-1">
                  {(Object.keys(CATEGORY_STYLE) as ElementCategory[]).map((c) => (
                    <button
                      key={c}
                      onClick={() => setFilter(filter === c ? null : c)}
                      className={cx('flex items-center gap-1 rounded border px-1.5 py-[1px] text-[10.5px]', filter === c ? 'border-line-strong text-fg' : 'border-transparent text-muted hover:text-fg')}
                    >
                      <span className="h-2 w-2 rounded-sm" style={{ background: CATEGORY_STYLE[c].color }} />
                      {CATEGORY_STYLE[c].label}
                    </button>
                  ))}
                </div>
              ) : (
                range && (
                  <div className="flex items-center gap-2 text-[11px] text-muted">
                    <span className="tabular font-mono">{fmtVal(range.min)}</span>
                    <div className="h-2 flex-1 rounded" style={{ background: `linear-gradient(90deg, ${Array.from({ length: 10 }, (_, i) => viridis(i / 9)).join(',')})` }} />
                    <span className="tabular font-mono">{fmtVal(range.max)}</span>
                    <span>{def.unit}</span>
                    {def.log && <span className="text-faint">log scale</span>}
                  </div>
                )
              )}
            </div>
          </div>
        </div>
        {mode !== 'category' && <TrendHint mode={mode} />}
      </Panel>
      <ElementDetail e={selected} onStoich={() => sendToStoich(selected.symbol, selected.mass)} />
    </div>
  );
}

function TrendHint({ mode }: { mode: Mode }) {
  const t: Partial<Record<Mode, string>> = {
    en: 'Electronegativity rises across a period as nuclear charge grows, and falls down a group as shielding increases. Fluorine is the maximum at 3.98.',
    radius: 'Radii shrink across a period because effective nuclear charge increases, and grow down a group as new shells are added.',
    ie: 'Ionization energy mirrors electronegativity. Noble gases peak, alkali metals sit at the minima. Dips at groups 13 and 16 come from subshell effects.',
    ea: 'Halogens release the most energy when gaining an electron. Noble gases and group 2 have near zero or negative values.',
  };
  return t[mode] ? <p className="mt-3 max-w-3xl text-[12px] text-muted">{t[mode]}</p> : null;
}

function fmtVal(v: number | null) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–';
  if (Math.abs(v) >= 1000) return v.toFixed(0);
  if (Math.abs(v) < 0.01) return v.toExponential(1);
  return Number(v.toPrecision(3)).toString();
}

function ElementDetail({ e, onStoich }: { e: ElementData; onStoich: () => void }) {
  const shells = shellOccupancy(e.config);
  return (
    <Panel className="w-full shrink-0 lg:w-[300px]" title={`${e.symbol}  ·  ${e.name}`} actions={<Button size="sm" onClick={onStoich} icon={<Calculator size={12} />}>Stoich</Button>}>
      <div className="flex items-center gap-3 pb-3">
        <BohrModel shells={shells} symbol={e.symbol} />
        <div className="space-y-1 text-[12px]">
          <div className="text-muted">Shells</div>
          <div className="tabular font-mono">{shells.join(' · ')}</div>
          <div className="text-muted">Block · Group · Period</div>
          <div className="tabular font-mono">
            {e.block} · {e.group ?? '–'} · {e.period}
          </div>
        </div>
      </div>
      <Stat label="Atomic number" value={e.z} />
      <Stat label="Atomic mass" value={e.stableMassKnown ? e.mass : `[${e.mass}]`} unit="u" />
      <Stat label="Category" value={CATEGORY_STYLE[e.category].label} mono={false} />
      <Stat label="Electron config." value={e.config} />
      <Stat label="Electronegativity" value={e.en ?? '–'} />
      <Stat label="vdW radius" value={e.radius ?? '–'} unit={e.radius ? 'pm' : undefined} />
      <Stat label="1st ionization" value={e.ie ?? '–'} unit={e.ie ? 'eV' : undefined} />
      <Stat label="Electron affinity" value={e.ea ?? '–'} unit={e.ea ? 'eV' : undefined} />
      <Stat label="Oxidation states" value={e.ox || '–'} />
      <Stat label="State (STP)" value={e.state || '–'} mono={false} />
      <Stat label="Melting point" value={e.mp ?? '–'} unit={e.mp ? 'K' : undefined} />
      <Stat label="Boiling point" value={e.bp ?? '–'} unit={e.bp ? 'K' : undefined} />
      <Stat label="Density" value={e.density ?? '–'} unit={e.density ? 'g/cm³' : undefined} />
      <Stat label="Discovered" value={e.year} />
      {!e.stableMassKnown && <p className="mt-2 text-[11px] text-faint">No stable isotope. Mass number of the longest lived isotope shown in brackets.</p>}
    </Panel>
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
            <circle cx={c} cy={c} r={r} fill="none" stroke="var(--c-border-strong)" strokeWidth={0.8} />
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
