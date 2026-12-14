import type { Metadata } from 'next';
import Link from 'next/link';
import { Prose } from '@/components/Prose';
import { getCouncils } from '@/lib/queries';
import { councilPath } from '@/lib/paths';
import { fmtDate, fmtNum, todayIE } from '@/lib/util';
import { daysBetween } from '@/lib/planning';
import { COUNCIL_LISTS, SOURCE_DATASET_URL } from '@/lib/site';

export const revalidate = 3600;
export const metadata: Metadata = { title: 'Data sources and coverage', description: 'Where Planwatch’s planning data comes from (the national dataset and Dublin City Council’s weekly lists), how often it is updated and how current each council is.', alternates: { canonical: '/data-sources' } };

export default async function DataSources() {
  const councils = await getCouncils();
  const today = todayIE();
  const dcc = COUNCIL_LISTS['dublin-city'];
  return (
    <Prose title="Data sources and coverage">
      <p>Planwatch uses two public sources, both published under the Creative Commons Attribution 4.0 licence:</p>
      <ul>
        <li>The <a href={SOURCE_DATASET_URL} rel="noopener">national planning applications dataset</a> published by the Department of Housing, Local Government and Heritage, covering the councils that report to it. Each record links to the council’s own planning file, which is the authoritative record.</li>
        <li><a href={dcc.pageUrl} rel="noopener">{dcc.name}</a> (applications received, decisions and appeals), which keep Dublin City current: its entries in the national dataset stop at the end of July 2026. These entries carry no map location, so radius alerts do not include them yet; council, category and keyword alerts do.</li>
      </ul>
      <p>We check both every morning. Councils report on their own schedules, so some lag behind others; the table shows the most recent received date we hold for each. Applicant names are never collected: the weekly lists include them, and we discard them as each list is read.</p>
      <table><thead><tr><th>Council</th><th>Applications held</th><th>Latest received</th></tr></thead><tbody>
        {councils.map((c) => {
          const lag = c.latest_received ? daysBetween(c.latest_received, today) : null;
          return <tr key={c.slug}><td><Link href={councilPath(c.slug)}>{c.name}</Link></td><td>{fmtNum(c.app_count)}</td><td>{c.latest_received ? `${fmtDate(c.latest_received)}${lag !== null && lag > 14 ? ` (${lag} days ago)` : ''}` : 'Not reporting'}</td></tr>;
        })}
      </tbody></table>
      <p>Categories (extensions, new homes, solar…) are assigned automatically from each description and may be imperfect. Observation deadlines are estimates.</p>
    </Prose>
  );
}
