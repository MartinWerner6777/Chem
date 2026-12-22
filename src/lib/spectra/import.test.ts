import { describe, expect, it } from 'vitest';
import { findPeaks, parseCsv } from './processing';

describe('table import', () => {
  it('keeps dot decimals when another column uses commas', () => {
    expect(parseCsv('x;y;z\n1.5;2,5;3\n2.5;3,5;4').rows).toEqual([[1.5, 2.5, 3], [2.5, 3.5, 4]]);
  });
  it('reads German thousands and decimals', () => {
    const t = parseCsv('t;A\n1.234,5;0,1\n2.234,5;0,2');
    expect(t.rows).toEqual([[1234.5, 0.1], [2234.5, 0.2]]);
    expect(t.decimalComma).toBe(true);
  });
  it('reads commas used as separator and decimal mark', () => {
    expect(parseCsv('x,y\n1,5,2,25\n2,5,3,75').rows).toEqual([[1.5, 2.25], [2.5, 3.75]]);
  });
  it('respects quotes', () => {
    expect(parseCsv('"x","y"\n"1,5","2,5"\n"2,5","3,5"').rows).toEqual([[1.5, 2.5], [2.5, 3.5]]);
  });
  it('reads plain CSV and counts skipped rows', () => {
    const t = parseCsv('x,y\n1.5,2\nn/a,3\n2.5,4');
    expect(t.rows).toEqual([[1.5, 2], [2.5, 4]]);
    expect(t.skipped).toBe(1);
  });
});

describe('peak area on an offset', () => {
  const x = Array.from({ length: 401 }, (_, i) => i / 4);
  const g = (o: number) => x.map((v) => 10 * Math.exp(-((v - 50) ** 2) / 8) + o);
  const exact = 10 * Math.sqrt(8 * Math.PI);
  it('does not depend on the offset with a local baseline', () => {
    expect(findPeaks(x, g(5), { area: 'local' })[0].area).toBeCloseTo(exact, 1);
    expect(findPeaks(x, g(0), { area: 'local' })[0].area).toBeCloseTo(exact, 1);
  });
  it('integrates to zero by default', () => expect(findPeaks(x, g(0))[0].area).toBeCloseTo(exact, 1));
});
