-- Planwatch.ie — initial schema. Everything lives in schema "planwatch".
-- Applied by scripts/migrate.mjs inside a transaction; safe on Supabase or plain Postgres 14+.
create schema if not exists planwatch;
set search_path = planwatch, public;

-- ───────────────────────── Reference data ─────────────────────────
create table if not exists councils (
  id            smallserial primary key,
  name          text not null unique,            -- as published, e.g. "Cork County Council"
  slug          text not null unique,            -- e.g. "cork-county"
  short_name    text not null,                   -- e.g. "Cork County"
  county        text not null,                   -- e.g. "Cork"
  latest_received date,                          -- newest received date seen from this council
  app_count     integer not null default 0,
  updated_at    timestamptz not null default now()
);

-- ───────────────────────── Planning applications ─────────────────────────
-- Source: Department of Housing, Local Government and Heritage — national planning
-- applications dataset (CC BY 4.0). Applicant names/addresses are NEVER stored.
create table if not exists applications (
  id                 bigserial primary key,
  council_id         smallint not null references councils(id),
  app_number         text not null,
  description        text not null default '',
  address            text not null default '',
  eircode            text,
  lat                double precision,
  lng                double precision,
  status             text,
  app_type           text,
  decision           text,
  land_use           text,
  categories         text[] not null default '{}',
  site_area          numeric,
  floor_area         numeric,
  residential_units  integer,
  one_off_house      boolean,
  received_date      date,
  decision_due_date  date,
  decision_date      date,
  grant_date         date,
  expiry_date        date,
  withdrawn_date     date,
  fi_request_date    date,
  fi_received_date   date,
  appeal_ref         text,
  appeal_status      text,
  appeal_decision    text,
  appeal_decision_date date,
  link               text,
  content_hash       text not null,
  first_seen_at      timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  hidden_at          timestamptz,                -- removed from public view (e.g. a GDPR objection)
  hidden_reason      text,
  slug               text generated always as (
                       coalesce(nullif(rtrim(left(trim(both '-' from regexp_replace(lower(app_number), '[^a-z0-9]+', '-', 'g')), 50), '-'), ''), 'application')) stored,
  search             tsvector generated always as (
                       to_tsvector('english', coalesce(description, '') || ' ' || coalesce(address, ''))) stored,
  unique (council_id, app_number)
);
create index if not exists applications_received_idx on applications (received_date desc, id desc);
create index if not exists applications_council_received_idx on applications (council_id, received_date desc, id desc);
create index if not exists applications_first_seen_idx on applications (first_seen_at desc);
create index if not exists applications_search_idx on applications using gin (search);
create index if not exists applications_categories_idx on applications using gin (categories);
create index if not exists applications_geo_idx on applications (lat, lng) where lat is not null;
create index if not exists applications_slug_idx on applications (council_id, slug);

-- What changed on an application between syncs (drives tracking + decision alerts).
create table if not exists application_events (
  id              bigserial primary key,
  application_id  bigint not null references applications(id) on delete cascade,
  kind            text not null check (kind in ('new', 'status', 'decision', 'further_info', 'appeal', 'withdrawn')),
  old_value       text,
  new_value       text,
  created_at      timestamptz not null default now()
);
create index if not exists application_events_app_idx on application_events (application_id, id);
create index if not exists application_events_created_idx on application_events (created_at desc, id);

