/**
 * Sends de-identified records to Arra's collection endpoint, and asks for deletion.
 *
 * The install ID never leaves this machine in a form that can be looked up: the server only ever
 * stores a one-way hash of it. Sending the raw ID over HTTPS proves this install owns its records,
 * which is how `share delete` works without accounts, emails or names.
 */
import { load } from "../store.ts";
import { buildRecords } from "./records.ts";
import { loadSharing, saveSharing, sharingActive, CONSENT_VERSION, consentRecordText, TOOL_VERSION, type SharingState } from "./consent.ts";

/** Arra's live collection endpoint (a separate, locked-down Supabase project). Override for testing with STARCATCHER_SHARE_URL. */
export const DEFAULT_SHARE_URL = "https://hjsqfpwomdivybjfgbpz.supabase.co/functions/v1";
export const shareUrl = () => (process.env.STARCATCHER_SHARE_URL || DEFAULT_SHARE_URL).replace(/\/+$/, "");

async function post(path: string, body: unknown): Promise<any> {
  const base = shareUrl();
  if (!base) throw new Error("Rating sharing isn't open yet. Nothing was sent.");
  if (!/^https:\/\//.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) throw new Error("The sharing endpoint must use https.");
  const res = await fetch(`${base}${path}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`The sharing endpoint said ${res.status}: ${text.slice(0, 200)}`);
  try { return JSON.parse(text); } catch { return {}; }
}

/**
 * Record this install's consent with Arra, once per version, and keep Arra's receipt locally.
 * Nothing is ever sent until this succeeds: the server refuses ratings without consent on record.
 */
export async function ensureConsentRecorded(sharing: SharingState): Promise<SharingState> {
  if (sharing.consentReceipt?.version === CONSENT_VERSION) return sharing;
  const res = await post("/consent", {
    install_secret: sharing.installId, event: "granted", consent_version: CONSENT_VERSION,
    consent_text: consentRecordText(), attested: true, rater: sharing.rater, tool_version: TOOL_VERSION,
  });
  sharing.consentReceipt = { id: Number(res?.receipt?.id), recorded_at: String(res?.receipt?.recorded_at ?? new Date().toISOString()), version: CONSENT_VERSION };
  saveSharing(sharing);
  return sharing;
}

/** Tell Arra this install withdrew. If Arra can't be reached, it's queued and retried. */
export async function recordWithdrawal(): Promise<boolean> {
  const sharing = loadSharing();
  if (!shareUrl()) { sharing.pendingWithdrawal = !!sharing.consentReceipt; saveSharing(sharing); return false; }
  try {
    await post("/consent", { install_secret: sharing.installId, event: "withdrawn", tool_version: TOOL_VERSION });
    sharing.pendingWithdrawal = false; sharing.consentReceipt = null; saveSharing(sharing);
    return true;
  } catch {
    sharing.pendingWithdrawal = true; saveSharing(sharing);
    return false;
  }
}

export async function sendPending(): Promise<{ sent: number; held: number; skipped: number }> {
  let sharing = loadSharing();
  if (!sharingActive(sharing)) return { sent: 0, held: 0, skipped: 0 };
  sharing = await ensureConsentRecorded(sharing);
  const db = load();
  const { records, localKeys, skipped } = buildRecords(db, sharing, { onlyUnsent: true });
  if (!records.length) return { sent: 0, held: 0, skipped: skipped.length };
  const res = await post("/ingest", { install_secret: sharing.installId, consent_version: CONSENT_VERSION, records });
  const now = new Date().toISOString();
  // Anything the server turned away isn't marked as sent, so it's never silently counted.
  const rejectedKeys = new Set<string>((res?.rejected ?? []).map((x: any) => x?.record_key).filter(Boolean));
  records.forEach((r, i) => { if (!rejectedKeys.has(r.record_key)) sharing.sent[localKeys[i]] = { at: now, outcome: r.outcome.stage, rating: r.judgment.rating }; });
  saveSharing(sharing);
  return { sent: Number(res?.accepted ?? records.length - rejectedKeys.size), held: Number(res?.held ?? records.filter((r) => r.needs_review).length), skipped: skipped.length };
}

export async function requestDeletion(): Promise<void> {
  const sharing = loadSharing();
  await post("/delete", { install_secret: sharing.installId });
  sharing.sent = {}; sharing.consentReceipt = null; sharing.pendingWithdrawal = false;
  saveSharing(sharing);
}
