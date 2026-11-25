import type { ReactNode } from 'react';
import type { ApparatusItem, ApparatusType, Paper } from './types';

interface ShapeDef {
  name: string;
  w: number;
  h: number;
  /** Glass outline, open paths allowed */
  outline?: string;
  /** Closed interior path used to clip the liquid */
  interior?: string;
  /** Vertical extent of the interior in local units */
  liq?: [number, number];
  defaultFill: number;
  defaultColor: string;
  /** Extra drawing under or over the glass */
  under?: (p: Paper, it: ApparatusItem) => ReactNode;
  over?: (p: Paper, it: ApparatusItem) => ReactNode;
  fillLabel?: string;
  group: 'Glassware' | 'Volumetric' | 'Separation' | 'Hardware';
}

const ticks = (x: number, y0: number, y1: number, n: number, len = 5, p?: Paper) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const y = y0 + ((y1 - y0) * i) / n;
    return <line key={i} x1={x} x2={x + (i % 5 === 0 ? len * 1.6 : len)} y1={y} y2={y} stroke={p?.glass} strokeWidth={0.7} opacity={0.75} />;
  });

export const SHAPES: Record<ApparatusType, ShapeDef> = {
  beaker: {
    name: 'Beaker', group: 'Glassware', w: 76, h: 100, defaultFill: 55, defaultColor: '#38bdf8',
    outline: 'M4 5 Q9 5 10 10 L10 91 Q10 98 17 98 L59 98 Q66 98 66 91 L66 5',
    interior: 'M10.8 6 L10.8 91 Q10.8 97 17 97 L59 97 Q65.2 97 65.2 91 L65.2 6 Z', liq: [8, 97],
    over: (p) => <g>{ticks(58, 30, 85, 5, 4, p)}</g>,
  },
  erlenmeyer: {
    name: 'Erlenmeyer flask', group: 'Glassware', w: 90, h: 106, defaultFill: 35, defaultColor: '#f472b6',
    outline: 'M34 3 L36 4 L36 36 L6 94 Q2 103 12 103 L78 103 Q88 103 84 94 L54 36 L54 4 L56 3',
    interior: 'M36.8 4 L36.8 36.2 L6.8 94.2 Q3.4 102 12 102 L78 102 Q86.6 102 83.2 94.2 L53.2 36.2 L53.2 4 Z', liq: [4, 102],
  },
  rbf: {
    name: 'Round-bottom flask', group: 'Glassware', w: 90, h: 110, defaultFill: 30, defaultColor: '#a78bfa',
    outline: 'M36 3 L38 4 L38 34.7 A36 36 0 1 0 52 34.7 L52 4 L54 3',
    interior: 'M38.8 4 L38.8 35.5 A35.2 35.2 0 1 0 51.2 35.5 L51.2 4 Z', liq: [4, 105.2],
  },
  testtube: {
    name: 'Test tube', group: 'Glassware', w: 26, h: 122, defaultFill: 40, defaultColor: '#facc15',
    outline: 'M1 2 L3 3 L3 108 A10 10 0 0 0 23 108 L23 3 L25 2',
    interior: 'M3.8 3 L3.8 108 A9.2 9.2 0 0 0 22.2 108 L22.2 3 Z', liq: [3, 117.2],
  },
  cylinder: {
    name: 'Graduated cylinder', group: 'Volumetric', w: 44, h: 204, defaultFill: 60, defaultColor: '#34d399',
    outline: 'M8 4 Q11 4 12 8 L12 190 M32 190 L32 4',
    interior: 'M12.8 6 L12.8 190 L31.2 190 L31.2 6 Z', liq: [6, 190],
    under: (p) => <path d="M3 196 L41 196 L41 202 L3 202 Z M12 190 L32 190 L36 196 L8 196 Z" fill={p.glassFill} stroke={p.glass} strokeWidth={1.4} strokeLinejoin="round" />,
    over: (p) => <g>{ticks(26, 20, 185, 33, 3, p)}</g>,
  },
  burette: {
    name: 'Burette', group: 'Volumetric', w: 32, h: 222, defaultFill: 85, defaultColor: '#60a5fa',
    outline: 'M12 2 L12 180 L15 194 L15 216 M17 216 L17 194 L20 180 L20 2',
    interior: 'M12.8 3 L12.8 180 L19.2 180 L19.2 3 Z', liq: [3, 180],
    over: (p) => (
      <g>
        {ticks(20, 12, 172, 32, 2.5, p)}
        <rect x={4} y={184} width={24} height={5} rx={2} fill={p.hardware} stroke={p.hardwareStroke} strokeWidth={1} />
        <circle cx={16} cy={186.5} r={4} fill={p.hardware} stroke={p.hardwareStroke} strokeWidth={1} />
      </g>
    ),
  },
  pipette: {
    name: 'Volumetric pipette', group: 'Volumetric', w: 24, h: 200, defaultFill: 70, defaultColor: '#22d3ee',
    outline: 'M10 2 L10 68 C2 72 2 108 10 112 L10 186 L11.4 198 L12.6 198 L14 186 L14 112 C22 108 22 72 14 68 L14 2',
    interior: 'M10.8 2 L10.8 68.6 C3 73 3 107 10.8 111.4 L10.8 186 L12 197 L13.2 186 L13.2 111.4 C21 107 21 73 13.2 68.6 L13.2 2 Z', liq: [2, 197],
    over: (p) => <line x1={8} x2={16} y1={40} y2={40} stroke={p.glass} strokeWidth={0.8} />,
  },
  funnel: {
    name: 'Funnel', group: 'Separation', w: 70, h: 92, defaultFill: 0, defaultColor: '#fb923c',
    outline: 'M2 2 L31 48 L31 90 M39 90 L39 48 L68 2',
    interior: 'M3.6 2.5 L31.8 47.5 L38.2 47.5 L66.4 2.5 Z', liq: [2.5, 47.5],
  },
  sepfunnel: {
    name: 'Separatory funnel', group: 'Separation', w: 70, h: 200, defaultFill: 60, defaultColor: '#fde68a',
    outline: 'M31 9 L31 24 C6 40 4 80 18 110 L32 140 L32 190 L35 197 L38 190 L38 140 L52 110 C66 80 64 40 39 24 L39 9',
    interior: 'M31.8 24.6 C7 40.5 5 80 18.8 109.6 L32.6 139.2 L37.4 139.2 L51.2 109.6 C65 80 63 40.5 38.2 24.6 Z', liq: [24.6, 139.2],
    over: (p) => (
      <g>
        <rect x={29} y={1} width={12} height={9} rx={2} fill={p.hardware} stroke={p.hardwareStroke} strokeWidth={1} />
        <rect x={24} y={150} width={22} height={5} rx={2} fill={p.hardware} stroke={p.hardwareStroke} strokeWidth={1} />
        <circle cx={35} cy={152.5} r={4} fill={p.hardware} stroke={p.hardwareStroke} strokeWidth={1} />
      </g>
    ),
  },
  condenser: {
    name: 'Liebig condenser', group: 'Separation', w: 44, h: 200, defaultFill: 100, defaultColor: '#7dd3fc', fillLabel: 'Coolant level',
    outline: 'M18 0 L18 200 M26 0 L26 200 M18 24 L9 30 L9 170 L18 176 M26 24 L35 30 L35 38 L44 38 M44 46 L35 46 L35 154 L44 154 M44 162 L35 162 L35 170 L26 176',
    interior: 'M9.8 30.5 L17.2 25.5 L17.2 174.5 L9.8 169.5 Z M26.8 25.5 L34.2 30.5 L34.2 169.5 L26.8 174.5 Z', liq: [25.5, 174.5],
  },
  buchner: {
    name: 'Büchner funnel', group: 'Separation', w: 90, h: 92, defaultFill: 30, defaultColor: '#e5e7eb',
    outline: 'M4 2 L4 34 Q4 44 20 46 L40 50 L40 90 M50 90 L50 50 L70 46 Q86 44 86 34 L86 2',
    interior: 'M4.8 2 L4.8 32 L85.2 32 L85.2 2 Z', liq: [2, 32],
    over: (p) => <line x1={6} x2={84} y1={34} y2={34} stroke={p.glass} strokeWidth={1.2} strokeDasharray="2 2.5" />,
  },
  filterflask: {
    name: 'Filter flask', group: 'Separation', w: 104, h: 140, defaultFill: 20, defaultColor: '#bae6fd',
    outline: 'M38 3 L40 4 L40 44 L6 126 Q2 137 14 137 L90 137 Q102 137 98 126 L64 44 L64 22 L100 14 M100 8 L64 16 L64 4 L66 3',
    interior: 'M40.8 4 L40.8 44.2 L6.8 126.2 Q3.4 136 14 136 L90 136 Q100.6 136 97.2 126.2 L63.2 44.2 L63.2 4 Z', liq: [4, 136],
  },
  washbottle: {
    name: 'Gas wash bottle', group: 'Separation', w: 84, h: 160, defaultFill: 55, defaultColor: '#86efac',
    outline: 'M28 26 L28 40 L12 46 L12 150 Q12 156 18 156 L66 156 Q72 156 72 150 L72 46 L56 40 L56 26',
    interior: 'M12.8 46.5 L12.8 150 Q12.8 155.2 18 155.2 L66 155.2 Q71.2 155.2 71.2 150 L71.2 46.5 Z', liq: [46.5, 155.2],
    over: (p, it) => (
      <g>
        <rect x={24} y={18} width={36} height={10} rx={2} fill={p.hardware} stroke={p.hardwareStroke} strokeWidth={1} />
        <path d="M36 0 L36 144 M42 0 L42 144" stroke={p.glass} strokeWidth={1.3} fill="none" />
        <path d="M52 18 L52 8 L84 8 M58 18 L58 14 L84 14" stroke={p.glass} strokeWidth={1.3} fill="none" />
        {it.fill > 10 && [0, 1, 2, 3].map((i) => <circle key={i} cx={39 + (i % 2 ? 4 : -3)} cy={140 - i * ((it.fill / 100) * 24)} r={2 + (i % 2)} fill="none" stroke={p.glass} strokeWidth={0.8} />)}
      </g>
    ),
  },
  column: {
    name: 'Chromatography column', group: 'Separation', w: 40, h: 240, defaultFill: 70, defaultColor: '#f5f5f4',
    outline: 'M6 0 L6 52 L14 66 L14 200 L17 206 L17 236 M23 236 L23 206 L26 200 L26 66 L34 52 L34 0',
    interior: 'M6.8 0 L6.8 52 L14.8 66.2 L14.8 200 L25.2 200 L25.2 66.2 L33.2 52 L33.2 0 Z', liq: [0, 200],
    over: (p) => (
      <g>
        <rect x={9} y={212} width={22} height={5} rx={2} fill={p.hardware} stroke={p.hardwareStroke} strokeWidth={1} />
        <circle cx={20} cy={214.5} r={4} fill={p.hardware} stroke={p.hardwareStroke} strokeWidth={1} />
        <line x1={15} x2={25} y1={199} y2={199} stroke={p.glass} strokeWidth={1.2} strokeDasharray="1.5 1.5" />
      </g>
    ),
  },
  thermometer: {
    name: 'Thermometer', group: 'Hardware', w: 16, h: 182, defaultFill: 45, defaultColor: '#ef4444', fillLabel: 'Reading',
    outline: 'M5 166 L5 4 A3 3 0 0 1 11 4 L11 166 A6.5 6.5 0 1 1 5 166 Z',
    interior: 'M6.5 167 L6.5 5 L9.5 5 L9.5 167 A5 5 0 1 1 6.5 167 Z', liq: [5, 177],
    over: (p) => <g>{ticks(11, 12, 160, 15, 2.5, p)}</g>,
  },
  stand: {
    name: 'Retort stand', group: 'Hardware', w: 110, h: 300, defaultFill: 0, defaultColor: '#000000',
    under: (p) => (
      <g stroke={p.hardwareStroke} strokeWidth={1}>
        <rect x={20} y={0} width={6} height={286} rx={2} fill={p.hardware} />
        <rect x={0} y={284} width={110} height={14} rx={3} fill={p.hardware} />
      </g>
    ),
  },
  clamp: {
    name: 'Clamp', group: 'Hardware', w: 70, h: 24, defaultFill: 0, defaultColor: '#000000',
    under: (p) => (
      <g stroke={p.hardwareStroke} strokeWidth={1} fill={p.hardware}>
        <rect x={0} y={4} width={16} height={16} rx={2} />
        <rect x={16} y={10} width={42} height={4} />
        <path d="M58 4 L70 4 L70 8 L62 8 L62 16 L70 16 L70 20 L58 20 Z" />
        <circle cx={8} cy={12} r={2.5} fill={p.hardwareStroke} />
      </g>
    ),
  },
  hotplate: {
    name: 'Hot plate stirrer', group: 'Hardware', w: 130, h: 60, defaultFill: 60, defaultColor: '#ef4444', fillLabel: 'Heat',
    under: (p, it) => (
      <g stroke={p.hardwareStroke} strokeWidth={1}>
        <rect x={10} y={4} width={110} height={10} rx={2} fill={it.fill > 0 ? mix(p.hardware, '#ef4444', it.fill / 140) : p.hardware} />
        <rect x={0} y={14} width={130} height={46} rx={6} fill={p.hardware} />
        <rect x={50} y={26} width={30} height={12} rx={2} fill={p.bg} />
        <text x={65} y={35} textAnchor="middle" fontSize={8} fontFamily="JetBrains Mono, monospace" fill="#ef4444" stroke="none">{Math.round(25 + it.fill * 2.75)}°</text>
        <circle cx={26} cy={38} r={8} fill={p.bg} />
        <circle cx={104} cy={38} r={8} fill={p.bg} />
        <line x1={26} y1={38} x2={26 + 6 * Math.cos(Math.PI * (0.75 + it.fill / 100 * 1.5))} y2={38 + 6 * Math.sin(Math.PI * (0.75 + it.fill / 100 * 1.5))} stroke="#ef4444" strokeWidth={1.5} />
      </g>
    ),
  },
};

