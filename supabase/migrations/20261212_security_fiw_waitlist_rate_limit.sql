-- Find It World waitlist: per-IP rate limit.
--
-- Status: NOT APPLIED. Written by the December 2026 audit; apply only after
-- review. It replaces one function body, changes no table and deletes no data.
--
-- Why: fiw_join_waitlist is SECURITY DEFINER and executable by `anon` through
-- /rest/v1/rpc/fiw_join_waitlist. It was the only anon-callable function that
-- writes and has no rate limit (every other one calls rl_allow, a member key
-- or auth.uid()). Anyone holding the public anon key could script unlimited
-- inserts of arbitrary addresses into fiw_waitlist, poisoning the list that
-- launch emails go to (and the sender reputation that comes with mailing it).
--
-- Fix: same rl_allow() bucket pattern the other public RPCs use. 10 sign-ups
-- per IP per hour is far above any real person and stops a script cold.
-- The body is otherwise unchanged.

create or replace function public.fiw_join_waitlist(p_email text, p_place text default null, p_country text default null)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  e text := lower(trim(p_email));
begin
  if not public.rl_allow('fiw_waitlist', 10, interval '1 hour') then
    raise exception 'RATE_LIMIT: too many attempts from this connection' using errcode = '54000';
  end if;
  if e is null or length(e) > 254 or e !~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  insert into public.fiw_waitlist (email, place, country)
  values (
    e,
    left(p_place, 120),
    case when p_country ~ '^[A-Za-z]{2}$' then upper(p_country) end
  )
  on conflict (email) do nothing;
  return true;
end
$function$;
