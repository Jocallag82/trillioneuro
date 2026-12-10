import { NextResponse } from 'next/server';
import { verifyWebhook } from '@/lib/stripe';
import { processStripeEvent } from '@/lib/billing';
import { log, errMsg } from '@/lib/log';

export const runtime = 'nodejs';

// Subscriptions are granted ONLY from here, after the Stripe signature is verified.
export async function POST(req: Request) {
  const raw = await req.text();
  let event;
  try {
    event = verifyWebhook(raw, req.headers.get('stripe-signature'));
  } catch {
    return NextResponse.json({ error: 'invalid signature' }, { status: 400 });
  }
  try {
    const result = await processStripeEvent(event);
    return NextResponse.json({ received: true, result });
  } catch (e) {
    log('error', 'stripe.webhook_failed', { type: event.type, error: errMsg(e) });
    // 500 makes Stripe retry; the event id claim was rolled back with the transaction.
    return NextResponse.json({ error: 'processing failed' }, { status: 500 });
  }
}
