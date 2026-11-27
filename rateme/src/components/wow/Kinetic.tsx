import type { ElementType } from 'react';

/** Splits text into letters that flip in one after another (pure CSS, no JavaScript needed). Screen readers get the plain text. */
export function Kinetic({ text, as: Tag = 'span', delay = 0, className = '' }: { text: string; as?: ElementType; delay?: number; className?: string }) {
  let i = 0;
  return (
    <Tag className={`kinetic ${className}`} aria-label={text}>
      {text.split(' ').map((w, wi) => (
        <span key={wi} className="k-word" aria-hidden="true">
          {[...w].map((c) => <span key={i} className="k-ch" style={{ '--i': i++, '--d': `${delay}ms` } as React.CSSProperties}>{c}</span>)}
          {' '}
        </span>
      ))}
    </Tag>
  );
}
