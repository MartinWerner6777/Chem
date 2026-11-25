import { useEffect, useState } from 'react';
import { loadRDKit, type RDKitModule } from '../../lib/chem/rdkit';

export function useRDKit() {
  const [R, setR] = useState<RDKitModule | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadRDKit()
      .then((r) => alive && setR(r))
      .catch((e) => alive && setError(String(e.message ?? e)));
    return () => {
      alive = false;
    };
  }, []);
  return { R, error };
}
