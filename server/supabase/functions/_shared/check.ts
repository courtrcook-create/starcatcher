// Second-line checks, run on arrival. The client already de-identified everything, but the server
// never trusts that: anything that still carries a direct identifier is rejected outright, and
// anything that looks like it might name someone is stored as needs_review and kept out of releases.

export const ACCEPTED_CONSENT_VERSIONS = new Set(["2026-12-03.v1"]);

/**
 * Fingerprint of the exact consent text (plus attestation) for each version, as shipped in
 * src/share/consent.ts. A consent is only recorded if the text the person saw matches, word for
 * word. Changing the text means a new version, a new fingerprint here, and asking people again.
 */
export const CONSENT_TEXT_SHA256: Record<string, string> = {
  "2026-12-03.v1": "c907c4a4e82a9beb568f63974e62996602efdce84e7b6d5ba823990f41517e8d",
};
export const SCHEMA = "starcatcher.rating.v1";
export const MAX_RECORDS_PER_REQUEST = 50;
export const MAX_RECORDS_PER_INSTALL_PER_DAY = 300;

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const URL_RE = /\bhttps?:\/\/|\bwww\.|linkedin\.com|github\.com\/[a-z0-9-]+/i;
const PHONE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const VENDOR = /\b(apollo(\.io)?|rocket ?reach|juicebox|zoominfo|contactout|lusha|people data labs)\b/i;

const RATINGS = new Set(["yes", "maybe", "no"]);
const OUTCOMES = new Set([null, "reached_out", "replied", "interviewed", "offer", "hired", "not_interested", "not_a_fit"]);
const ROLES = new Set(["hiring_manager", "recruiter", "founder", "other"]);
const YEARS = new Set(["0-2", "3-5", "6-10", "10+"]);

export const sha256 = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, "0")).join("");

function allText(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => allText(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => allText(x, out));
  return out;
}

/** Returns a reason to reject, or null. Rejection is for structure and hard identifiers. */
export function rejectReason(r: any): string | null {
  if (!r || typeof r !== "object") return "not an object";
  if (r.schema !== SCHEMA) return "unknown schema";
  if (!ACCEPTED_CONSENT_VERSIONS.has(r.consent_version)) return "consent version not accepted";
  if (typeof r.record_key !== "string" || !/^[a-f0-9]{32}$/.test(r.record_key)) return "bad record_key";
  if (!RATINGS.has(r.judgment?.rating)) return "bad rating";
  if (!OUTCOMES.has(r.outcome?.stage ?? null)) return "bad outcome";
  if (!ROLES.has(r.rater?.role) || !YEARS.has(r.rater?.years_in_hiring)) return "bad rater";
  if (r.provenance?.found_via !== "open_web") return "only open-web profiles are accepted";
  if (JSON.stringify(r).length > 20_000) return "too large";
  // Scan only the human-written content, never the random record key (its digits can look like a phone number).
  const text = allText({ rater: r.rater, role: r.role, candidate: r.candidate, judgment: r.judgment, outcome: r.outcome }).join("\n");
  if (EMAIL.test(text)) return "contains an email address";
  if (URL_RE.test(text)) return "contains a link";
  if (PHONE.test(text)) return "contains a phone number";
  if (VENDOR.test(text)) return "names a data vendor";
  return null;
}
