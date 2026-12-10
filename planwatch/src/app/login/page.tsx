import Link from 'next/link';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser, safeNext } from '@/lib/auth';
import { AuthShell } from '@/components/AuthShell';
import { LoginForm } from '@/components/AuthForms';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; verified?: string }> }) {
  const { next, verified } = await searchParams;
  if (await currentUser()) redirect(safeNext(next));
  return (
    <AuthShell title="Sign in" aside={<div className="max-w-md"><h2 className="text-4xl">Welcome back.</h2><p className="mt-3 text-lg text-ink-2">Manage your planning alerts, tracked applications and exports.</p></div>}>
      {verified && <p role="status" className="notice notice-ok mb-4">Email confirmed. Sign in to continue.</p>}
      <LoginForm next={next} />
      <p className="mt-6 text-center text-sm text-muted">New to Planwatch? <Link className="text-navy underline" href="/register">Create a free account</Link></p>
    </AuthShell>
  );
}
