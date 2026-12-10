'use server';
import { redirect } from 'next/navigation';
import { removeRecipient, unsubscribeUser } from '@/lib/unsubscribe';

export async function unsubscribe(form: FormData) {
  const r = String(form.get('r') ?? '');
  if (r) {
    await removeRecipient(String(form.get('u') ?? ''), r, String(form.get('t') ?? ''));
    redirect('/unsubscribe?done=cc');
  }
  await unsubscribeUser(String(form.get('u') ?? ''), String(form.get('t') ?? ''));
  redirect('/unsubscribe?done=1');
}
