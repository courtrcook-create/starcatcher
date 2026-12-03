/**
 * Turns rated slates into shareable records. Pure functions over the local database, so the exact
 * output can be previewed (`starcatcher share preview`) before anything is sent.
 *
 * Shape of a record, and why each part is there:
 *   role       the context the judgment was made in (requirements are the rubric)
 *   candidate  the career being judged, de-identified
 *   judgment   the rating and the reason. The reason is the most valuable field: preference data
 *              with rationales trains models far more efficiently than ratings alone
 *   slate      a random key shared by profiles rated side by side, so buyers can derive
 *              "preferred A over B in the same context" pairs
 *   outcome    what actually happened after a yes, which grounds the judgment in reality
 *   provenance how it was collected and under which consent, which buyers require in diligence
 */
import { createHash } from "node:crypto";
import type { Db, Search } from "../types.ts";
import { scrubText, generalizeLocation, generalizeEmployer, isLargeEmployer, toMonth, type ScrubContext } from "./deidentify.ts";
import type { SharingState } from "./consent.ts";

export const SCHEMA = "starcatcher.rating.v1";

export interface ShareRecord {
  schema: typeof SCHEMA;
  record_key: string;
  consent_version: string;
  rater: { role: string; years_in_hiring: string };
  role: { title: string; seniority: string; must_haves: string[]; nice_to_haves: string[]; location_region: string };
  candidate: { headline: string; employer: string; location_region: string; summary: string; evidence: string[]; concerns: string; agent_fit_score: number };
  judgment: { rating: string; rationale: string; rated_month: string | null };
  slate: { key: string; size: number; slot: number };
  outcome: { stage: string | null; month: string | null };
  provenance: { found_via: "open_web"; tool: string };
  needs_review: boolean;
}

export interface Skipped { key: string; reason: string }

/** A stable, one-way key. The same item always maps to the same key, and the key can't be reversed. */
const oneWay = (installId: string, ...parts: string[]) => createHash("sha256").update([installId, ...parts].join("|")).digest("hex").slice(0, 32);

export function buildRecords(db: Db, sharing: SharingState, opts: { onlyUnsent?: boolean } = {}): { records: ShareRecord[]; localKeys: string[]; skipped: Skipped[] } {
  const records: ShareRecord[] = [];
  const localKeys: string[] = [];   // parallel to records; stays on this machine
  const skipped: Skipped[] = [];
  if (!sharing.consentedAt || !sharing.rater || !sharing.consentVersion) return { records, localKeys, skipped };
  const consentedAt = Date.parse(sharing.consentedAt);

  const personNames = [...db.candidates.map((c) => c.fullName), ...db.leads.map((l) => l.fullName)];
  const byId = new Map(db.candidates.map((c) => [c.id, c]));

  for (const slate of db.slates) {
    const search = db.searches.find((s) => s.id === slate.searchId) as Search | undefined;
    if (!search) continue;
    const hiddenCompanies = [search.company, ...db.candidates.filter((c) => !isLargeEmployer(c.currentCompany)).map((c) => c.currentCompany ?? "")].filter((x) => x && x.length > 1);
    const ctx: ScrubContext = { personNames, hiddenCompanies };

    for (const item of slate.items) {
      const key = `${slate.id}:${item.candidateId}`;
      const c = byId.get(item.candidateId);
      if (!item.rating || !item.ratedAt || !c) continue;
      // The rules that keep this legal and clean. Each one is a hard skip, never a warning.
      if (search.share === false) { skipped.push({ key, reason: "this role is marked share: false" }); continue; }
      if (Date.parse(item.ratedAt) < consentedAt) { skipped.push({ key, reason: "rated before sharing was turned on" }); continue; }
      if (c.foundVia !== "open_web") { skipped.push({ key, reason: c.foundVia ? `found via ${c.foundVia.replace("_", " ")}, so it never leaves this machine` : "no record of how this profile was found (demo or older data)" }); continue; }
      const loc = generalizeLocation(c.location);
      if (loc.gdpr) { skipped.push({ key, reason: "based in Europe or the UK" }); continue; }

      const sent = sharing.sent[key];
      if (opts.onlyUnsent && sent && sent.outcome === (item.outcome ?? null) && sent.rating === item.rating) continue;

      const parts = [
        scrubText(c.headline, ctx), scrubText(c.summary, ctx), scrubText(c.concerns, ctx), scrubText(item.feedback, ctx),
        { text: "", needsReview: false }, ...c.evidence.map((e) => scrubText(e.claim, ctx)),
        ...search.calibration.mustHaves.map((m) => scrubText(m, ctx)), ...search.calibration.niceToHaves.map((m) => scrubText(m, ctx)),
        scrubText(search.title, ctx),
      ];
      const [headline, summary, concerns, rationale] = parts;
      const evidence = parts.slice(5, 5 + c.evidence.length);
      const mh = parts.slice(5 + c.evidence.length, 5 + c.evidence.length + search.calibration.mustHaves.length);
      const nh = parts.slice(5 + c.evidence.length + search.calibration.mustHaves.length, -1);
      const title = parts[parts.length - 1];

      records.push({
        schema: SCHEMA,
        record_key: oneWay(sharing.installId, key),
        consent_version: sharing.consentVersion,
        rater: { role: sharing.rater.role, years_in_hiring: sharing.rater.years },
        role: {
          title: title.text, seniority: scrubText(search.calibration.seniority, ctx).text,
          must_haves: mh.map((x) => x.text), nice_to_haves: nh.map((x) => x.text),
          // The role's free-text brief is never sent: a description like "12-person orchard-robotics
          // startup" can identify the hiring company on its own. Title and requirements carry the signal.
          location_region: search.calibration.locationAllow.length ? generalizeLocation(search.calibration.locationAllow.join(", ")).region : "any",
        },
        candidate: {
          headline: headline.text, employer: generalizeEmployer(c.currentCompany), location_region: loc.region,
          summary: summary.text, evidence: evidence.map((x) => x.text), concerns: concerns.text, agent_fit_score: c.fitScore,
        },
        judgment: { rating: item.rating, rationale: rationale.text, rated_month: toMonth(item.ratedAt) },
        slate: { key: oneWay(sharing.installId, slate.id), size: slate.items.length, slot: item.slot },
        outcome: { stage: item.outcome ?? null, month: toMonth(item.outcomeAt) },
        provenance: { found_via: "open_web", tool: "starcatcher/0.1" },
        needs_review: parts.some((p) => p.needsReview),
      });
      localKeys.push(key);
    }
  }
  return { records, localKeys, skipped };
}
