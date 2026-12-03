/**
 * RocketReach people search. Docs: https://docs.rocketreach.co/reference/people-search-api
 * Search itself doesn't use lookup credits on RocketReach's current plans, and returns no contact info.
 */
import { fetchJson, withHttps } from "./http.ts";
import type { PeopleProvider } from "./index.ts";

const loc = (p: any) => p.location || [p.city, p.region, p.country_code ?? p.country].filter(Boolean).join(", ") || undefined;

export const rocketreach: PeopleProvider = {
  id: "rocketreach",
  label: "RocketReach",
  costNote: "People search doesn't use lookup credits. No contact info is pulled.",
  ready: () => Boolean(process.env.ROCKETREACH_API_KEY),
  async search(q) {
    const query: Record<string, string[]> = {};
    if (q.titles?.length) query.current_title = q.titles;
    if (q.companies?.length) query.current_employer = q.companies;
    if (q.locations?.length) query.location = q.locations;
    if (q.keywords?.trim()) query.keyword = [q.keywords.trim()];
    const body = { query, start: 1, page_size: Math.min(25, q.limit ?? 15) };
    const data = await fetchJson("https://api.rocketreach.co/api/v2/person/search", {
      method: "POST",
      headers: { "Api-Key": process.env.ROCKETREACH_API_KEY!, "content-type": "application/json" },
      body: JSON.stringify(body),
    }, "RocketReach");
    const rows: any[] = data?.profiles ?? data?.results ?? [];
    return rows.map((p) => ({
      fullName: String(p.name ?? [p.first_name, p.last_name].filter(Boolean).join(" ")).trim(),
      title: p.current_title ?? undefined,
      company: p.current_employer ?? undefined,
      location: loc(p),
      profileUrl: withHttps(p.linkedin_url) ?? "",
    })).filter((h) => h.fullName && h.profileUrl);
  },
};
