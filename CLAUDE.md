# Deploy cost rules (Vercel bills per use)

Every production deploy empties the CDN and ISR cache, so every crawled page is
rendered again, and billed, on its next hit. A failed deploy wastes the build
and blocks `main` for every other session. So:

- **Batch.** Push to `main` once per piece of finished work, not after every
  commit. Several commits pushed together build once (Vercel builds the head).
- **Skip what doesn't need to go live.** `vercel-ignore-build` already skips
  commits that only touch docs, CI, scripts or tests. For any other commit that
  can wait, put `[skip deploy]` in the commit message; the next deploy carries it.
- **Prove the build before pushing** anything that changes how the app builds
  (dependencies, `next.config.*`, fonts, `tsconfig`, `vercel.json`): run a clean
  `npm ci && npm run build` locally first. Vercel's machine has 8 GB of memory.
- **Never retry blind.** Don't redeploy or push empty commits to "try again".
  Read the build log, fix the cause, then push once.
- **No preview deployments** unless asked: previews can carry production keys.
