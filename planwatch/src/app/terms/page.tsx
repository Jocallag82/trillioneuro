import type { Metadata } from 'next';
import { Prose } from '@/components/Prose';
import { OPERATOR } from '@/lib/legal';

export const metadata: Metadata = { title: 'Terms of service', alternates: { canonical: '/terms' } };

export default function Terms() {
  return (
    <Prose title="Terms of service" updated="10 December 2026">
      <p>These terms govern your use of Planwatch.ie, operated by {OPERATOR.name}, {OPERATOR.address}.</p>
      <h2>The service</h2>
      <p>Planwatch republishes planning application information from public sources and emails you alerts that match criteria you choose. Planwatch is independent and not affiliated with any planning authority, An Coimisiún Pleanála or any government department.</p>
      <h2>Accuracy</h2>
      <p>Data is shown as published by planning authorities through the national dataset, which can be delayed, incomplete or wrong. Categories and observation deadlines are generated automatically and are estimates. <strong>Always check the council’s planning file before relying on any information</strong>, especially statutory deadlines. We are not liable for missed deadlines or decisions made using the service.</p>
      <h2>Accounts and acceptable use</h2>
      <p>Keep your password safe. Do not scrape the site, resell alert content as a competing service, overload the service, or use it to harass anyone named or located in an application. We may suspend accounts that breach these terms.</p>
      <h2>Subscriptions</h2>
      <p>Paid plans renew automatically each month or year until cancelled. You can cancel any time from the billing page; access continues to the end of the paid period. Prices include VAT where it applies. If you are a consumer you have a 14-day right to cancel from the start of your subscription; by starting the service immediately you agree that we will refund only the unused part of the period if you cancel within it.</p>
      <h2>Liability</h2>
      <p>To the extent the law allows, our total liability is limited to the fees you paid in the 12 months before the claim. Nothing limits liability that cannot be limited by law.</p>
      <h2>Law</h2>
      <p>Irish law applies and the Irish courts have jurisdiction. Contact: <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>.</p>
      <h2>Data attribution</h2>
      <p>Contains Irish Public Sector Data: planning application data from the Department of Housing, Local Government and Heritage and from Dublin City Council’s weekly planning lists, licensed under the Creative Commons Attribution 4.0 licence.</p>
    </Prose>
  );
}
