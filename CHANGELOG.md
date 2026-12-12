# Changelog

Engineering changes, newest first. Portfolio-wide findings:
`checkireland-rent/ENGINEERING_AUDIT_2026-12.md`.

## 2026-12-12: engineering audit

### Security (pending approval)
- **`supabase/migrations/20261212_security_fiw_waitlist_rate_limit.sql`:
  NOT APPLIED.** Adds the standard `rl_allow` per-IP limit (10/hour) to
  `fiw_join_waitlist`, the only anon-callable SECURITY DEFINER function that
  writes without any rate limit, key or auth check. Replaces one function body;
  no table or data change.

### Checked, no change needed
- All 67 anon-executable SECURITY DEFINER RPCs reviewed: every other writer is
  guarded by `rl_allow`, a member key, `auth.uid()`, an admin check or an HMAC
  signature (`fiw_stripe_webhook`). The Supabase linter warnings for these are
  by design (browser → RPC architecture).
- `api/rtt-tutor.mjs`: JWT auth, DB-side quota, 8 KB body cap, request
  timeout, cost never refunded. Sound.
- `planwatch/`, `rateme/`: npm audit clean (Next 16.5.1).
- No runtime errors in the last 7 days.
