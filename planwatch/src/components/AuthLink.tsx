'use client';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';

// Reads a non-sensitive hint cookie ("pw_in=1") set at sign-in, so cached public pages can still show "Dashboard".
const subscribe = () => () => {};
const signedIn = () => document.cookie.split('; ').includes('pw_in=1');

export function AuthLink() {
  const isIn = useSyncExternalStore(subscribe, signedIn, () => false);
  return isIn
    ? <Link href="/dashboard" className="btn btn-primary btn-sm">Dashboard</Link>
    : <><Link href="/login" className="rounded-md px-2 py-1 hover:bg-paper-2">Sign in</Link><Link href="/register" className="btn btn-notice btn-sm">Start free</Link></>;
}
