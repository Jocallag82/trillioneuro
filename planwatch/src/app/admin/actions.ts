'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { dailyPipeline } from '@/lib/jobs';
import { appPath } from '@/lib/paths';

export async function closeRequest(form: FormData) {
  const u = await requireAdmin();
  const id = String(form.get('id') ?? '');
  if (/^[0-9a-f-]{36}$/.test(id)) {
    await sql`update data_requests set status = 'closed', closed_at = now() where id = ${id}`;
    await audit(u.id, 'request.closed', 'data_request', id);
  }
  redirect('/admin?tab=requests');
}

/** Hide (or restore) an application page — e.g. after a GDPR objection. Hidden pages 404 and leave the sitemap. */
export async function setHidden(form: FormData) {
  const u = await requireAdmin();
  const council = String(form.get('council') ?? '').trim();
  const ref = String(form.get('ref') ?? '').trim();
  const hide = form.get('hide') === '1';
  const reason = String(form.get('reason') ?? '').trim().slice(0, 300) || null;
  const rows = await sql<{ id: string; app_number: string }[]>`
    update applications a set hidden_at = ${hide ? sql`now()` : null}, hidden_reason = ${hide ? reason : null}
    from councils c where c.id = a.council_id and c.slug = ${council} and (a.app_number = ${ref} or a.slug = ${ref.toLowerCase()})
    returning a.id::text, a.app_number`;
  if (!rows.length) redirect('/admin?tab=data&error=notfound');
  for (const r of rows) {
    await audit(u.id, hide ? 'application.hidden' : 'application.restored', 'application', r.id, { reason });
    revalidatePath(appPath(council, r.app_number));
  }
  redirect('/admin?tab=data&ok=1');
}

export async function runPipelineNow() {
  const u = await requireAdmin();
  await audit(u.id, 'ops.pipeline_manual', null, null);
  await dailyPipeline();
  redirect('/admin?tab=jobs');
}

export async function setUserStatus(form: FormData) {
  const u = await requireAdmin();
  const id = String(form.get('id') ?? '');
  const status = form.get('status') === 'suspended' ? 'suspended' : 'active';
  if (/^[0-9a-f-]{36}$/.test(id) && id !== u.id) {
    await sql`update users set status = ${status}, updated_at = now() where id = ${id}`;
    if (status === 'suspended') await sql`delete from sessions where user_id = ${id}`;
    await audit(u.id, `user.${status}`, 'user', id);
  }
  redirect('/admin?tab=users');
}
