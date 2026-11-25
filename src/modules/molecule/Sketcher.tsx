import { useEffect, useRef } from 'react';
import { Editor } from 'ketcher-react';
import { StandaloneStructServiceProvider } from 'ketcher-standalone';
import type { Ketcher } from 'ketcher-core';
import 'ketcher-react/dist/index.css';

const provider = new StandaloneStructServiceProvider();

/**
 * Ketcher (EPAM, Apache 2.0) with the Indigo WebAssembly backend running fully
 * in the browser. The parent receives SMILES on every structural change.
 */
export default function Sketcher({ smiles, onChange, onError }: { smiles: string | null; onChange: (smiles: string) => void; onError: (msg: string) => void }) {
  const ketcherRef = useRef<Ketcher | null>(null);
  const lastSet = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const k = ketcherRef.current;
    if (!k || smiles === null || smiles === lastSet.current) return;
    lastSet.current = smiles;
    k.setMolecule(smiles).catch(() => undefined);
  }, [smiles]);

  return (
    <div className="ketcher-host h-full w-full">
      <Editor
        staticResourcesUrl=""
        structServiceProvider={provider as never}
        errorHandler={onError}
        disableMacromoleculesEditor
        onInit={(k: Ketcher) => {
          ketcherRef.current = k;
          if (smiles) {
            lastSet.current = smiles;
            k.setMolecule(smiles).catch(() => undefined);
          }
          let timer: ReturnType<typeof setTimeout> | undefined;
          const handler = () => {
            clearTimeout(timer);
            timer = setTimeout(async () => {
              try {
                const s = await k.getSmiles();
                if (s && s !== lastSet.current) {
                  lastSet.current = s;
                  onChangeRef.current(s);
                }
              } catch {
                /* empty canvas or unsupported query features */
              }
            }, 600);
          };
          // Ketcher registers its instance asynchronously, so subscribe once it is available.
          const trySubscribe = (attempt = 0) => {
            try {
              k.editor.subscribe('change', handler);
            } catch {
              if (attempt < 20) setTimeout(() => trySubscribe(attempt + 1), 150);
            }
          };
          setTimeout(() => trySubscribe(), 0);
        }}
      />
    </div>
  );
}
