import { useEffect, useRef, useState } from 'react';
import * as $3Dmol from '3dmol';
import { Box, Camera, Crosshair, RotateCw, Ruler, Tag } from 'lucide-react';
import { Button, Tabs, cx } from '../../components/ui';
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

export function Viewer3D({ data, format, flat, onViewer }: { data: string | null; format: 'sdf' | 'mol'; flat?: boolean; onViewer?: (png: () => string) => void }) {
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
    if (!data) {
      v.render();
      return;
    }
    v.addModel(data, format);
    applyStyle();
    v.zoomTo();
    v.zoom(0.9);
    v.render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, format]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => applyStyle(), [style, labels, measurements, picked, theme]);

  useEffect(() => {
    viewer.current?.spin(spin ? 'y' : false);
  }, [spin]);

  function applyStyle() {
    const v = viewer.current;
    if (!v || !data) return;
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
    const fg = theme === 'dark' ? '#e4e8ee' : '#12161c';
    const bg = theme === 'dark' ? 'rgba(15,18,22,0.85)' : 'rgba(255,255,255,0.9)';
    if (labels) {
      v.getModel()
        ?.selectedAtoms({})
        .forEach((a: AtomSpec) => {
          if (a.elem === 'H') return;
          v.addLabel(a.elem, { position: { x: a.x, y: a.y, z: a.z }, fontSize: 11, fontColor: fg, backgroundColor: bg, backgroundOpacity: 0.7, inFront: true, alignment: 'center' });
        });
    }
    for (const a of picked) v.addSphere({ center: { x: a.x, y: a.y, z: a.z }, radius: 0.45, color: '#22d3ee', alpha: 0.45 });
    for (const m of measurements) {
      const [a, b, c] = m.atoms;
      v.addCylinder({ start: a, end: b, radius: 0.04, color: '#fbbf24', dashed: true, fromCap: 1, toCap: 1 });
      if (c) v.addCylinder({ start: b, end: c, radius: 0.04, color: '#fbbf24', dashed: true, fromCap: 1, toCap: 1 });
      const anchor = c ? b : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
      v.addLabel(m.kind === 'distance' ? `${m.value.toFixed(3)} Å` : `${m.value.toFixed(1)}°`, { position: anchor, fontSize: 12, fontColor: '#0b0d10', backgroundColor: '#fbbf24', backgroundOpacity: 0.95, inFront: true, alignment: 'center' });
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

  return (
    <div className="relative flex h-full min-h-[260px] flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
        <Tabs<ViewStyle>
          value={style}
          onChange={setStyle}
          items={[
            { id: 'ballstick', label: 'Ball & stick' },
            { id: 'stick', label: 'Stick' },
            { id: 'sphere', label: 'Spacefill' },
            { id: 'line', label: 'Wire' },
          ]}
        />
        <div className="ml-auto flex items-center gap-0.5">
          <Button size="icon" variant={labels ? 'primary' : 'ghost'} onClick={() => setLabels(!labels)} title="Atom labels" icon={<Tag size={13} />} />
          <Button size="icon" variant={measure === 'distance' ? 'primary' : 'ghost'} onClick={() => { setMeasure(measure === 'distance' ? 'off' : 'distance'); setPicked([]); }} title="Measure distance. Click two atoms" icon={<Ruler size={13} />} />
          <Button size="icon" variant={measure === 'angle' ? 'primary' : 'ghost'} onClick={() => { setMeasure(measure === 'angle' ? 'off' : 'angle'); setPicked([]); }} title="Measure angle. Click three atoms" icon={<Crosshair size={13} />} />
          <Button size="icon" variant={spin ? 'primary' : 'ghost'} onClick={() => setSpin(!spin)} title="Spin" icon={<RotateCw size={13} />} />
          <Button size="icon" variant="ghost" onClick={() => { viewer.current?.zoomTo(); viewer.current?.render(); }} title="Reset camera" icon={<Camera size={13} />} />
        </div>
      </div>
      <div className="relative min-h-0 flex-1 bg-dots">
        <div ref={host} className="absolute inset-0" />
        {!data && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted">
            <Box size={22} className="text-faint" />
            No 3D structure loaded
          </div>
        )}
        {flat && data && <div className="pointer-events-none absolute top-2 left-2 rounded border border-warn/40 bg-panel/90 px-2 py-0.5 text-[11px] text-warn">Flat 2D coordinates. No PubChem 3D conformer available (offline or not in PubChem).</div>}
        {measure !== 'off' && (
          <div className="absolute bottom-2 left-2 rounded border border-line bg-panel/90 px-2 py-1 text-[11.5px] text-muted">
            Click {measure === 'distance' ? 2 : 3} atoms · {picked.length} picked
          </div>
        )}
        {measurements.length > 0 && (
          <div className="absolute right-2 bottom-2 max-h-[45%] w-48 overflow-auto rounded border border-line bg-panel/95 p-1.5 text-[11.5px]">
            <div className="mb-1 flex items-center justify-between text-faint">
              Measurements
              <button className="hover:text-fg" onClick={() => setMeasurements([])}>clear</button>
            </div>
            {measurements.map((m, i) => (
              <div key={i} className={cx('flex justify-between font-mono')}>
                <span className="text-muted">{m.atoms.map((a) => `${a.elem}${a.index + 1}`).join('–')}</span>
                <span>{m.kind === 'distance' ? `${m.value.toFixed(3)} Å` : `${m.value.toFixed(1)}°`}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
