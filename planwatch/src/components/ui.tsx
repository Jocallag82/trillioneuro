import Link from 'next/link';
import type { ReactNode } from 'react';
import { siteUrl } from '@/lib/site';
import { FormStarted } from './FormStarted';

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <header className="mb-8">
      {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
      <h1 className="text-3xl sm:text-4xl">{title}</h1>
      {children && <div className="mt-3 max-w-3xl text-lg text-ink-2">{children}</div>}
    </header>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode }) {
  return <div role={kind === 'error' ? 'alert' : 'status'} className={`notice notice-${kind}`}>{children}</div>;
}

/** Hidden anti-bot fields. Pair with looksAutomated() on the server. */
export function BotFields() {
  return (
    <>
      <div className="sr-only-hp" aria-hidden="true"><label>Leave this field empty<input type="text" name="website_confirm" tabIndex={-1} autoComplete="off" /></label></div>
      <FormStarted />
    </>
  );
}

export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}

export function Breadcrumbs({ items }: { items: { href?: string; label: string }[] }) {
  const base = siteUrl();
  const ld = { '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.label, ...(it.href ? { item: `${base}${it.href}` } : {}) })) };
  return (
    <>
      <JsonLd data={ld} />
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted">
        <ol className="flex flex-wrap items-center gap-1.5">
          {items.map((it, i) => (
            <li key={i} className="flex items-center gap-1.5">
              {i > 0 && <span aria-hidden="true">/</span>}
              {it.href ? <Link href={it.href} className="hover:text-ink hover:underline">{it.label}</Link> : <span aria-current="page" className="text-ink">{it.label}</span>}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-extrabold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function CtaBox({ title, children, href = '/register', cta = 'Create a free alert' }: { title: string; children?: ReactNode; href?: string; cta?: string }) {
  return (
    <aside className="site-notice my-8 p-6">
      <p className="text-xl font-extrabold">{title}</p>
      {children && <div className="mt-2 max-w-2xl">{children}</div>}
      <Link href={href} className="btn btn-primary mt-4">{cta}</Link>
    </aside>
  );
}
