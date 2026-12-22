import { useEffect, useRef, useState } from 'react';
import * as $3Dmol from '3dmol';
import { Focus, RotateCw, Ruler, Tag, TriangleRight } from 'lucide-react';
import { Button, Select } from '../../components/ui';
import { useApp } from '../../store/app';

export type ViewStyle = 'ballstick' | 'stick' | 'sphere' | 'line';

interface AtomSpec {
  x: number;
  y: number;
  z: number;
  elem: string;
  serial: number;
  index: number;
}

interface Measurement {
  kind: 'distance' | 'angle';
  atoms: AtomSpec[];
  value: number;
}

const dist = (a: AtomSpec, b: AtomSpec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function angle(a: AtomSpec, b: AtomSpec, c: AtomSpec) {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z];
  const v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return (Math.acos(Math.min(1, Math.max(-1, dot / (Math.hypot(...u) * Math.hypot(...v))))) * 180) / Math.PI;
}

export default function Viewer3D({ data, onViewer }: { data: string; onViewer?: (png: () => string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const viewer = useRef<any>(null);
  const [style, setStyle] = useState<ViewStyle>('ballstick');
  const [labels, setLabels] = useState(false);
  const [spin, setSpin] = useState(false);
  const [measure, setMeasure] = useState<'off' | 'distance' | 'angle'>('off');
  const [picked, setPicked] = useState<AtomSpec[]>([]);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const theme = useApp((s) => s.theme);
  const measureRef = useRef(measure);
  measureRef.current = measure;

  useEffect(() => {
    if (!host.current) return;
    const v = $3Dmol.createViewer(host.current, { backgroundAlpha: 0, antialias: true } as never);
    viewer.current = v;
    onViewer?.(() => v.pngURI());
    const ro = new ResizeObserver(() => {
      v.resize();
      v.render();
    });
    ro.observe(host.current);
    return () => {
      ro.disconnect();
      v.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // load model
  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    v.clear();
    setMeasurements([]);
    setPicked([]);
    v.addModel(data, 'sdf');
    applyStyle();
    v.zoomTo();
    v.zoom(0.85);
    v.render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => applyStyle(), [style, labels, measurements, picked, theme]);

  useEffect(() => {
    viewer.current?.spin(spin ? 'y' : false);
  }, [spin]);

  function applyStyle() {
    const v = viewer.current;
    if (!v) return;
    const scheme = 'Jmol';
    const s =
      style === 'ballstick'
        ? { stick: { radius: 0.14, colorscheme: scheme }, sphere: { scale: 0.25, colorscheme: scheme } }
        : style === 'stick'
          ? { stick: { radius: 0.2, colorscheme: scheme } }
          : style === 'sphere'
            ? { sphere: { colorscheme: scheme } }
            : { line: { linewidth: 2, colorscheme: scheme } };
    v.setStyle({}, s);
    v.removeAllLabels();
    v.removeAllShapes();
    const fg = theme === 'dark' ? '#e8ecf1' : '#16202c';
    const bg = theme === 'dark' ? '#232a33' : '#ffffff';
    if (labels) {
      v.getModel()
        ?.selectedAtoms({})
        .forEach((a: AtomSpec) => {
          if (a.elem === 'H') return;
          v.addLabel(a.elem, { position: { x: a.x, y: a.y, z: a.z }, fontSize: 11, fontColor: fg, backgroundColor: bg, backgroundOpacity: 0.7, inFront: true, alignment: 'center' });
        });
    }
    for (const a of picked) v.addSphere({ center: { x: a.x, y: a.y, z: a.z }, radius: 0.45, color: '#1f66b0', alpha: 0.45 });
    for (const m of measurements) {
      const [a, b, c] = m.atoms;
      v.addCylinder({ start: a, end: b, radius: 0.04, color: '#c27803', dashed: true, fromCap: 1, toCap: 1 });
      if (c) v.addCylinder({ start: b, end: c, radius: 0.04, color: '#c27803', dashed: true, fromCap: 1, toCap: 1 });
      const anchor = c ? b : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
      v.addLabel(m.kind === 'distance' ? `${m.value.toFixed(3)} Å` : `${m.value.toFixed(1)}°`, { position: anchor, fontSize: 12, fontColor: '#ffffff', backgroundColor: '#8a5300', backgroundOpacity: 0.95, inFront: true, alignment: 'center' });
    }
    v.setClickable({}, true, (atom: AtomSpec) => {
      const mode = measureRef.current;
      if (mode === 'off') return;
      setPicked((prev) => {
        if (prev.some((p) => p.index === atom.index)) return prev;
        const next = [...prev, atom];
        const need = mode === 'distance' ? 2 : 3;
        if (next.length === need) {
          setMeasurements((ms) => [
            ...ms,
            mode === 'distance' ? { kind: 'distance', atoms: next, value: dist(next[0], next[1]) } : { kind: 'angle', atoms: next, value: angle(next[0], next[1], next[2]) },
          ]);
          return [];
        }
        return next;
      });
    });
    v.render();
  }

  const toggleMeasure = (m: 'distance' | 'angle') => {
    setMeasure(measure === m ? 'off' : m);
    setPicked([]);
  };
  const ghost = { size: 'icon', variant: 'ghost' } as const;

  return (
    <div className="relative h-full">
      <div ref={host} className="absolute inset-0" role="img" aria-label="Rotatable 3D model" />
      <div className="absolute top-2 right-2 left-3 flex items-center justify-between gap-2">
        <Select value={style} onChange={(e) => setStyle(e.target.value as ViewStyle)} aria-label="Display style">
          <option value="ballstick">Ball and stick</option>
          <option value="stick">Sticks</option>
          <option value="sphere">Space filling</option>
          <option value="line">Wire</option>
        </Select>
        <div className="flex">
          <Button {...ghost} pressed={measure === 'distance'} onClick={() => toggleMeasure('distance')} title="Measure a distance" icon={<Ruler size={17} />} />
          <Button {...ghost} pressed={measure === 'angle'} onClick={() => toggleMeasure('angle')} title="Measure an angle" icon={<TriangleRight size={17} />} />
          <Button {...ghost} pressed={labels} onClick={() => setLabels(!labels)} title="Show atom labels" icon={<Tag size={17} />} />
          <Button {...ghost} pressed={spin} onClick={() => setSpin(!spin)} title="Rotate" icon={<RotateCw size={17} />} />
          <Button {...ghost} onClick={() => { viewer.current?.zoomTo(); viewer.current?.render(); }} title="Reset the view" icon={<Focus size={17} />} />
        </div>
      </div>
      {(measure !== 'off' || measurements.length > 0) && (
        <div className="absolute bottom-3 left-3 max-h-[45%] w-60 overflow-auto rounded-md border border-line bg-panel p-3">
          {measurements.map((m, i) => (
            <div key={i} className="flex justify-between">
              <span className="text-muted">{m.atoms.map((a) => `${a.elem}${a.index + 1}`).join('–')}</span>
              <span className="font-medium">{m.kind === 'distance' ? `${m.value.toFixed(3)} Å` : `${m.value.toFixed(1)}°`}</span>
            </div>
          ))}
          {measure !== 'off' && <p className="text-sm text-muted">Select {(measure === 'distance' ? 2 : 3) - picked.length} more {picked.length === (measure === 'distance' ? 1 : 2) ? 'atom' : 'atoms'} in the model.</p>}
          {measurements.length > 0 && <button type="button" className="mt-1 text-sm text-accent underline" onClick={() => setMeasurements([])}>Clear measurements</button>}
        </div>
      )}
    </div>
  );
}