function mix(a: string, b: string, t: number) {
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return b;
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * Math.min(1, t)));
  return `rgb(${c.join(',')})`;
}
function parse(c: string): number[] | null {
  const m = c.match(/^#([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function ApparatusShape({ it, paper }: { it: ApparatusItem; paper: Paper }) {
  const s = SHAPES[it.type];
  const clipId = `clip-${it.id}`;
  const [top, bottom] = s.liq ?? [0, 0];
  const H = bottom - top;
  const layers = it.layers && it.layers.length ? it.layers : it.fill > 0 ? [{ color: it.color, amount: it.fill }] : [];
  let acc = 0;
  return (
    <g>
      {s.under?.(paper, it)}
      {s.interior && (
        <>
          <defs>
            <clipPath id={clipId}>
              <path d={s.interior} />
            </clipPath>
          </defs>
          <path d={s.interior} fill={paper.glassFill} stroke="none" />
          <g clipPath={`url(#${clipId})`}>
            {layers.map((l, i) => {
              const h = (Math.max(0, l.amount) / 100) * H;
              const y = bottom - acc - h;
              acc += h;
              return (
                <g key={i}>
                  <rect x={-2} y={y} width={s.w + 4} height={h + 0.5} fill={l.color} opacity={0.78} />
                  <line x1={-2} x2={s.w + 2} y1={y + 0.4} y2={y + 0.4} stroke={l.color} strokeWidth={1} opacity={1} style={{ filter: 'brightness(0.75)' }} />
                </g>
              );
            })}
          </g>
        </>
      )}
      {s.outline && <path d={s.outline} fill="none" stroke={paper.glass} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />}
      {s.outline && s.interior && <path d={s.interior} fill="none" stroke="#ffffff" strokeOpacity={0.08} strokeWidth={3} transform={`translate(2 0)`} clipPath={`url(#${clipId})`} />}
      {s.over?.(paper, it)}
    </g>
  );
}

export const APPARATUS_GROUPS = ['Glassware', 'Volumetric', 'Separation', 'Hardware'] as const;
