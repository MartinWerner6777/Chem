import { Fragment } from 'react';

/** Renders H2SO4 as H₂SO₄, Fe+3 as Fe³⁺ and CuSO4·5H2O with the hydrate multiplier in normal size. */
export function Formula({ f, className }: { f: string; className?: string }) {
  const m = f.match(/^(.*?)(?:\^?(\d*)([+-]))$/);
  let body = f;
  let charge = '';
  if (m && m[1] && /[A-Za-z)\]]$|\d$/.test(m[1])) {
    // Treat trailing digits before a sign as charge only with ^ or when the form is like Fe+3
    const caretForm = f.match(/\^(\d*)([+-])$/);
    const signFirst = f.match(/([+-])(\d+)$/);
    if (caretForm) {
      body = f.slice(0, -caretForm[0].length);
      charge = (caretForm[1] || '') + caretForm[2];
    } else if (signFirst) {
      body = f.slice(0, -signFirst[0].length);
      charge = signFirst[2] + signFirst[1];
    } else {
      body = f.slice(0, -1);
      charge = f.slice(-1);
    }
  } else {
    const signFirst = f.match(/([A-Za-z)\]])([+-])(\d+)$/);
    if (signFirst) {
      body = f.slice(0, -(signFirst[2].length + signFirst[3].length));
      charge = signFirst[3] + signFirst[2];
    }
  }
  const tokens = body.split(/([·.*])/);
  return (
    <span className={className}>
      {tokens.map((t, i) => {
        if (t === '·' || t === '.' || t === '*') return <span key={i}>·</span>;
        const lead = i > 0 ? t.match(/^\d+/)?.[0] ?? '' : '';
        const rest = t.slice(lead.length);
        return (
          <Fragment key={i}>
            {lead}
            {rest.split(/(\d+)/).map((p, j) => (/^\d+$/.test(p) ? <sub key={j} className="text-[0.72em]">{p}</sub> : <Fragment key={j}>{p}</Fragment>))}
          </Fragment>
        );
      })}
      {charge && <sup className="text-[0.72em]">{charge.replace('-', '−')}</sup>}
    </span>
  );
}
