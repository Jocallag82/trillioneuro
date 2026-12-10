import Link from 'next/link';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser, safeNext } from '@/lib/auth';
import { AuthShell } from '@/components/AuthShell';
import { RegisterForm } from '@/components/AuthForms';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Create a free account', robots: { index: false } };

export default async function Register({ searchParams }: { searchParams: Promise<{ plan?: string; next?: string }> }) {
  const { plan, next } = await searchParams;
  if (await currentUser()) redirect(plan ? '/dashboard/billing' : safeNext(next));
  return (
    <AuthShell title="Create your free account" aside={
      <div className="max-w-md">
        <h2 className="text-4xl">Planning alerts in two minutes.</h2>
        <ol className="mt-6 space-y-3 text-ink-2">
          {['Create your account and confirm your email', 'Choose councils, development types, keywords or a radius', 'Get matching applications by email', 'Upgrade any time for daily digests and more alerts'].map((s, i) => (
            <li key={s} className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-navy text-sm font-bold text-white">{i + 1}</span>{s}</li>
          ))}
        </ol>
      </div>}>
      <RegisterForm plan={plan} next={next} />
      <p className="mt-6 text-center text-sm text-muted">Already have an account? <Link className="text-navy underline" href="/login">Sign in</Link></p>
    </AuthShell>
  );
}
