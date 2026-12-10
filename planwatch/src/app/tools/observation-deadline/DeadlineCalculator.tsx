'use client';
import { useState } from 'react';
import { observationDeadline } from '@/lib/planning-dates';

export function DeadlineCalculator() {
  const [d, setD] = useState('');
  const out = observationDeadline(d || null);
  return (
    <div className="card max-w-xl p-5">
      <label className="field"><span className="label">Date the application was received</span>
        <input type="date" className="input" value={d} onChange={(e) => setD(e.target.value)} /></label>
      <p className="mt-4 text-lg" aria-live="polite">
        {out ? <>Estimated last day for observations: <strong>{new Intl.DateTimeFormat('en-IE', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${out}T00:00:00Z`))}</strong></> : 'Pick a date to see the estimate.'}
      </p>
    </div>
  );
}
