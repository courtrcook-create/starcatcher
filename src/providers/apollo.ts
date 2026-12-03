/**
 * Apollo people search. Docs: https://docs.apollo.io/reference/people-api-search
 *
 * Two steps, because Apollo's search returns no LinkedIn link:
 *   1. /mixed_people/api_search finds people. Free, but needs a master API key.
 *   2. /people/bulk_match fills in the profile link for the top few. This step uses Apollo
 *      credits, so it is capped by APOLLO_MATCH_LIMIT (default 10 a search). No emails are revealed.
 */
import { fetchJson, withHttps } from "./http.ts";
import type { PeopleProvider } from "./index.ts";

const headers = () => ({ "x-api-key": process.env.APOLLO_API_KEY!, "content-type": "application/json", "cache-control": "no-cache" });

export const apollo: PeopleProvider = {
  id: "apollo",
  label: "Apollo",
  costNote: "Search is free with a master API key. Filling in profile links uses Apollo credits (up to APOLLO_MATCH_LIMIT a search, default 10).",
  ready: () => Boolean(process.env.APOLLO_API_KEY),
  async search(q) {
    const qs = new URLSearchParams({ page: "1", per_page: String(Math.min(25, q.limit ?? 15)) });
    for (const t of q.titles ?? []) qs.append("person_titles[]", t);
    for (const l of q.locations ?? []) qs.append("person_locations[]", l);
    for (const c of q.companies ?? []) qs.append("q_organization_name", c);
    if (q.keywords?.trim()) qs.set("q_keywords", q.keywords.trim());
    const found = await fetchJson(`https://api.apollo.io/api/v1/mixed_people/api_search?${qs}`, { method: "POST", headers: headers() }, "Apollo");
    const ids: string[] = (found?.people ?? []).map((p: any) => p.id).filter(Boolean);
    const cap = Math.max(0, Number(process.env.APOLLO_MATCH_LIMIT ?? 10));
    const pick = ids.slice(0, cap);
    const out = [];
    for (let i = 0; i < pick.length; i += 10) {   // bulk_match takes up to 10 at a time
      const res = await fetchJson("https://api.apollo.io/api/v1/people/bulk_match", {
        method: "POST", headers: headers(),
        body: JSON.stringify({ details: pick.slice(i, i + 10).map((id) => ({ id })), reveal_personal_emails: false }),
      }, "Apollo");
      for (const m of res?.matches ?? []) {
        if (!m) continue;
        out.push({
          fullName: String(m.name ?? [m.first_name, m.last_name].filter(Boolean).join(" ")).trim(),
          title: m.title ?? undefined,
          company: m.organization?.name ?? undefined,
          location: [m.city, m.state, m.country].filter(Boolean).join(", ") || undefined,
          profileUrl: withHttps(m.linkedin_url) ?? "",
        });
      }
    }
    return out.filter((h) => h.fullName && h.profileUrl);
  },
};
