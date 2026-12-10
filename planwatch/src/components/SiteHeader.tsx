import Link from 'next/link';
import { AuthLink } from './AuthLink';

// Static on purpose: public pages are cached and shared, so nothing user-specific renders on the server here.
export function SiteHeader() {
  return (
    <header className="border-b border-line bg-white/90 backdrop-blur">
      <div className="container-x flex h-16 items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2 font-extrabold tracking-tight text-ink" aria-label="Planwatch.ie home">
          <svg width="30" height="30" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#12355b"/><rect x="14" y="12" width="36" height="28" rx="3" fill="#ffd21f" stroke="#0e1b26" strokeWidth="3"/><path d="M22 40v14M42 40v14" stroke="#ffd21f" strokeWidth="4" strokeLinecap="round"/><path d="M21 21h22M21 27h16M21 33h10" stroke="#0e1b26" strokeWidth="3" strokeLinecap="round"/></svg>
          <span className="text-lg">Planwatch<span className="text-navy">.ie</span></span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 text-sm font-semibold sm:gap-4">
          <Link href="/planning-applications" className="hidden rounded-md px-2 py-1 hover:bg-paper-2 sm:inline">Applications</Link>
          <Link href="/search" className="hidden rounded-md px-2 py-1 hover:bg-paper-2 md:inline">Search</Link>
          <Link href="/pricing" className="rounded-md px-2 py-1 hover:bg-paper-2">Pricing</Link>
          <AuthLink />
        </nav>
      </div>
    </header>
  );
}
