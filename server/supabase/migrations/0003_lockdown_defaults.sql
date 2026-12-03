-- Nothing created in the future is exposed by default: Supabase normally grants new tables,
-- views, functions and sequences in public to anon and authenticated. Turn that off.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;

-- The append-only trigger function is internal. Nobody outside needs to call it.
revoke execute on function public.consent_events_append_only() from anon, authenticated, public;

-- Belt and braces on what exists today.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
