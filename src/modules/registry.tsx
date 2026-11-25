import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { Atom, BarChart3, Calculator, FlaskConical, Grid3x3, LineChart, Sparkles, FileText } from 'lucide-react';
import type { ModuleId } from '../store/app';

export interface ModuleDef {
  id: ModuleId;
  label: string;
  short: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number }>;
  description: string;
  component: LazyExoticComponent<ComponentType>;
  key: string;
}

export const MODULES: ModuleDef[] = [
  { id: 'molecule', label: 'Molecular Studio', short: 'Molecule', icon: Atom, key: '1', description: 'Sketch, search PubChem, view in 3D', component: lazy(() => import('./molecule/MolecularStudio')) },
  { id: 'predict', label: 'PyMolPredict', short: 'Predict', icon: Sparkles, key: '2', description: 'Descriptors, ESOL, Lipinski, batch screening', component: lazy(() => import('./predict/PyMolPredict')) },
  { id: 'lab', label: 'Lab Designer', short: 'Lab', icon: FlaskConical, key: '3', description: 'Apparatus diagrams with SVG export', component: lazy(() => import('./lab/LabDesigner')) },
  { id: 'spectra', label: 'SpectraMatch', short: 'Spectra', icon: LineChart, key: '4', description: 'Baseline, smoothing, peaks, regression', component: lazy(() => import('./spectra/SpectraLab')) },
  { id: 'stoich', label: 'Stoichiometry', short: 'Stoich', icon: Calculator, key: '5', description: 'Balancer, molar mass, lab calculators', component: lazy(() => import('./stoich/StoichModule')) },
  { id: 'periodic', label: 'Periodic Table', short: 'Elements', icon: Grid3x3, key: '6', description: 'All 118 elements with trend heatmaps', component: lazy(() => import('./periodic/PeriodicTable')) },
  { id: 'process', label: 'Process Economics', short: 'Process', icon: BarChart3, key: '7', description: 'Hydrogen and ammonia cost model', component: lazy(() => import('./process/ProcessSim')) },
  { id: 'report', label: 'Lab Report', short: 'Report', icon: FileText, key: '8', description: 'Printable summary of the session', component: lazy(() => import('./report/LabReport')) },
];

export const moduleById = (id: ModuleId) => MODULES.find((m) => m.id === id)!;
