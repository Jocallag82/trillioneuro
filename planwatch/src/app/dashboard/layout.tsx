import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { logoutAction } from '@/lib/auth-actions';

export const dynamic = 'force-dynamic';

export default async function DashLayout({ children }: { children: React.ReactNode }) {
  // Each page calls requireUser() with its own path, so sign-in returns the user to where they were going.
  const u = await currentUser();
  if (!u || !u.email_verified_at) return <>{children}</>;
  const nav = [['/dashboard', 'Overview'], ['/dashboard/alerts/new', 'New alert'], ['/dashboard/tracked', 'Tracked'], ['/dashboard/billing', 'Billing'], ['/dashboard/account', 'Account'], ...(u.role === 'admin' ? [['/admin', 'Admin']] : [])];
  return (
    <div className="container-x py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <nav aria-label="Dashboard" className="flex flex-wrap gap-1 text-sm font-semibold">
          {nav.map(([href, label]) => <Link key={href} href={href} className="rounded-md px-3 py-1.5 hover:bg-paper-2">{label}</Link>)}
        </nav>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-muted">{u.email} · <span className="badge badge-navy">{u.plan}</span></span>
          <form action={logoutAction}><button className="btn btn-ghost btn-sm" type="submit">Sign out</button></form>
        </div>
      </div>
      {children}
    </div>
  );
}
