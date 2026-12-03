// POST /ingest  { install_secret, consent_version, records: ShareRecord[] }
//
// Validates, rate-limits and stores de-identified ratings. Deploy with:
//   supabase functions deploy ingest --no-verify-jwt
// (No login is needed to send: installs are anonymous. The function itself is the gatekeeper.)
import { createClient } from "npm:@supabase/supabase-js@2";
import { rejectReason, sha256, ACCEPTED_CONSENT_VERSIONS, MAX_RECORDS_PER_REQUEST, MAX_RECORDS_PER_INSTALL_PER_DAY } from "../_shared/check.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  const raw = await req.text();
  if (raw.length > 1_000_000) return json(413, { error: "too large" });
  let body: any;
  try { body = JSON.parse(raw); } catch { return json(400, { error: "not JSON" }); }

  const secret = String(body?.install_secret ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(secret)) return json(400, { error: "bad install" });
  if (!ACCEPTED_CONSENT_VERSIONS.has(body?.consent_version)) return json(400, { error: "consent version not accepted" });
  const records: any[] = Array.isArray(body?.records) ? body.records : [];
  if (!records.length || records.length > MAX_RECORDS_PER_REQUEST) return json(400, { error: `send 1 to ${MAX_RECORDS_PER_REQUEST} records` });

  const install_hash = await sha256(`starcatcher-install|${secret}`);

  // No consent on record, no data. The install's latest consent event must be "granted",
  // under the same version these records claim.
  const { data: consent } = await db.from("consent_events").select("id,event,consent_version").eq("install_hash", install_hash)
    .order("recorded_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle();
  if (!consent || consent.event !== "granted" || consent.consent_version !== body.consent_version) {
    return json(403, { error: "no consent on record for this install and version" });
  }

  // Rate limit: a real hiring team rates a handful a day. Hundreds a day is noise or abuse.
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await db.from("ratings").select("id", { count: "exact", head: true }).eq("install_hash", install_hash).gte("updated_at", since);
  if ((count ?? 0) + records.length > MAX_RECORDS_PER_INSTALL_PER_DAY) return json(429, { error: "daily limit reached" });

  const accepted: any[] = [];
  const rejected: { record_key?: string; reason: string }[] = [];
  for (const r of records) {
    const why = rejectReason(r);
    if (why) rejected.push({ record_key: r?.record_key, reason: why });
    else accepted.push(r);
  }

  if (accepted.length) {
    // Keep the first consent version an install ever used; only the latest one moves.
    const { data: existing } = await db.from("installs").select("install_hash").eq("install_hash", install_hash).maybeSingle();
    if (existing) await db.from("installs").update({ latest_consent_version: body.consent_version, last_seen: new Date().toISOString() }).eq("install_hash", install_hash);
    else await db.from("installs").insert({ install_hash, first_consent_version: body.consent_version, latest_consent_version: body.consent_version });
    const rows = accepted.map((r) => ({
      install_hash, record_key: r.record_key, consent_version: r.consent_version, schema: r.schema, record: r,
      needs_review: !!r.needs_review, updated_at: new Date().toISOString(), consent_event_id: consent.id,
    }));
    const { error } = await db.from("ratings").upsert(rows, { onConflict: "install_hash,record_key" });
    if (error) return json(500, { error: "could not store" });
    const { count: total } = await db.from("ratings").select("id", { count: "exact", head: true }).eq("install_hash", install_hash);
    await db.from("installs").update({ record_count: total ?? 0 }).eq("install_hash", install_hash);
  }
  return json(200, { accepted: accepted.length, held: accepted.filter((r) => r.needs_review).length, rejected });
});
