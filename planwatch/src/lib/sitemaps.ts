// Application sitemaps: 20,000 URLs each (the protocol allows 50,000), newest applications first.
import 'server-only';
import { sql } from './db';

export const PER_SITEMAP = 20000;
export const SITEMAP_DAYS = 730;

export async function applicationSitemapCount(): Promise<number> {
  const [r] = await sql<{ n: number }[]>`select count(*)::int n from applications where hidden_at is null and received_date >= current_date - ${SITEMAP_DAYS}::int`;
  return Math.ceil(r.n / PER_SITEMAP);
}

/** Page `i` (1-based). lastmod is the newest real event on the file, not updated_at (re-classification touches that). */
export async function applicationSitemapRows(i: number) {
  return sql<{ council_slug: string; slug: string; changed: string | null }[]>`
    select c.slug council_slug, a.slug,
           greatest(a.received_date, a.decision_date, a.fi_request_date, a.fi_received_date, a.appeal_decision_date, a.withdrawn_date, a.grant_date)::text changed
    from applications a join councils c on c.id = a.council_id
    where a.hidden_at is null and a.received_date >= current_date - ${SITEMAP_DAYS}::int
    order by a.received_date desc, a.id desc limit ${PER_SITEMAP} offset ${(i - 1) * PER_SITEMAP}`;
}
