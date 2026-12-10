'use server';
import { redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { getPlan, usageFor } from '@/lib/plans';
import { audit } from '@/lib/audit';

export async function trackApplication(form: FormData) {
  const appId = String(form.get('application_id') ?? '');
  const back = String(form.get('back') ?? '/');
  const safeBack = back.startsWith('/application/') ? back : '/';
  if (!/^\d{1,18}$/.test(appId)) redirect('/');
  const u = await currentUser();
  if (!u) redirect(`/register?next=${encodeURIComponent(safeBack)}&track=${appId}`);
  if (!u.email_verified_at) redirect('/verify-email');
  const [plan, usage] = await Promise.all([getPlan(u.plan), usageFor(u.id)]);
  const [exists] = await sql`select 1 from tracked_applications where user_id = ${u.id} and application_id = ${appId}`;
  if (exists) redirect('/dashboard/tracked?already=1');
  if (usage.tracked >= plan.max_tracked) redirect('/dashboard/tracked?limit=1');
  const [app] = await sql<{ id: string }[]>`select id::text from applications where id = ${appId} and hidden_at is null`;
  if (!app) redirect('/');
  // Start from the newest event so the user only hears about changes from now on.
  await sql`insert into tracked_applications (user_id, application_id, notified_through)
            values (${u.id}, ${appId}, coalesce((select max(id) from application_events where application_id = ${appId}), 0))
            on conflict do nothing`;
  await audit(u.id, 'tracking.added', 'application', appId);
  redirect('/dashboard/tracked?added=1');
}
