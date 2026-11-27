'use client';

import { useState } from 'react';

const STAR = 'M12 2.8l2.8 5.7 6.3.9-4.6 4.5 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.4l6.3-.9L12 2.8z';
const WORDS = ['Terrible', 'Poor', 'Okay', 'Good', 'Brilliant'];

/** A playable star rating. Purely a demo: nothing is stored or sent anywhere. */
export function RateDemo() {
  const [value, setValue] = useState(0);
  const [hover, setHover] = useState(0);
  const shown = hover || value;

  function pick(n: number, el: HTMLElement) {
    setValue(n);
    const r = el.getBoundingClientRect();
    window.dispatchEvent(new CustomEvent('rm-burst', { detail: { x: r.left + r.width / 2, y: r.top + r.height / 2, n: 10 + n * 12 } }));
  }

  return (
    <div className="rate-demo">
      <div role="radiogroup" aria-label="Try a star rating (demo, nothing is saved)" className="rate-row" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}, ${WORDS[n - 1]}`}
            data-on={n <= shown ? '1' : '0'} data-pop={value === n ? '1' : '0'} style={{ '--i': n } as React.CSSProperties}
            onMouseEnter={() => setHover(n)} onFocus={() => setHover(n)} onBlur={() => setHover(0)}
            onClick={(e) => pick(n, e.currentTarget)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} /></svg>
          </button>
        ))}
      </div>
      <p className="rate-cap" aria-live="polite">
        {shown ? <strong>{WORDS[shown - 1]}</strong> : <span>Give it a go</span>}
        <span className="rate-note">{value ? ' · Demo only, nothing is saved' : ' · Demo only'}</span>
      </p>
    </div>
  );
}
