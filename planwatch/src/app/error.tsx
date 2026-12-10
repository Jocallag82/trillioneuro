'use client';
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="container-x py-20 text-center">
      <h1 className="text-3xl">Something went wrong</h1>
      <p className="mt-3 text-ink-2">It’s been logged. Please try again in a moment.</p>
      <button className="btn btn-primary mt-6" onClick={() => reset()}>Try again</button>
    </div>
  );
}
