'use client';
import { useState } from 'react';
import { observationDeadline } from '@/lib/planning-dates';

const fmt = (iso: string) => new Intl.DateTimeFormat('en-IE', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

export function DeadlineCalculator() {
  const [d, setD] = useState('');
  const [twoWeeks, setTwoWeeks] = useState(false);
  const out = observationDeadline(d || null, twoWeeks ? 2 : 5);
  return (
    <div className="card max-w-xl p-5">
      <label className="field"><span className="label">Date the application was received</span>
        <input type="date" className="input" value={d} onChange={(e) => setD(e.target.value)} /></label>
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={twoWeeks} onChange={(e) => setTwoWeeks(e.target.checked)} />
        <span>The application is only for small-scale solar panels (11 kW or less) or a heat pump that is not ground source: two weeks instead of five</span>
      </label>
      <p className="mt-4 text-lg" aria-live="polite">
        {out ? <>Estimated last day for observations: <strong>{fmt(out)}</strong></> : 'Pick a date to see the estimate.'}
      </p>
    </div>
  );
}
