import { NextResponse } from 'next/server';
import { removeRecipient, unsubscribeUser } from '@/lib/unsubscribe';

// RFC 8058 one-click unsubscribe (List-Unsubscribe-Post). Mail clients POST here.
export async function POST(req: Request) {
  const u = new URL(req.url);
  const r = u.searchParams.get('r');
  const ok = r
    ? await removeRecipient(u.searchParams.get('u') ?? '', r, u.searchParams.get('t') ?? '')
    : await unsubscribeUser(u.searchParams.get('u') ?? '', u.searchParams.get('t') ?? '');
  return NextResponse.json({ ok }, { status: ok ? 200 : 400 });
}
