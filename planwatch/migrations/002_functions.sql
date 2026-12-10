-- Effective plan for a user: the newest subscription that currently grants access, else 'free'.
-- A failed renewal keeps access for a 14-day grace period; full refunds and card disputes end it.
create or replace function planwatch.effective_plan(p_user uuid) returns text
language sql stable as $$
  select coalesce((
    select s.plan_code from planwatch.subscriptions s
    where s.user_id = p_user
      and s.refunded_at is null and s.disputed_at is null
      and (s.status in ('active', 'trialing')
           or (s.status = 'past_due' and coalesce(s.payment_failed_at, now()) > now() - interval '14 days'))
      and (s.current_period_end is null or s.current_period_end > now() - interval '2 days')
    order by s.created_at desc limit 1), 'free')
$$;
