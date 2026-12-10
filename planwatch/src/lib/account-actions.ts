'use server';
import { redirect } from 'next/navigation';
import { sql } from './db';
import { requireUser, destroySession } from './auth';
import { paymentsStatus } from './env';
import { stripe } from './stripe';
import { audit } from './audit';
import { log, errMsg } from './log';

export async function updateProfile(form: FormData) {
  const u = await requireUser();
  const name = String(form.get('display_name') ?? '').trim().slice(0, 80);
  const company = String(form.get('company') ?? '').trim().slice(0, 120) || null;
  if (name) await sql`update users set display_name = ${name}, company = ${company}, updated_at = now() where id = ${u.id}`;
  redirect('/dashboard/account?saved=1');
}

/** GDPR erasure: cancels any live subscription, then deletes the account and everything that cascades from it. */
export async function deleteAccount(form: FormData) {
  const u = await requireUser({ verified: false });
  if (String(form.get('confirm') ?? '').trim().toLowerCase() !== u.email) redirect('/dashboard/account?error=confirm');
  const subs = await sql<{ stripe_subscription_id: string }[]>`
    select stripe_subscription_id from subscriptions where user_id = ${u.id} and stripe_subscription_id is not null and status in ('active', 'trialing', 'past_due')`;
  if (subs.length && paymentsStatus().enabled) {
    for (const s of subs) {
      try { await stripe().subscriptions.cancel(s.stripe_subscription_id); } catch (e) { log('error', 'account.cancel_sub_failed', { error: errMsg(e) }); redirect('/dashboard/account?error=stripe'); }
    }
  }
  await audit(null, 'user.deleted', 'user', u.id, { had_subscription: subs.length > 0 });
  await sql`delete from users where id = ${u.id}`;
  await destroySession();
  redirect('/?account_deleted=1');
}
