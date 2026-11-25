import { describe, it, expect, beforeAll } from 'vitest';
import initRDKitModule from '@rdkit/rdkit';
import { computeDescriptors, type RDKitModule } from './rdkit';

let R: RDKitModule;
beforeAll(async () => {
  R = (await initRDKitModule()) as RDKitModule;
});

describe('RDKit descriptors (WebAssembly)', () => {
  it('aspirin matches PubChem reference values', () => {
    const d = computeDescriptors(R, 'CC(=O)OC1=CC=CC=C1C(=O)O');
    expect(d.formula).toBe('C9H8O4');
    expect(d.mw).toBeCloseTo(180.159, 2);
    expect(d.exactMass).toBeCloseTo(180.04226, 4);
    expect(d.tpsa).toBeCloseTo(63.6, 1);
    expect(d.hbd).toBe(1);
    expect(d.inchikey).toBe('BSYNRYMUTXBXSQ-UHFFFAOYSA-N');
  });
  it('computes ESOL for benzene', () => {
    const d = computeDescriptors(R, 'c1ccccc1');
    expect(d.aromaticProportion).toBe(1);
    expect(d.logS).toBeCloseTo(-2.13, 1);
  });
  it('handles molecules without aromatic atoms', () => {
    const d = computeDescriptors(R, 'CCO');
    expect(d.aromaticAtoms).toBe(0);
    expect(Number.isFinite(d.logS)).toBe(true);
    // ESOL gives -0.12 although ethanol is miscible (exp. log S 1.10), a known limit of the linear model
    expect(d.logS).toBeCloseTo(-0.12, 1);
  });
  it('counts charge in the formula', () => {
    expect(computeDescriptors(R, 'C[N+](C)(C)C').formula).toBe('C4H12N+');
  });
  it('rejects invalid SMILES', () => {
    expect(() => computeDescriptors(R, 'C1CC(')).toThrow();
  });
});
