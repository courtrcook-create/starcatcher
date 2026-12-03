# Arra's rating store (server side of rating sharing)

This folder is the receiving end of `starcatcher share`. It is only needed by Arra. People running Starcatcher never need it.

## Set up (one time)

1. Create a **new** Supabase project used for nothing else. Never reuse the project that holds client or candidate data.
2. Turn on two-factor login for the Supabase account and for GitHub.
3. Run `supabase/migrations/0001_ratings_store.sql`, then `0002_consent_proof.sql`, in the SQL editor.
4. Deploy the three functions:
   ```bash
   supabase link --project-ref <project-ref>
   supabase functions deploy consent --no-verify-jwt
   supabase functions deploy ingest --no-verify-jwt
   supabase functions deploy delete --no-verify-jwt
   ```
5. Put the endpoint in `src/share/client.ts` as `DEFAULT_SHARE_URL`:
   `https://<project-ref>.supabase.co/functions/v1`
6. On a paid plan, turn on daily backups (point-in-time recovery if available).

## Day to day

- **Held records:** `select * from ratings where needs_review and reviewed_at is null;` Read each one. If it's clean, set `reviewed_at = now()`. If it could identify someone, set `excluded = true`.
- **What can be released:** the `releasable` view. Nothing flagged and unchecked is in it.
- **Deletion requests** are honored automatically and logged in `deletion_log`.

## Proof of consent

`consent_events` is the record that every rating was collected with permission. It's append-only: the database refuses edits and deletions. Each rating row links to the consent event it was sent under. To show a buyer or a regulator the proof for a release:

```sql
select r.record_key, c.event, c.consent_version, c.consent_text_sha256, c.attested, c.recorded_at
from releasable r join consent_events c on c.id = r.consent_event_id;
```

The fingerprint matches the consent text for that version in this repo's history. Changing the wording means a new version in `src/share/consent.ts`, its fingerprint in `functions/_shared/check.ts` (a test fails until both match), and everyone agreeing again.

## Releasing a dataset

1. Export from `releasable` only, into a versioned snapshot (for example `2027-03.v1`).
2. Run a re-identification check on the snapshot before it leaves (have a second person, or an outside reviewer, try to identify anyone from it).
3. Sign the data license with the buyer first. See the playbook doc for the terms to include.
4. Add a row to `releases` with the buyer, license version, record count and consent versions covered.
5. Send the snapshot with its datasheet: how it was collected, what consent covered, what was removed.
