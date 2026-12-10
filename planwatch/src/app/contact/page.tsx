import type { Metadata } from 'next';
import { BotFields, Notice, PageHeader } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { submitRequest } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Contact, corrections and removal requests', alternates: { canonical: '/contact' } };

const CONTACT_ERRORS: Record<string, string> = {
  fields: 'Please fill in every field (details: at least 10 characters).',
  limit: 'Too many messages today. Please email us instead.',
};

export default async function Contact({ searchParams }: { searchParams: Promise<{ ref?: string; sent?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <div className="container-x max-w-2xl py-10">
      <PageHeader title="Contact us">Questions, corrections, or a request to remove a planning application page or your personal data. We reply within one month at the latest — usually within two working days.</PageHeader>
      {sp.sent && <Notice kind="ok">Thanks — we’ve received your message and will reply by email.</Notice>}
      {sp.error && <Notice kind="error">{CONTACT_ERRORS[sp.error] ?? CONTACT_ERRORS.fields}</Notice>}
      <form action={submitRequest} className="card mt-6 space-y-4 p-6">
        <BotFields />
        <label className="field"><span className="label">Your email</span><input name="email" type="email" required maxLength={200} className="input" autoComplete="email" /></label>
        <label className="field"><span className="label">What is it about?</span>
          <select name="kind" className="select" required defaultValue={sp.ref ? 'removal' : 'question'}>
            <option value="question">A question</option><option value="correction">A correction</option><option value="removal">Remove or de-index an application page</option>
            <option value="access">Access to my data</option><option value="erasure">Delete my data</option><option value="objection">Objection to processing</option><option value="complaint">A complaint</option>
          </select></label>
        <label className="field"><span className="label">Planning application (if relevant)</span><input name="application_ref" defaultValue={sp.ref ?? ''} maxLength={200} className="input" placeholder="Council and reference number" /></label>
        <label className="field"><span className="label">Details</span><textarea name="details" required minLength={10} maxLength={4000} className="textarea" /></label>
        <SubmitButton className="btn btn-primary" pendingText="Sending…">Send</SubmitButton>
      </form>
    </div>
  );
}
