-- Council-published documents already read by a council feed (e.g. Dublin City Council's weekly
-- planning lists), so each one is processed once and the operator can see how current a feed is.
set search_path = planwatch, public;

create table if not exists source_documents (
  url          text primary key,
  source       text not null,                 -- e.g. 'dcc-weekly'
  sha256       text not null,
  week_start   date,
  week_end     date,
  records      integer not null default 0,
  unreadable   integer not null default 0,    -- entries the parser could not read (should stay 0)
  processed_at timestamptz not null default now()
);
create index if not exists source_documents_source_week_idx on source_documents (source, week_end desc);
