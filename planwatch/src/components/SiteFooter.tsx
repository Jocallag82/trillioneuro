import Link from 'next/link';
import { COUNCILS } from '@/lib/planning';
import { councilPath } from '@/lib/paths';
import { SOURCE_ATTRIBUTION } from '@/lib/site';

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-line bg-white">
      <div className="container-x grid gap-10 py-12 md:grid-cols-[1.2fr_2fr]">
        <div>
          <p className="text-lg font-extrabold">Planwatch<span className="text-navy">.ie</span></p>
          <p className="mt-2 max-w-sm text-sm text-muted">Every new planning application in Ireland, searchable and delivered to your inbox. Independent service — not affiliated with any council or government department.</p>
          <ul className="mt-4 space-y-1 text-sm">
            <li><Link className="hover:underline" href="/pricing">Pricing</Link></li>
            <li><Link className="hover:underline" href="/for/builders">For builders & trades</Link></li>
            <li><Link className="hover:underline" href="/guides/how-to-object-to-a-planning-application">How to make an observation</Link></li>
            <li><Link className="hover:underline" href="/guides">Planning guides</Link></li>
            <li><Link className="hover:underline" href="/tools/observation-deadline">Observation deadline calculator</Link></li>
            <li><Link className="hover:underline" href="/data-sources">Data sources & coverage</Link></li>
            <li><Link className="hover:underline" href="/privacy">Privacy</Link> · <Link className="hover:underline" href="/terms">Terms</Link> · <Link className="hover:underline" href="/contact">Contact & removals</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-bold">Planning applications by council</p>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
            {COUNCILS.map((c) => <li key={c.slug}><Link className="text-ink-2 hover:underline" href={councilPath(c.slug)}>{c.short}</Link></li>)}
          </ul>
        </div>
      </div>
      <div className="border-t border-line py-5">
        <p className="container-x text-xs text-muted">{SOURCE_ATTRIBUTION} Data is shown as published by planning authorities and may be incomplete or delayed; always check the council&apos;s planning file before acting. © {new Date().getFullYear()} Planwatch.ie</p>
      </div>
    </footer>
  );
}
