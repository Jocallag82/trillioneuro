'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { env } from '@/lib/env';
import { ipRateLimit, looksAutomated } from '@/lib/security';
import { sendEmail, templates } from '@/lib/email';
import { log, errMsg } from '@/lib/log';

const KINDS = ['question', 'correction', 'removal', 'access', 'erasure', 'objection', 'complaint'] as const;

export async function submitRequest(form: FormData) {
  const email = z.string().trim().toLowerCase().email().max(200).safeParse(form.get('email'));
  const kind = z.enum(KINDS).safeParse(form.get('kind'));
  const details = String(form.get('details') ?? '').trim().slice(0, 4000);
  const ref = String(form.get('application_ref') ?? '').trim().slice(0, 200) || null;
  if (looksAutomated(form) || !email.success || !kind.success || details.length < 10) redirect('/contact?error=fields');
  if (!(await ipRateLimit('contact', 5, 86400))) redirect('/contact?error=limit');
  await sql`insert into data_requests (email, kind, details, application_ref) values (${email.data}, ${kind.data}, ${details}, ${ref})`;
  try {
    await sendEmail({ to: env.alertEmail, replyTo: email.data, template: 'request_alert', ...templates.dataRequestAlert(kind.data, email.data, details, ref) });
  } catch (e) {
    log('error', 'contact.alert_failed', { error: errMsg(e) }); // the request is stored either way
  }
  redirect('/contact?sent=1');
}
