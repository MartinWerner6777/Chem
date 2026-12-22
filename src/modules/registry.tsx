import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { Activity, Atom, Calculator, ChartColumn, FileText, FlaskConical, Grid3x3, House, TableProperties } from 'lucide-react';
import type { ModuleId } from '../store/app';

export type Group = 'Compound' | 'Experiment' | 'Reference';

export interface ModuleDef {
  id: ModuleId;
  /** Plain name of the task, used everywhere */
  label: string;
  /** Address after the # */
  slug: string;
  group?: Group;
  icon: ComponentType<{ size?: number; strokeWidth?: number }>;
  /** What you can do there, one short sentence */
  description: string;
  /** Extra search words for the command palette */
  keywords: string;
  component: LazyExoticComponent<ComponentType>;
  /** Alt plus this digit */
  key: string;
}

export const GROUPS: Group[] = ['Compound', 'Experiment', 'Reference'];

export const MODULES: ModuleDef[] = [
  { id: 'home', label: 'Start', slug: 'start', icon: House, key: '0', description: 'Continue where you left off', keywords: 'home experiments saved projects', component: lazy(() => import('./home/Home')) },
  { id: 'molecule', label: 'Structure', slug: 'structure', group: 'Compound', icon: Atom, key: '1', description: 'Find, draw and view a compound in 2D and 3D', keywords: 'molecular studio pubchem ketcher sketch draw 3d smiles', component: lazy(() => import('./molecule/MolecularStudio')) },
  { id: 'predict', label: 'Properties', slug: 'properties', group: 'Compound', icon: TableProperties, key: '2', description: 'Descriptors, solubility and screening of lists', keywords: 'pymolpredict esol lipinski logp tpsa batch screening', component: lazy(() => import('./predict/PyMolPredict')) },
  { id: 'spectra', label: 'Spectra', slug: 'spectra', group: 'Compound', icon: Activity, key: '3', description: 'Clean up a measurement, find and assign peaks', keywords: 'spectramatch ir nmr uv vis chromatogram titration kinetics calibration csv peaks', component: lazy(() => import('./spectra/SpectraLab')) },
  { id: 'stoich', label: 'Calculations', slug: 'calculations', group: 'Experiment', icon: Calculator, key: '4', description: 'Balance, molar mass, solutions, yield, pH, gases', keywords: 'stoichiometry balancer dilution molarity limiting reagent ph ideal gas', component: lazy(() => import('./stoich/StoichModule')) },
  { id: 'lab', label: 'Apparatus', slug: 'apparatus', group: 'Experiment', icon: FlaskConical, key: '5', description: 'Draw the setup of an experiment', keywords: 'lab designer glassware setup diagram reflux', component: lazy(() => import('./lab/LabDesigner')) },
  { id: 'report', label: 'Report', slug: 'report', group: 'Experiment', icon: FileText, key: '6', description: 'Everything on one printable page', keywords: 'lab report print pdf markdown notes observations', component: lazy(() => import('./report/LabReport')) },
  { id: 'periodic', label: 'Elements', slug: 'elements', group: 'Reference', icon: Grid3x3, key: '7', description: 'Periodic table with trends', keywords: 'periodic table electronegativity radius', component: lazy(() => import('./periodic/PeriodicTable')) },
  { id: 'process', label: 'Process cost', slug: 'process-cost', group: 'Reference', icon: ChartColumn, key: '8', description: 'What green hydrogen and ammonia cost', keywords: 'economics lcoh hydrogen ammonia electrolysis', component: lazy(() => import('./process/ProcessSim')) },
];

export const moduleById = (id: ModuleId) => MODULES.find((m) => m.id === id) ?? MODULES[0];
export const moduleBySlug = (slug: string) => MODULES.find((m) => m.slug === slug);
