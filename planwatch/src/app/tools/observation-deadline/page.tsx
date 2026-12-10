import type { Metadata } from 'next';
import { Breadcrumbs, CtaBox, PageHeader } from '@/components/ui';
import { DeadlineCalculator } from './DeadlineCalculator';

export const metadata: Metadata = {
  title: 'Planning observation deadline calculator (Ireland)',
  description: 'Estimate the last day to make a submission or observation on an Irish planning application: five weeks from the date received, excluding 24 December – 1 January.',
  alternates: { canonical: '/tools/observation-deadline' },
};

export default function Page() {
  return (
    <div className="container-x py-10">
      <Breadcrumbs items={[{ href: '/', label: 'Home' }, { label: 'Observation deadline calculator' }]} />
      <PageHeader title="Observation deadline calculator">Enter the date the council received the application. We estimate the last day for submissions under the Planning and Development Act 2000 rules: five weeks beginning on the received date, not counting 24 December to 1 January.</PageHeader>
      <DeadlineCalculator />
      <p className="mt-4 max-w-2xl text-sm text-muted">An estimate only. Rules are changing as the Planning and Development Act 2024 is commenced; the council’s planning file and the council itself are authoritative. Submissions must <em>reach</em> the council in time, and many councils close at 4pm.</p>
      <CtaBox title="Get told the day an application is lodged">So you always have the full five weeks.</CtaBox>
    </div>
  );
}
