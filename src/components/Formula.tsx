import { Fragment } from 'react';
import { splitCharge } from '../lib/chem/formula';

/** Renders H2SO4 as H₂SO₄, Fe3+ as Fe³⁺ and CuSO4·5H2O with the hydrate multiplier in normal size. */
export function Formula({ f, className }: { f: string; className?: string }) {
  const { body, charge, state } = splitCharge(f);
  return (
    <span className={className}>
      {body.split(/([·•.*])/).map((t, i) => {
        if (/^[·•.*]$/.test(t)) return <span key={i}>·</span>;
        const lead = i > 0 ? (t.match(/^\d+/)?.[0] ?? '') : '';
        return (
          <Fragment key={i}>
            {lead}
            {t.slice(lead.length).split(/(\d+)/).map((p, j) => (/^\d+$/.test(p) ? <sub key={j} className="text-[0.72em]">{p}</sub> : <Fragment key={j}>{p}</Fragment>))}
          </Fragment>
        );
      })}
      {charge !== 0 && <sup className="text-[0.72em]">{Math.abs(charge) > 1 ? Math.abs(charge) : ''}{charge > 0 ? '+' : '−'}</sup>}
      {state && <span className="text-[0.8em] text-muted">({state})</span>}
    </span>
  );
}
