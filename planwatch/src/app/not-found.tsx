import Link from 'next/link';
export default function NotFound() {
  return (
    <div className="container-x py-20 text-center">
      <p className="eyebrow">404</p>
      <h1 className="mt-2 text-3xl">That page isn’t here</h1>
      <p className="mt-3 text-ink-2">The application may have been removed from the national dataset, or the link is wrong.</p>
      <div className="mt-6 flex justify-center gap-3"><Link className="btn btn-primary" href="/search">Search applications</Link><Link className="btn btn-ghost" href="/">Home</Link></div>
    </div>
  );
}
