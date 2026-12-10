import 'server-only';
import { z } from 'zod';
import { CATEGORY_BY_SLUG, parseKeywords, type AlertCriteria } from './planning';
import type { Plan } from './plans';

export type AlertInput = AlertCriteria & { name: string; include_decisions: boolean; frequency: 'daily' | 'weekly'; recipients: string[]; active: boolean };

const num = (v: FormDataEntryValue | null, min: number, max: number) => {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= min && n <= max ? n : NaN;
};

/** Validates the alert form against the user's plan. Returns a user-facing error or the clean input. */
export function parseAlertForm(form: FormData, plan: Plan, validCouncilIds: Set<number>): { error: string } | { value: AlertInput } {
  const name = String(form.get('name') ?? '').trim().slice(0, 80) || 'My alert';
  const council_ids = form.getAll('council_ids').map(Number).filter((n) => validCouncilIds.has(n)).slice(0, 31);
  const categories = form.getAll('categories').map(String).filter((c) => CATEGORY_BY_SLUG.has(c) || c === 'other').slice(0, 20);
  const keywords = parseKeywords(String(form.get('keywords') ?? ''));
  const exclude_keywords = parseKeywords(String(form.get('exclude_keywords') ?? ''));
  const min_units = num(form.get('min_units'), 1, 10000);
  const min_floor_area = num(form.get('min_floor_area'), 1, 10_000_000);
  let center_lat = num(form.get('center_lat'), 51.2, 55.6);
  let center_lng = num(form.get('center_lng'), -10.8, -5.3);
  const radius_km = num(form.get('radius_km'), 0.1, 100);
  if ([min_units, min_floor_area, center_lat, center_lng, radius_km].some((v) => Number.isNaN(v))) return { error: 'Check the numbers: location must be in Ireland and the radius between 0.1 and 100 km.' };
  if ((center_lat === null) !== (center_lng === null)) return { error: 'Enter both latitude and longitude, or neither.' };
  if (radius_km !== null && center_lat === null) return { error: 'Set a location (use “Use my location” or enter coordinates) for a radius alert.' };
  if (radius_km === null) { center_lat = null; center_lng = null; }
  if (radius_km !== null && !plan.radius_alerts) return { error: 'Radius alerts are not included in your plan.' };
  const frequency = form.get('frequency') === 'daily' ? 'daily' : 'weekly';
  if (frequency === 'daily' && !plan.daily_digest) return { error: 'Daily digests are part of Pro and Business. Choose weekly, or upgrade.' };
  const rawRecipients = String(form.get('recipients') ?? '').split(/[,\s;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const recipients = Array.from(new Set(rawRecipients));
  if (recipients.length > plan.max_recipients) return { error: plan.max_recipients ? `Your plan allows up to ${plan.max_recipients} extra recipients per alert.` : 'Extra recipients are part of Pro and Business.' };
  if (recipients.some((r) => !z.string().email().max(200).safeParse(r).success)) return { error: 'One of the extra recipient emails is not valid.' };
  return { value: { name, council_ids, categories, keywords, exclude_keywords, min_units, min_floor_area, center_lat, center_lng, radius_km,
    include_decisions: form.get('include_decisions') === 'on', frequency, recipients, active: form.get('active') !== 'off' } };
}
