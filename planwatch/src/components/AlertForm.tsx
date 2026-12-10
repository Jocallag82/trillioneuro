'use client';
import { useActionState, useState } from 'react';
import { saveAlert, type AlertState } from '@/app/dashboard/alerts/actions';
import { SubmitButton } from './SubmitButton';

type Opt = { value: string; label: string };
export type AlertDefaults = {
  id?: string; name: string; council_ids: number[]; categories: string[]; keywords: string[]; exclude_keywords: string[];
  min_units: number | null; min_floor_area: number | null; center_lat: number | null; center_lng: number | null; radius_km: number | null;
  include_decisions: boolean; frequency: 'daily' | 'weekly'; recipients: string[]; active: boolean;
};

export function AlertForm({ d, councils, categories, canDaily, maxRecipients }: { d: AlertDefaults; councils: Opt[]; categories: Opt[]; canDaily: boolean; maxRecipients: number }) {
  const [s, action] = useActionState<AlertState, FormData>(saveAlert, {});
  const [lat, setLat] = useState(d.center_lat?.toString() ?? '');
  const [lng, setLng] = useState(d.center_lng?.toString() ?? '');
  const [geoMsg, setGeoMsg] = useState('');
  const locate = () => {
    if (!navigator.geolocation) return setGeoMsg('Your browser cannot share a location.');
    setGeoMsg('Locating…');
    navigator.geolocation.getCurrentPosition(
      (p) => { setLat(p.coords.latitude.toFixed(5)); setLng(p.coords.longitude.toFixed(5)); setGeoMsg('Location set.'); },
      () => setGeoMsg('Location not available — enter coordinates instead.'), { timeout: 10000 });
  };
  return (
    <form action={action} className="space-y-6">
      {s.error && <div role="alert" className="notice notice-error">{s.error}</div>}
      {d.id && <input type="hidden" name="id" value={d.id} />}
      <label className="field"><span className="label">Alert name</span><input name="name" defaultValue={d.name} maxLength={80} className="input" required /></label>
      <fieldset>
        <legend className="mb-2 font-semibold">Councils <span className="font-normal text-muted">(none ticked = all of Ireland)</span></legend>
        <div className="grid max-h-56 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-line bg-white p-3 text-sm sm:grid-cols-3">
          {councils.map((c) => <label key={c.value} className="flex items-center gap-2"><input type="checkbox" name="council_ids" value={c.value} defaultChecked={d.council_ids.includes(Number(c.value))} />{c.label}</label>)}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-semibold">Types of development <span className="font-normal text-muted">(none ticked = all)</span></legend>
        <div className="grid grid-cols-1 gap-1 rounded-lg border border-line bg-white p-3 text-sm sm:grid-cols-2">
          {categories.map((c) => <label key={c.value} className="flex items-center gap-2"><input type="checkbox" name="categories" value={c.value} defaultChecked={d.categories.includes(c.value)} />{c.label}</label>)}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field"><span className="label">Must mention any of</span><input name="keywords" defaultValue={d.keywords.join(', ')} className="input" placeholder="solar*, heat pump, slatted" /><span className="hint">Comma-separated. Whole words; end with * for prefixes.</span></label>
        <label className="field"><span className="label">Exclude if it mentions</span><input name="exclude_keywords" defaultValue={d.exclude_keywords.join(', ')} className="input" placeholder="retention, signage" /></label>
        <label className="field"><span className="label">Minimum residential units</span><input name="min_units" type="number" min={1} defaultValue={d.min_units ?? ''} className="input" /></label>
        <label className="field"><span className="label">Minimum floor area (m²)</span><input name="min_floor_area" type="number" min={1} defaultValue={d.min_floor_area ?? ''} className="input" /></label>
      </div>
      <fieldset className="rounded-lg border border-line bg-white p-4">
        <legend className="px-1 font-semibold">Distance from a point <span className="font-normal text-muted">(optional)</span></legend>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_8rem_auto]">
          <label className="field"><span className="label">Latitude</span><input name="center_lat" value={lat} onChange={(e) => setLat(e.target.value)} inputMode="decimal" className="input" placeholder="53.3498" /></label>
          <label className="field"><span className="label">Longitude</span><input name="center_lng" value={lng} onChange={(e) => setLng(e.target.value)} inputMode="decimal" className="input" placeholder="-6.2603" /></label>
          <label className="field"><span className="label">Radius (km)</span><input name="radius_km" type="number" step="0.1" min={0.1} max={100} defaultValue={d.radius_km ?? ''} className="input" /></label>
          <div className="flex items-end"><button type="button" onClick={locate} className="btn btn-ghost w-full">Use my location</button></div>
        </div>
        <p className="mt-2 text-sm text-muted" aria-live="polite">{geoMsg || 'Tip: right-click a spot in Google Maps to copy its coordinates.'}</p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <fieldset><legend className="mb-2 font-semibold">How often</legend>
          <label className="mr-4 inline-flex items-center gap-2"><input type="radio" name="frequency" value="weekly" defaultChecked={d.frequency !== 'daily' || !canDaily} />Weekly (Mondays)</label>
          <label className={`inline-flex items-center gap-2 ${canDaily ? '' : 'opacity-50'}`}><input type="radio" name="frequency" value="daily" disabled={!canDaily} defaultChecked={canDaily && d.frequency === 'daily'} />Daily {canDaily ? '' : '(Pro)'}</label>
        </fieldset>
        <label className="flex items-start gap-2 pt-7"><input type="checkbox" name="include_decisions" defaultChecked={d.include_decisions} className="mt-1" /><span>Also tell me when matching applications are <strong>decided</strong></span></label>
      </div>
      {maxRecipients > 0 && <label className="field"><span className="label">Also send to (up to {maxRecipients})</span><input name="recipients" defaultValue={d.recipients.join(', ')} className="input" placeholder="colleague@company.ie" /></label>}
      {d.id && <label className="field max-w-xs"><span className="label">Status</span><select name="active" defaultValue={d.active ? 'on' : 'off'} className="select"><option value="on">Active</option><option value="off">Paused</option></select></label>}
      <SubmitButton className="btn btn-primary" pendingText="Saving…">{d.id ? 'Save changes' : 'Create alert'}</SubmitButton>
    </form>
  );
}
