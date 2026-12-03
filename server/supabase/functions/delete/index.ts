// POST /delete  { install_secret }
//
// Deletes every rating an install has shared and logs that the request was honored.
// Deploy with: supabase functions deploy delete --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2";
import { sha256 } from "../_shared/check.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  let body: any;
  try { body = await req.json(); } catch { return json(400, { error: "not JSON" }); }
  const secret = String(body?.install_secret ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(secret)) return json(400, { error: "bad install" });
  const install_hash = await sha256(`starcatcher-install|${secret}`);

  const { count } = await db.from("ratings").select("id", { count: "exact", head: true }).eq("install_hash", install_hash);
  const { error } = await db.from("installs").delete().eq("install_hash", install_hash); // cascades to ratings
  if (error) return json(500, { error: "could not delete" });
  await db.from("deletion_log").insert({ install_hash, records_deleted: count ?? 0 });
  await db.from("consent_events").insert({ install_hash, event: "deletion_requested" });
  return json(200, { deleted: count ?? 0 });
});
