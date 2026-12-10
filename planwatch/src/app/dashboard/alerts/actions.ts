'use server';
import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { getPlan, usageFor } from '@/lib/plans';
import { parseAlertForm } from '@/lib/alert-form';
import { getCouncils } from '@/lib/queries';
import { audit } from '@/lib/audit';

export type AlertState = { error?: string };

export async function saveAlert(_p: AlertState, form: FormData): Promise<AlertState> {
  const u = await requireUser();
  const id = String(form.get('id') ?? '');
  const plan = await getPlan(u.plan);
  const councils = await getCouncils();
  const parsed = parseAlertForm(form, plan, new Set(councils.map((c) => Number(c.id))));
  if ('error' in parsed) return { error: parsed.error };
  const v = parsed.value;
  if (id) {
    if (!/^[0-9a-f-]{36}$/.test(id)) return { error: 'Unknown alert.' };
    const r = await sql`update alerts set name = ${v.name}, council_ids = ${sql.array(v.council_ids)}::smallint[], categories = ${sql.array(v.categories)}::text[],
        keywords = ${sql.array(v.keywords)}::text[], exclude_keywords = ${sql.array(v.exclude_keywords)}::text[], min_units = ${v.min_units}, min_floor_area = ${v.min_floor_area},
        center_lat = ${v.center_lat}, center_lng = ${v.center_lng}, radius_km = ${v.radius_km}, include_decisions = ${v.include_decisions}, frequency = ${v.frequency},
        recipients = ${sql.array(v.recipients)}::text[], active = ${v.active}, updated_at = now()
      where id = ${id} and user_id = ${u.id} returning id`;
    if (!r.length) return { error: 'Unknown alert.' };
    await audit(u.id, 'alert.updated', 'alert', id);
    redirect(`/dashboard/alerts/${id}?saved=1`);
  }
  const usage = await usageFor(u.id);
  if (usage.alerts >= plan.max_alerts) return { error: `Your ${plan.name} plan includes ${plan.max_alerts} alert${plan.max_alerts === 1 ? '' : 's'}. Upgrade for more.` };
  const [row] = await sql<{ id: string }[]>`
    insert into alerts (user_id, name, council_ids, categories, keywords, exclude_keywords, min_units, min_floor_area, center_lat, center_lng, radius_km, include_decisions, frequency, recipients, active)
    values (${u.id}, ${v.name}, ${sql.array(v.council_ids)}::smallint[], ${sql.array(v.categories)}::text[], ${sql.array(v.keywords)}::text[], ${sql.array(v.exclude_keywords)}::text[],
            ${v.min_units}, ${v.min_floor_area}, ${v.center_lat}, ${v.center_lng}, ${v.radius_km}, ${v.include_decisions}, ${v.frequency}, ${sql.array(v.recipients)}::text[], true)
    returning id`;
  await audit(u.id, 'alert.created', 'alert', row.id);
  redirect(`/dashboard/alerts/${row.id}?created=1`);
}

export async function deleteAlert(form: FormData) {
  const u = await requireUser();
  const id = String(form.get('id') ?? '');
  if (/^[0-9a-f-]{36}$/.test(id)) {
    await sql`delete from alerts where id = ${id} and user_id = ${u.id}`;
    await audit(u.id, 'alert.deleted', 'alert', id);
  }
  redirect('/dashboard?deleted=1');
}

export async function untrack(form: FormData) {
  const u = await requireUser();
  const appId = String(form.get('application_id') ?? '');
  if (/^\d{1,18}$/.test(appId)) await sql`delete from tracked_applications where user_id = ${u.id} and application_id = ${appId}`;
  redirect('/dashboard/tracked');
}
