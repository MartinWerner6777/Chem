import { describe, it, expect } from 'vitest';
import { crf, lcoh, H2_DEFAULTS, breakEvenElectricity, lcoa, NH3_DEFAULTS, H2_PER_NH3, tornado } from './process';

describe('process economics', () => {
  it('capital recovery factor matches the annuity formula', () => {
    expect(crf(0.07, 20)).toBeCloseTo(0.09439, 5);
    expect(crf(0, 10)).toBe(0.1);
  });
  it('electricity share equals SEC × price', () => {
    const r = lcoh(H2_DEFAULTS);
    expect(r.sec).toBeCloseTo(33.33 / 0.64, 6);
    expect(r.breakdown.electricity).toBeCloseTo((r.sec * 55) / 1000, 8);
    expect(r.lcoh).toBeGreaterThan(4);
    expect(r.lcoh).toBeLessThan(8);
  });
  it('break-even price reproduces the target', () => {
    const p = breakEvenElectricity(H2_DEFAULTS, 3);
    expect(lcoh({ ...H2_DEFAULTS, electricityPrice: p }).lcoh).toBeCloseTo(3, 8);
  });
  it('higher capacity factor dilutes fixed cost', () => {
    expect(lcoh({ ...H2_DEFAULTS, capacityFactor: 0.9 }).breakdown.capex).toBeLessThan(lcoh(H2_DEFAULTS).breakdown.capex);
  });
  it('ammonia uses 0.1776 t H2 per t NH3', () => {
    expect(H2_PER_NH3).toBeCloseTo(0.1776, 4);
    const a = lcoa(H2_DEFAULTS, NH3_DEFAULTS);
    expect(a.breakdown.hydrogen).toBeCloseTo(lcoh(H2_DEFAULTS).lcoh * 177.6, -1);
  });
  it('tornado ranks electricity and capacity among the top drivers', () => {
    const t = tornado(H2_DEFAULTS);
    expect(['electricityPrice', 'capacityFactor', 'efficiencyLHV', 'capexPerKw']).toContain(t[0].key);
  });
});