-- ───────────────────────── Accounts ─────────────────────────
create table if not exists users (
  id                 uuid primary key default gen_random_uuid(),
  email              text not null unique check (email = lower(email)),
  password_hash      text not null,
  display_name       text not null,
  company            text,
  role               text not null default 'user' check (role in ('user', 'admin')),
  status             text not null default 'active' check (status in ('active', 'suspended', 'deleted')),
  email_verified_at  timestamptz,
  digest_unsub_token text not null default replace(gen_random_uuid()::text, '-', ''),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists sessions (
  id          text primary key,                   -- sha256 of the cookie token
  user_id     uuid not null references users(id) on delete cascade,
  expires_at  timestamptz not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);
create index if not exists sessions_user_idx on sessions (user_id);

create table if not exists email_tokens (
  token_hash  text primary key,
  purpose     text not null,
  user_id     uuid references users(id) on delete cascade,
  ref_id      text,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

create table if not exists rate_limits (
  key           text not null,
  window_start  timestamptz not null,
  count         integer not null default 0,
  primary key (key, window_start)
);

create table if not exists audit_events (
  id             bigserial primary key,
  actor_user_id  uuid references users(id) on delete set null,
  action         text not null,
  entity_type    text,
  entity_id      text,
  metadata       jsonb not null default '{}',
  created_at     timestamptz not null default now()
);
create index if not exists audit_events_created_idx on audit_events (created_at desc);

create table if not exists email_outbox (
  id           uuid primary key default gen_random_uuid(),
  to_email     text not null,
  subject      text not null,
  body_text    text not null,
  template     text not null,
  sent_at      timestamptz,
  provider_id  text,
  error        text,
  attempts     integer not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists email_outbox_unsent_idx on email_outbox (created_at) where sent_at is null;

create table if not exists data_requests (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  kind        text not null,
  details     text not null,
  application_ref text,
  status      text not null default 'open' check (status in ('open', 'closed')),
  created_at  timestamptz not null default now(),
  closed_at   timestamptz
);

-- ───────────────────────── Plans & billing ─────────────────────────
create table if not exists plans (
  code               text primary key check (code in ('free', 'pro', 'business')),
  name               text not null,
  price_month_cents  integer not null default 0,
  price_year_cents   integer not null default 0,
  max_alerts         integer not null,
  max_tracked        integer not null,
  max_recipients     integer not null,        -- extra email recipients per alert
  daily_digest       boolean not null,
  csv_export         boolean not null,
  radius_alerts      boolean not null,
  sort               integer not null default 0
);

insert into plans (code, name, price_month_cents, price_year_cents, max_alerts, max_tracked, max_recipients, daily_digest, csv_export, radius_alerts, sort) values
  ('free',     'Free',      0,    0,     1,   3,   0, false, false, true,  0),
  ('pro',      'Pro',       1900, 19000, 10,  50,  2, true,  true,  true,  1),
  ('business', 'Business',  4900, 49000, 100, 500, 10, true, true,  true,  2)
on conflict (code) do nothing;

create table if not exists subscriptions (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references users(id) on delete cascade,
  plan_code               text not null references plans(code),
  billing_interval        text check (billing_interval in ('month', 'year')),
  stripe_customer_id      text,
  stripe_subscription_id  text unique,
  status                  text not null,
  amount_cents            integer,
  currency                text,
  current_period_end      timestamptz,
  cancel_at_period_end    boolean not null default false,
  canceled_at             timestamptz,
  ended_at                timestamptz,
  payment_failed_at       timestamptz,
  refunded_at             timestamptz,
  disputed_at             timestamptz,
  last_event_created      bigint not null default 0,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index if not exists subscriptions_user_idx on subscriptions (user_id, created_at desc);

create table if not exists checkout_sessions (
  stripe_session_id  text primary key,
  user_id            uuid not null references users(id) on delete cascade,
  plan_code          text not null references plans(code),
  billing_interval   text not null,
  created_at         timestamptz not null default now(),
  completed_at       timestamptz
);

create table if not exists stripe_events (
  id            text primary key,
  type          text not null,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,
  error         text
);

-- ───────────────────────── Alerts & tracking ─────────────────────────
create table if not exists alerts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references users(id) on delete cascade,
  name             text not null,
  council_ids      smallint[] not null default '{}',     -- empty = every council
  categories       text[] not null default '{}',         -- empty = every category
  keywords         text[] not null default '{}',         -- any of (empty = no keyword filter)
  exclude_keywords text[] not null default '{}',
  min_units        integer,
  min_floor_area   numeric,
  center_lat       double precision,
  center_lng       double precision,
  radius_km        numeric,
  include_decisions boolean not null default false,
  frequency        text not null default 'weekly' check (frequency in ('daily', 'weekly')),
  recipients       text[] not null default '{}',
  active           boolean not null default true,
  matched_through  timestamptz not null default now(),   -- applications first seen after this are candidates
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists alerts_user_idx on alerts (user_id);

create table if not exists alert_matches (
  alert_id        uuid not null references alerts(id) on delete cascade,
  application_id  bigint not null references applications(id) on delete cascade,
  reason          text not null default 'new' check (reason in ('new', 'decision')),
  matched_at      timestamptz not null default now(),
  sent_at         timestamptz,
  primary key (alert_id, application_id, reason)
);
create index if not exists alert_matches_unsent_idx on alert_matches (alert_id) where sent_at is null;

create table if not exists tracked_applications (
  user_id          uuid not null references users(id) on delete cascade,
  application_id   bigint not null references applications(id) on delete cascade,
  notified_through bigint not null default 0,            -- last application_events.id emailed
  created_at       timestamptz not null default now(),
  primary key (user_id, application_id)
);
create index if not exists tracked_app_idx on tracked_applications (application_id);

-- ───────────────────────── Operations ─────────────────────────
create table if not exists job_runs (
  id           bigserial primary key,
  job          text not null,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  status       text not null default 'running' check (status in ('running', 'ok', 'partial', 'error')),
  detail       jsonb not null default '{}',
  error        text
);
create index if not exists job_runs_job_idx on job_runs (job, started_at desc);

create table if not exists settings (
  key    text primary key,
  value  jsonb not null,
  updated_at timestamptz not null default now()
);
insert into settings (key, value) values
  ('sync_window_days', '180'),
  ('decision_window_days', '45'),
  ('digest_max_items', '60')
on conflict (key) do nothing;
