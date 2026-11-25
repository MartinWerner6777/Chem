import { SHAPES } from './apparatus';
import { uid, type ApparatusItem, type ApparatusType, type LabItem, type TextItem, type TubeItem } from './types';

export function makeApparatus(type: ApparatusType, x: number, y: number, o: Partial<ApparatusItem> = {}): ApparatusItem {
  const s = SHAPES[type];
  return { kind: 'apparatus', id: uid(), type, x, y, rotation: 0, scale: 1, flip: false, fill: s.defaultFill, color: s.defaultColor, layers: null, label: '', ...o };
}
export const makeTube = (x1: number, y1: number, x2: number, y2: number, o: Partial<TubeItem> = {}): TubeItem => ({ kind: 'tube', id: uid(), x1, y1, x2, y2, bend: 0, color: '#f59e0b', label: '', ...o });
export const makeArrow = (x1: number, y1: number, x2: number, y2: number, o: Partial<TubeItem> = {}): TubeItem => ({ kind: 'arrow', id: uid(), x1, y1, x2, y2, bend: 0, color: '', label: '', ...o });
export const makeText = (x: number, y: number, text: string, o: Partial<TextItem> = {}): TextItem => ({ kind: 'text', id: uid(), x, y, text, size: 13, color: '', rotation: 0, ...o });

export const TEMPLATES: { id: string; name: string; build: () => LabItem[] }[] = [
  {
    id: 'titration',
    name: 'Acid-base titration',
    build: () => [
      makeApparatus('stand', 250, 260),
      makeApparatus('clamp', 253, 120),
      makeApparatus('burette', 281, 170, { fill: 82, color: '#93c5fd', label: 'NaOH 0.100 M' }),
      makeApparatus('erlenmeyer', 281, 340, { fill: 30, color: '#f9a8d4', label: 'HCl + phenolphthalein' }),
      makeText(330, 110, 'NaOH 0.100 M titrant'),
      makeArrow(326, 114, 292, 128),
      makeText(340, 330, 'HCl, 25.00 mL'),
      makeText(340, 346, '+ phenolphthalein', { size: 11 }),
      makeArrow(336, 335, 314, 350),
    ],
  },
  {
    id: 'reflux',
    name: 'Reflux',
    build: () => [
      makeApparatus('stand', 222, 260),
      makeApparatus('hotplate', 250, 380, { fill: 55 }),
      makeApparatus('rbf', 250, 301, { fill: 32, color: '#c4b5fd', label: 'Reaction mixture' }),
      makeApparatus('condenser', 250, 150),
      makeApparatus('clamp', 222, 150),
      makeApparatus('clamp', 222, 262),
      makeTube(272, 208, 340, 250, { bend: 18, color: '#38bdf8' }),
      makeTube(272, 92, 340, 60, { bend: -14, color: '#38bdf8' }),
      makeText(346, 254, 'Water in'),
      makeText(346, 64, 'Water out'),
      makeText(300, 304, 'Reaction mixture'),
      makeText(300, 320, 'boiling chips', { size: 11 }),
    ],
  },
  {
    id: 'vacuum',
    name: 'Vacuum filtration',
    build: () => [
      makeApparatus('filterflask', 260, 340, { fill: 18, color: '#fef3c7', label: 'Filtrate' }),
      makeApparatus('buchner', 252, 235, { fill: 22, color: '#d6d3d1', label: 'Filter cake' }),
      makeTube(308, 276, 430, 300, { bend: -12, color: '#94a3b8' }),
      makeText(436, 304, 'To aspirator'),
      makeText(310, 200, 'Büchner funnel with filter paper'),
      makeArrow(306, 204, 290, 216),
      makeText(320, 380, 'Filtrate'),
    ],
  },
  {
    id: 'gas',
    name: 'Gas absorption',
    build: () => [
      makeApparatus('hotplate', 160, 380, { fill: 35 }),
      makeApparatus('rbf', 160, 301, { fill: 30, color: '#fde047', label: 'Gas generator' }),
      makeApparatus('washbottle', 360, 330, { fill: 60, color: '#86efac', label: 'NaOH(aq)' }),
      makeTube(160, 250, 357, 250, { bend: -70, color: '#94a3b8' }),
      makeTube(402, 258, 480, 258, { color: '#94a3b8' }),
      makeText(486, 262, 'To fume hood'),
      makeText(406, 330, 'NaOH(aq) scrubber'),
      makeText(60, 300, 'HCl(g) source'),
      makeArrow(110, 300, 126, 300),
    ],
  },
  {
    id: 'extraction',
    name: 'Liquid-liquid extraction',
    build: () => [
      makeApparatus('stand', 210, 240),
      makeApparatus('clamp', 238, 112),
      makeApparatus('sepfunnel', 266, 185, { layers: [{ color: '#93c5fd', amount: 35, label: 'aqueous' }, { color: '#fcd34d', amount: 30, label: 'organic' }] }),
      makeApparatus('beaker', 266, 335, { fill: 20, color: '#93c5fd' }),
      makeText(310, 160, 'Organic phase, ρ < 1 g/mL'),
      makeText(310, 200, 'Aqueous phase'),
    ],
  },
];
