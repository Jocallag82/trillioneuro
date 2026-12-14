import type { Metadata } from 'next';
import { Breadcrumbs, CtaBox, PageHeader } from '@/components/ui';
import { DeadlineCalculator } from './DeadlineCalculator';

export const metadata: Metadata = {
  title: 'Planning observation deadline calculator (Ireland)',
  description: 'Estimate the last day to make a submission or observation on an Irish planning application: five weeks from the date received (two for small-scale solar and heat pumps), excluding 24 December – 1 January.',
  alternates: { canonical: '/tools/observation-deadline' },
};

export default function Page() {
  return (
    <div className="container-x py-10">
      <Breadcrumbs items={[{ href: '/', label: 'Home' }, { label: 'Observation deadline calculator' }]} />
      <PageHeader title="Observation deadline calculator">Enter the date the council received the application. Submissions are due within five weeks beginning on that date, or two weeks for an application only for small-scale solar panels or a heat pump. 24 December to 1 January is not counted. The rule is the same for applications under the 2000 Act and those made from 26 November 2026 under the 2024 Act.</PageHeader>
      <DeadlineCalculator />
      <p className="mt-4 max-w-2xl text-sm text-muted">An estimate only: the site notice, the council’s planning file and the council itself are authoritative. A submission must <em>reach</em> the council in time. Council offices often close at 4pm; online submissions, where the council takes them, are accepted until midnight on the last day. Late submissions are returned with the fee.</p>
      <CtaBox title="Get told the day an application is lodged">So you always have the whole submission period, which can be as short as two weeks.</CtaBox>
    </div>
  );
}
