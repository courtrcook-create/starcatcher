-- Proof of consent, kept on Arra's side.
--
-- Every time an install agrees to the terms, withdraws, or asks for deletion, one row is written
-- here. Each "granted" row records a fingerprint (SHA-256) of the exact consent text the person
-- saw, which matches a published version in the open-source repo. So for any rating in a dataset,
-- Arra can show: this install agreed to this exact text, on this date, before this rating was sent.
--
-- The log is append-only. Rows can't be edited or deleted, by anyone, through the database.
-- Deletion requests remove ratings, but the consent log stays as proof the request was honored.
-- It holds no personal data: an install is a one-way hash of a random ID.

create table if not exists consent_events (
  id bigint generated always as identity primary key,
  install_hash text not null,
  event text not null check (event in ('granted', 'withdrawn', 'deletion_requested')),
  consent_version text,
  consent_text_sha256 text,             -- fingerprint of the exact text shown, for 'granted'
  attested boolean,                     -- the person confirmed they're allowed to share
  rater_role text,
  rater_years text,
  tool_version text,
  recorded_at timestamptz not null default now()
);

alter table consent_events enable row level security;
revoke all on consent_events from anon, authenticated;

create index if not exists consent_events_install_idx on consent_events(install_hash, recorded_at desc);

-- Append-only, enforced by the database itself.
create or replace function consent_events_append_only() returns trigger language plpgsql set search_path = public as $$
begin
  raise exception 'consent_events is append-only';
end;
$$;

drop trigger if exists consent_events_no_change on consent_events;
create trigger consent_events_no_change before update or delete on consent_events
  for each row execute function consent_events_append_only();

-- The install's current standing: its most recent consent event.
create or replace view consent_status with (security_invoker = true) as
  select distinct on (install_hash) install_hash, event, consent_version, recorded_at
  from consent_events order by install_hash, recorded_at desc, id desc;

revoke all on consent_status from anon, authenticated;

-- Each rating links back to the consent event it was sent under.
alter table ratings add column if not exists consent_event_id bigint references consent_events(id);
create index if not exists ratings_consent_idx on ratings(consent_event_id);
