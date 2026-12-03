-- Arra's store for shared Starcatcher ratings.
--
-- Run this in a NEW Supabase project used for nothing else. Never in the project that holds client
-- or candidate data.
--
-- Security model, in one line: nothing outside can read anything. Row level security is on and
-- there are no policies, so the public (anon) and logged-in (authenticated) roles see nothing and
-- can write nothing. Only the two edge functions, which run with the service role on the server,
-- can write. Only the project owner reads, from the dashboard or with the service key.

create extension if not exists pgcrypto;

-- One row per install that has ever shared. No names, no emails: only a one-way hash of a random ID.
create table if not exists installs (
  install_hash text primary key,
  first_consent_version text not null,
  latest_consent_version text not null,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  record_count int not null default 0
);

create table if not exists ratings (
  id bigint generated always as identity primary key,
  install_hash text not null references installs(install_hash) on delete cascade,
  record_key text not null,               -- one-way, per install; lets an updated outcome replace the old row
  consent_version text not null,
  schema text not null,
  record jsonb not null,                  -- the de-identified record, exactly as validated
  needs_review boolean not null default false,
  reviewed_at timestamptz,                -- set by a human after checking a held record
  excluded boolean not null default false,-- set by a human to keep a record out of every release
  received_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (install_hash, record_key)
);

-- Every deletion request, kept as proof that it was honored. Holds the hash only.
create table if not exists deletion_log (
  id bigint generated always as identity primary key,
  install_hash text not null,
  records_deleted int not null,
  requested_at timestamptz not null default now()
);

-- Each dataset release: what went to whom, under which terms. Buyers ask for this in diligence.
create table if not exists releases (
  id bigint generated always as identity primary key,
  version text not null unique,           -- e.g. 2027-03.v1
  buyer text not null,
  license_terms text not null,            -- name/version of the signed data license
  record_count int not null,
  consent_versions text[] not null,
  created_at timestamptz not null default now()
);

alter table installs enable row level security;
alter table ratings enable row level security;
alter table deletion_log enable row level security;
alter table releases enable row level security;
-- Deliberately no policies. RLS with no policies means no access for anon or authenticated users.

revoke all on installs, ratings, deletion_log, releases from anon, authenticated;

-- What may go into a release: consented, not excluded, and either never flagged or checked by a human.
create or replace view releasable with (security_invoker = true) as
  select r.* from ratings r
  where not r.excluded and (not r.needs_review or r.reviewed_at is not null);

revoke all on releasable from anon, authenticated;

create index if not exists ratings_install_idx on ratings(install_hash);
create index if not exists ratings_review_idx on ratings(needs_review) where needs_review and reviewed_at is null;
