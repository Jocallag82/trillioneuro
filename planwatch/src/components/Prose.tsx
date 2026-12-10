import type { ReactNode } from 'react';
export function Prose({ title, updated, children }: { title: string; updated?: string; children: ReactNode }) {
  return (
    <div className="container-x py-10">
      <article className="prose-pw">
        <h1 className="text-3xl text-ink sm:text-4xl">{title}</h1>
        {updated && <p className="text-sm text-muted">Last updated {updated}</p>}
        {children}
      </article>
    </div>
  );
}
