// POST /consent  { install_secret, event: "granted" | "withdrawn", consent_version, consent_text, attested, rater, tool_version }
//
// Records proof of consent on Arra's side. For "granted", the exact text the person saw must match
// the published fingerprint for that version, and they must have confirmed they're allowed to share.
// Deploy with: supabase functions deploy consent --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2";
import { sha256, CONSENT_TEXT_SHA256 } from "../_shared/check.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const ROLES = new Set(["hiring_manager", "recruiter", "founder", "other"]);
const YEARS = new Set(["0-2", "3-5", "6-10", "10+"]);

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  let body: any;
  try { body = await req.json(); } catch { return json(400, { error: "not JSON" }); }
  const secret = String(body?.install_secret ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(secret)) return json(400, { error: "bad install" });
  const install_hash = await sha256(`starcatcher-install|${secret}`);

  if (body.event === "withdrawn") {
    await db.from("consent_events").insert({ install_hash, event: "withdrawn", tool_version: String(body.tool_version ?? "").slice(0, 40) });
    return json(200, { recorded: "withdrawn" });
  }
  if (body.event !== "granted") return json(400, { error: "event must be granted or withdrawn" });

  const expected = CONSENT_TEXT_SHA256[body.consent_version];
  if (!expected) return json(400, { error: "unknown consent version" });
  const textHash = await sha256(String(body.consent_text ?? ""));
  if (textHash !== expected) return json(400, { error: "consent text doesn't match the published version" });
  if (body.attested !== true) return json(400, { error: "attestation required" });
  if (!ROLES.has(body.rater?.role) || !YEARS.has(body.rater?.years)) return json(400, { error: "bad rater" });

  const { data, error } = await db.from("consent_events").insert({
    install_hash, event: "granted", consent_version: body.consent_version, consent_text_sha256: textHash, attested: true,
    rater_role: body.rater.role, rater_years: body.rater.years, tool_version: String(body.tool_version ?? "").slice(0, 40),
  }).select("id,recorded_at").single();
  if (error) return json(500, { error: "could not record" });
  return json(200, { recorded: "granted", receipt: data });
});
