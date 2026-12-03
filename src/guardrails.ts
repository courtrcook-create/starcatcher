/**
 * The checks every profile passes before it is saved. These live in code, not in the prompt,
 * because a rule the model can talk itself out of is a suggestion.
 */
import type { Calibration } from "./types.ts";
import { VENDOR_NAMES } from "./providers/index.ts";

/** Normalise a URL so the same page compares equal however it was written. */
export function normUrl(u: string): string {
  return String(u ?? "").trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();
}

/**
 * Location allow-list. Short tokens like "CA" or "NY" match as whole words, so "CA" does not
 * accept "Chicago".
 */
export function locationOk(location: string | undefined, allow: string[]): boolean {
  if (!allow.length) return true;
  const l = ` ${String(location ?? "").toLowerCase()} `;
  return allow.some((a) => {
    const t = a.toLowerCase().trim();
    if (t.length <= 3) return new RegExp(`[\\s,(]${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s,)]`).test(l);
    return l.includes(t);
  });
}

export function avoided(company: string | undefined, avoid: string[]): boolean {
  const c = String(company ?? "").toLowerCase();
  return !!c && avoid.some((a) => a.trim() && c.includes(a.toLowerCase().trim()));
}

/** Words that would make Starcatcher a screener, or worse, filter on who someone is instead of what they've done. */
const PROTECTED_PROXIES = /\b(young|youthful|elderly|years old|race(?! condition)|ethnicity|ethnic|gender|female|woman|pregnan\w*|religio\w*|disabilit\w*|nationality|native speaker|culture fit|graduat(ed|ion) (in|year) (19|20)\d\d)\b/i;

export interface ProfileInput {
  full_name: string;
  profile_url: string;
  headline?: string;
  current_company?: string;
  location?: string;
  summary: string;
  evidence: { claim: string; url?: string }[];
  concerns?: string;
  fit_score: number;
  links?: Record<string, string>;
}

/**
 * Returns null if the profile can be saved, or the reason it can't. The reason goes back to the
 * agent verbatim, so it is written to be acted on.
 */
export function rejectReason(p: ProfileInput, ctx: { seenUrls: Set<string>; calibration: Calibration; existingUrls: Set<string> }): string | null {
  const url = normUrl(p.profile_url);
  if (!p.full_name?.trim()) return "missing a name";
  if (!/^[a-z0-9.-]+\.[a-z]{2,}\//.test(url)) return "not a valid profile link";
  // The big one. A link the agent never saw is a link it made up.
  if (!ctx.seenUrls.has(url)) return "that link didn't appear in any search you ran this session. Never guess or build a profile URL";
  if (ctx.existingUrls.has(url)) return "already saved on this search";
  if (!locationOk(p.location, ctx.calibration.locationAllow)) {
    return `based in "${p.location ?? "unknown"}", outside this role's location rule (${ctx.calibration.locationAllow.join(", ")})`;
  }
  if (avoided(p.current_company, ctx.calibration.avoidCompanies)) return `${p.current_company} is on this role's never-source list`;
  if (!p.summary?.trim()) return "needs a summary whose first sentence says why this person was picked";
  if (!Array.isArray(p.evidence) || !p.evidence.length) return "needs at least one specific, sourced piece of evidence";
  const text = [p.summary, p.concerns, ...p.evidence.map((e) => e.claim)].join(" ");
  if (VENDOR_NAMES.test(text)) {
    return "the write-up names a data tool. Hiring managers should only ever see \"public profiles\". Rewrite it without the tool's name";
  }
  if (PROTECTED_PROXIES.test(text)) {
    return "the write-up mentions something about who this person is rather than what they've done (age, gender, background or a proxy for one). Judge on skills and evidence only, and rewrite it";
  }
  return null;
}

/** Strip LinkedIn-hosted images and anything not https from links before saving. */
export function cleanLinks(links: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(links ?? {})) {
    const s = String(v ?? "").trim();
    if (/^https:\/\//i.test(s) && !/licdn\.com/i.test(s)) out[k.slice(0, 30)] = s;
  }
  return out;
}
