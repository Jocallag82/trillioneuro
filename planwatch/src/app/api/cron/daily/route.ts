import { NextResponse } from 'next/server';
import { cronAuthorised, dailyPipeline } from '@/lib/jobs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Vercel Cron (see vercel.json): sync → match → digests → tracking → housekeeping → freshness.
export async function GET(req: Request) {
  if (!cronAuthorised(req)) return new NextResponse('Unauthorized', { status: 401 });
  const r = await dailyPipeline();
  const ok = Object.values(r).every((x) => x.ok);
  return NextResponse.json({ ok, ...r }, { status: ok ? 200 : 500 });
}
