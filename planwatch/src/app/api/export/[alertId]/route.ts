import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { getPlan } from '@/lib/plans';
import { rateLimit } from '@/lib/security';
import { compileAlert, type AlertCriteria, type MatchableApp } from '@/lib/planning';
import { appPath } from '@/lib/paths';
import { csvCell } from '@/lib/util';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

// CSV of applications matching one of the user's alerts (paid plans).
export async function GET(req: Request, { params }: { params: Promise<{ alertId: string }> }) {
  const u = await currentUser();
  if (!u || !u.email_verified_at) return new NextResponse('Unauthorized', { status: 401 });
  const plan = await getPlan(u.plan);
  if (!plan.csv_export) return new NextResponse('CSV export is part of Pro and Business.', { status: 403 });
  if (!(await rateLimit(`csv:${u.id}`, 30, 3600))) return new NextResponse('Too many exports, try again later.', { status: 429 });
  const { alertId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(alertId)) return new NextResponse('Not found', { status: 404 });
  const [a] = await sql<(AlertCriteria & { name: string })[]>`select * from alerts where id = ${alertId} and user_id = ${u.id}`;
  if (!a) return new NextResponse('Not found', { status: 404 });
  const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get('days')) || 90));
  const rows = await sql<(MatchableApp & { app_number: string; council_slug: string; council_name: string; received_date: string | null; status: string | null; app_type: string | null; decision: string | null; decision_date: string | null; eircode: string | null; link: string | null })[]>`
    select a.app_number, c.slug council_slug, c.name council_name, a.council_id, a.categories, a.description, a.address, a.residential_units, a.floor_area::float8 floor_area,
           a.lat, a.lng, a.received_date::text, a.status, a.app_type, a.decision, a.decision_date::text, a.eircode, a.link
    from applications a join councils c on c.id = a.council_id
    where a.hidden_at is null and a.received_date >= current_date - ${days}::int
    order by a.received_date desc, a.id desc limit 50000`;
  const test = compileAlert({ ...a, council_ids: a.council_ids.map(Number), radius_km: a.radius_km === null ? null : Number(a.radius_km) });
  const head = ['council', 'reference', 'received', 'type', 'status', 'decision', 'decision_date', 'address', 'eircode', 'categories', 'residential_units', 'floor_area_m2', 'latitude', 'longitude', 'description', 'council_file', 'planwatch_url'];
  const lines = [head.join(',')];
  let n = 0;
  for (const r of rows) {
    if (!test(r)) continue;
    if (++n > 5000) break;
    lines.push([r.council_name, r.app_number, r.received_date, r.app_type, r.status, r.decision, r.decision_date, r.address, r.eircode, r.categories.join(' '), r.residential_units, r.floor_area,
      r.lat, r.lng, r.description, r.link, `${env.appUrl}${appPath(r.council_slug, r.app_number)}`].map(csvCell).join(','));
  }
  const fname = `planwatch-${a.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40) || 'alert'}-${days}d.csv`;
  return new NextResponse('﻿' + lines.join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${fname}"`, 'Cache-Control': 'no-store' } });
}
