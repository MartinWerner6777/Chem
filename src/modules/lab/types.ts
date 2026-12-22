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
  /** Selection outline and handles */
  select: string;
}

export const PAPERS: Record<'dark' | 'light', Paper> = {
  dark: { bg: '#232a33', glass: '#b4c5d6', glassFill: 'rgba(170,200,230,0.08)', hardware: '#3b4551', hardwareStroke: '#7f8d9d', text: '#e8ecf1', grid: '#3d4753', select: '#93bdea' },
  light: { bg: '#ffffff', glass: '#334155', glassFill: 'rgba(120,170,210,0.08)', hardware: '#d5dbe3', hardwareStroke: '#64748b', text: '#16202c', grid: '#cfd7e0', select: '#12406e' },
};

export const uid = () => Math.random().toString(36).slice(2, 10);
