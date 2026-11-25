export type ApparatusType =
  | 'beaker' | 'erlenmeyer' | 'rbf' | 'testtube' | 'cylinder' | 'burette' | 'pipette' | 'funnel' | 'sepfunnel'
  | 'condenser' | 'buchner' | 'filterflask' | 'washbottle' | 'column' | 'thermometer' | 'stand' | 'clamp' | 'hotplate';

export interface Layer {
  color: string;
  amount: number; // percent of interior height
  label?: string;
}

export interface ApparatusItem {
  kind: 'apparatus';
  id: string;
  type: ApparatusType;
  x: number;
  y: number;
  rotation: number;
  scale: number;
  flip: boolean;
  fill: number; // 0..100
  color: string;
  layers: Layer[] | null;
  label: string;
}

export interface TubeItem {
  kind: 'tube' | 'arrow';
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  bend: number;
  color: string;
  label: string;
}

export interface TextItem {
  kind: 'text';
  id: string;
  x: number;
  y: number;
  text: string;
  size: number;
  color: string;
  rotation: number;
}

export type LabItem = ApparatusItem | TubeItem | TextItem;

export interface Scene {
  version: 1;
  items: LabItem[];
}

export interface Paper {
  bg: string;
  glass: string;
  glassFill: string;
  hardware: string;
  hardwareStroke: string;
  text: string;
  grid: string;
}

export const PAPERS: Record<'dark' | 'light', Paper> = {
  dark: { bg: '#0c0f12', glass: '#a9bfd4', glassFill: 'rgba(150,200,235,0.07)', hardware: '#2b323b', hardwareStroke: '#5b6776', text: '#e4e8ee', grid: '#1a1f25' },
  light: { bg: '#ffffff', glass: '#334155', glassFill: 'rgba(120,170,210,0.08)', hardware: '#d5dbe3', hardwareStroke: '#64748b', text: '#12161c', grid: '#eef1f5' },
};

export const uid = () => Math.random().toString(36).slice(2, 10);

/** localStorage key of the SVG snapshot the lab report embeds */
export const SNAPSHOT_KEY = 'chemlab-lab-snapshot';
