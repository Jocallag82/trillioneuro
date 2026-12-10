import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

// GDPR Art. 15/20 self-service export.
export async function GET() {
  const u = await currentUser();
  if (!u || !u.email_verified_at) return new NextResponse('Unauthorized', { status: 401 });
  const [user] = await sql`select id, email, display_name, company, role, status, email_verified_at, created_at, updated_at from users where id = ${u.id}`;
  const alerts = await sql`select * from alerts where user_id = ${u.id}`;
  const tracked = await sql`select t.created_at, c.name council, a.app_number from tracked_applications t join applications a on a.id = t.application_id join councils c on c.id = a.council_id where t.user_id = ${u.id}`;
  const subscriptions = await sql`select plan_code, billing_interval, status, amount_cents, currency, current_period_end, cancel_at_period_end, created_at from subscriptions where user_id = ${u.id}`;
  const emails = await sql`select to_email, subject, template, sent_at, created_at from email_outbox where to_email = ${u.email} and created_at >= ${user.created_at} order by created_at desc limit 500`;
  const audit = await sql`select action, entity_type, created_at from audit_events where actor_user_id = ${u.id} order by created_at desc limit 500`;
  return new NextResponse(JSON.stringify({ exported_at: new Date().toISOString(), user, alerts, tracked, subscriptions, emails, audit }, null, 2), {
    headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="planwatch-my-data.json"', 'Cache-Control': 'no-store' },
  });
}
