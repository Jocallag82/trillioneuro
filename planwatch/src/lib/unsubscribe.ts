import 'server-only';
import crypto from 'node:crypto';
import { sql } from './db';
import { audit } from './audit';
import { hmac } from './security';

/** Pauses all alerts and tracking for a user, authorised by their unsubscribe token (constant-time check). */
export async function unsubscribeUser(userId: string, token: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/.test(userId) || !/^[0-9a-f]{32}$/.test(token)) return false;
  const [u] = await sql<{ digest_unsub_token: string }[]>`select digest_unsub_token from users where id = ${userId}`;
  if (!u || !crypto.timingSafeEqual(Buffer.from(u.digest_unsub_token), Buffer.from(token))) return false;
  await sql`update alerts set active = false, updated_at = now() where user_id = ${userId}`;
  await sql`delete from tracked_applications where user_id = ${userId}`;
  await audit(userId, 'email.unsubscribed', 'user', userId);
  return true;
}

/** Signed per-recipient token, so an extra (CC) recipient can only remove themselves, never pause the owner's alerts. */
export const recipientToken = (ownerId: string, recipient: string) => hmac(`cc:${ownerId}:${recipient.toLowerCase()}`);

/** Removes one extra recipient from every alert of the owner. */
export async function removeRecipient(ownerId: string, recipient: string, token: string): Promise<boolean> {
  const r = recipient.trim().toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(ownerId) || !/^[0-9a-f]{64}$/.test(token) || !r || r.length > 200) return false;
  if (!crypto.timingSafeEqual(Buffer.from(recipientToken(ownerId, r)), Buffer.from(token))) return false;
  await sql`update alerts set recipients = array_remove(recipients, ${r}), updated_at = now() where user_id = ${ownerId} and ${r} = any(recipients)`;
  await audit(null, 'email.recipient_removed', 'user', ownerId);
  return true;
}
