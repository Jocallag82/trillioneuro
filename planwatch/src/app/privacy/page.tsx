import type { Metadata } from 'next';
import Link from 'next/link';
import { Prose } from '@/components/Prose';
import { OPERATOR } from '@/lib/legal';

export const metadata: Metadata = { title: 'Privacy notice', alternates: { canonical: '/privacy' } };

export default function Privacy() {
  return (
    <Prose title="Privacy notice" updated="10 December 2026">
      <p>This notice explains how {OPERATOR.name} (“Planwatch”, “we”), {OPERATOR.address}, uses personal data. Contact: <a href={`mailto:${OPERATOR.privacyEmail}`}>{OPERATOR.privacyEmail}</a>.</p>
      <h2>1. Account holders</h2>
      <table><tbody>
        <tr><th>Data</th><th>Why</th><th>Lawful basis</th><th>Kept for</th></tr>
        <tr><td>Email, name, optional company, hashed password</td><td>Your account and sign-in</td><td>Contract</td><td>Until you delete your account</td></tr>
        <tr><td>Alert settings, tracked applications, extra recipients you add</td><td>Sending the alerts you ask for</td><td>Contract</td><td>Until you delete them or your account</td></tr>
        <tr><td>Subscription status and Stripe customer ID (no card details)</td><td>Billing, tax records</td><td>Contract; legal obligation</td><td>6 years after the last payment (tax law)</td></tr>
        <tr><td>Email delivery records</td><td>Proving delivery, fixing problems</td><td>Legitimate interests</td><td>90 days</td></tr>
        <tr><td>Keyed hash of your IP address (never the address itself)</td><td>Rate-limiting and abuse prevention</td><td>Legitimate interests</td><td>2 days</td></tr>
        <tr><td>Security audit log (sign-ins, changes)</td><td>Security</td><td>Legitimate interests</td><td>12 months</td></tr>
      </tbody></table>
      <p>We use one essential cookie to keep you signed in and one non-identifying cookie that tells our pages you are signed in. We use cookie-free, aggregate page analytics (Vercel Web Analytics). No advertising trackers.</p>
      <h2>2. Planning application data</h2>
      <p>We republish planning application information from the Department of Housing, Local Government and Heritage’s national planning applications dataset and from Dublin City Council’s weekly planning lists (both CC BY 4.0), which planning authorities publish under planning law. This can include the address of a development site and the development description, which may relate to an identifiable person (for example a one-off house).</p>
      <ul>
        <li><strong>We never collect or publish applicant names or applicant addresses.</strong> The weekly lists name applicants; we discard those names as each list is read, before anything is stored. If a description itself names someone, that is the text as published by the council.</li>
        <li><strong>Purpose and lawful basis:</strong> legitimate interests (GDPR Art. 6(1)(f)) — helping the public, neighbours and businesses find and respond to planning applications, which are published by law to enable public participation. Our balancing test is available on request.</li>
        <li><strong>Source:</strong> the national dataset, Dublin City Council’s weekly planning lists, and the council planning files they refer to.</li>
        <li><strong>Your right to object:</strong> if an application concerns you, you can ask us to remove or de-index its page: <Link href="/contact">use the contact form</Link>. We act on reasonable requests promptly and in any case within one month.</li>
      </ul>
      <h2>3. Processors</h2>
      <p>Vercel (hosting, EU region), Supabase (database, EU — Ireland), Stripe (payments), Resend (email delivery). Where data leaves the EEA, the provider relies on the EU–US Data Privacy Framework or Standard Contractual Clauses.</p>
      <h2>4. Your rights</h2>
      <p>You can access, export (Dashboard → Account → Download my data), correct or delete your data (Dashboard → Account → Delete account), object to processing, and restrict it. You can complain to the Data Protection Commission (<a href="https://www.dataprotection.ie" rel="noopener">dataprotection.ie</a>).</p>
    </Prose>
  );
}
