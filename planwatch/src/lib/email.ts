import 'server-only';
import { sql } from './db';
import { env, isProduction } from './env';
import { log, errMsg } from './log';

export type Mail = { to: string; subject: string; text: string; template: string; replyTo?: string; unsubscribeUrl?: string };

/**
 * Every message is written to email_outbox first (an auditable record), then delivered through
 * Resend when RESEND_API_KEY is configured. Without a provider, messages stay in the outbox and
 * `delivered` is false — callers must not pretend otherwise. Failed sends are retried by the
 * maintenance job (up to 3 attempts).
 */
const SECRET_LINK_TEMPLATES = new Set(['verify_email', 'reset_password']);

export async function sendEmail(mail: Mail): Promise<{ delivered: boolean }> {
  // Reset/verify tokens are stored hashed; the outbox must not undo that. Local development (no provider)
  // keeps the link so the developer can follow it.
  const stored = SECRET_LINK_TEMPLATES.has(mail.template) && (env.resendApiKey || isProduction())
    ? mail.text.replace(/token=[\w-]+/g, 'token=REDACTED') : mail.text;
  const [row] = await sql<{ id: string }[]>`
    insert into email_outbox (to_email, subject, body_text, template)
    values (${mail.to}, ${mail.subject}, ${stored}, ${mail.template}) returning id`;
  return deliver(row.id, mail);
}

async function deliver(id: string, mail: Mail): Promise<{ delivered: boolean }> {
  if (!env.resendApiKey) {
    if (!isProduction()) log('info', 'email.outbox_only', { template: mail.template });
    return { delivered: false };
  }
  try {
    const headers: Record<string, string> = {};
    if (mail.unsubscribeUrl) {
      headers['List-Unsubscribe'] = `<${mail.unsubscribeUrl}>`;
      headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
    }
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.emailFrom, to: [mail.to], subject: mail.subject, text: mail.text,
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
        ...(Object.keys(headers).length ? { headers } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await r.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!r.ok) throw new Error(body.message || `HTTP ${r.status}`);
    await sql`update email_outbox set sent_at = now(), provider_id = ${body.id ?? null}, attempts = attempts + 1, error = null where id = ${id}`;
    return { delivered: true };
  } catch (e) {
    await sql`update email_outbox set error = ${errMsg(e).slice(0, 300)}, attempts = attempts + 1 where id = ${id}`;
    log('error', 'email.failed', { template: mail.template, error: errMsg(e) });
    return { delivered: false };
  }
}

/** Retry unsent mail (provider outage, rate limit). Called by the maintenance job. */
export async function retryOutbox(limit = 50): Promise<{ retried: number; delivered: number }> {
  if (!env.resendApiKey) return { retried: 0, delivered: 0 };
  const rows = await sql<{ id: string; to_email: string; subject: string; body_text: string; template: string }[]>`
    select id, to_email, subject, body_text, template from email_outbox
    where sent_at is null and attempts between 1 and 2 and created_at > now() - interval '2 days'
      and template not in ('verify_email', 'reset_password') -- stored redacted; the user can request a new link
    order by created_at limit ${limit}`;
  let delivered = 0;
  for (const r of rows) {
    const res = await deliver(r.id, { to: r.to_email, subject: r.subject, text: r.body_text, template: r.template });
    if (res.delivered) delivered++;
  }
  return { retried: rows.length, delivered };
}

export const emailConfigured = () => !!env.resendApiKey;

export const signature = () => `\n\n— Planwatch.ie\nIrish planning applications, delivered.\n${env.appUrl}`;

export const templates = {
  verifyEmail: (link: string) => ({
    subject: 'Confirm your email for Planwatch.ie',
    text: `Hi,\n\nPlease confirm your email address to start receiving planning alerts:\n\n${link}\n\nThis link expires in 48 hours. If you didn't create an account, you can ignore this email.${signature()}`,
  }),
  resetPassword: (link: string) => ({
    subject: 'Reset your Planwatch.ie password',
    text: `Someone (hopefully you) asked to reset the password for this email address.\n\n${link}\n\nThis link expires in 1 hour and can be used once. If it wasn't you, ignore this email — your password hasn't changed.${signature()}`,
  }),
  paymentFailed: (link: string) => ({
    subject: 'Payment problem with your Planwatch.ie subscription',
    text: `We couldn't take your renewal payment. Your card provider may have declined it.\n\nPlease update your payment details here: ${link}\n\nYour alerts keep running for a 14-day grace period.${signature()}`,
  }),
  welcomePaid: (plan: string, link: string) => ({
    subject: `Welcome to Planwatch ${plan}`,
    text: `Thanks for subscribing to Planwatch ${plan}.\n\nYour extra alerts, daily digests and CSV exports are active now. Set up your alerts here: ${link}\n\nManage or cancel your subscription any time from the billing page.${signature()}`,
  }),
  adminAlert: (subject: string, details: string) => ({
    subject: `[Planwatch ops] ${subject}`,
    text: `${details}\n\nAdmin: ${env.appUrl}/admin${signature()}`,
  }),
  dataRequestAlert: (kind: string, from: string, details: string, ref: string | null) => ({
    subject: `Privacy/removal request (${kind.replace('_', ' ')}): reply within one month`,
    text: `A request came in through Planwatch.ie.\n\nType: ${kind}\nFrom: ${from}\n${ref ? `Application: ${ref}\n` : ''}\n${details}\n\nReply to this email to answer them directly. GDPR requests must be answered within one month of receipt.\n\nHandle it: ${env.appUrl}/admin/requests${signature()}`,
  }),
};
