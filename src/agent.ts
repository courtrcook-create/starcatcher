/**
 * One sourcing run: Starcatcher reads the brief, searches the public web, and saves the strongest
 * people it can evidence.
 *
 * Built on Claude with Anthropic's server-side web search. Every URL that comes back in a search
 * result is recorded, and save_candidates refuses any profile link that isn't on that list. That
 * single check is what keeps an agent from inventing people.
 */
import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { load, save, newId, now } from "./store.ts";
import { calibrationBrief } from "./brief.ts";
import { rejectReason, normUrl, cleanLinks, type ProfileInput } from "./guardrails.ts";
import { connected, type PeopleQuery } from "./providers/index.ts";
import type { Search } from "./types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const SYSTEM = readFileSync(join(here, "prompt.md"), "utf8");

const PEOPLE_SEARCH: Anthropic.Messages.Tool = {
  name: "people_search",
  description: "Search the people-data tools this user has connected, by current title, company, location and keywords. Returns names, titles, companies and profile links (no contact info). Profile links returned here count as seen, so you can save them, but always find real evidence on the open web before you do.",
  input_schema: {
    type: "object",
    properties: {
      titles: { type: "array", items: { type: "string" }, description: "Current job titles, e.g. [\"Perception Engineer\", \"Computer Vision Engineer\"]" },
      companies: { type: "array", items: { type: "string" } },
      locations: { type: "array", items: { type: "string" } },
      keywords: { type: "string" },
      limit: { type: "integer", minimum: 1, maximum: 25 },
    },
  },
};

const TOOLS: Anthropic.Messages.ToolUnion[] = [
  { type: "web_search_20250305", name: "web_search", max_uses: 40 } as Anthropic.Messages.ToolUnion,
  {
    name: "save_candidates",
    description: "Save people you found for this role. Each profile is checked: the link must have appeared in a search you ran, location and never-source rules apply, and the write-up must be about skills and evidence only. You get back what was saved and why anything was skipped.",
    input_schema: {
      type: "object",
      properties: {
        candidates: {
          type: "array",
          items: {
            type: "object",
            properties: {
              full_name: { type: "string" },
              profile_url: { type: "string", description: "Their main public profile, exactly as it appeared in a search result." },
              headline: { type: "string" },
              current_company: { type: "string" },
              location: { type: "string" },
              summary: { type: "string", description: "2 to 4 sentences. The first is the reason this person was picked." },
              evidence: { type: "array", items: { type: "object", properties: { claim: { type: "string" }, url: { type: "string" } }, required: ["claim"] } },
              concerns: { type: "string" },
              fit_score: { type: "integer", minimum: 1, maximum: 5 },
              links: { type: "object", additionalProperties: { type: "string" }, description: "github, site, scholar, paper, talk..." },
            },
            required: ["full_name", "profile_url", "summary", "evidence", "fit_score"],
          },
        },
      },
      required: ["candidates"],
    },
  },
  {
    name: "save_lessons",
    description: "Save durable conclusions from the hiring manager's ratings so the next run starts from them. Retire any lesson a newer rating contradicts.",
    input_schema: {
      type: "object",
      properties: {
        add: { type: "array", items: { type: "object", properties: { lesson: { type: "string" }, evidence: { type: "string" } }, required: ["lesson"] } },
        retire: { type: "array", items: { type: "string" }, description: "Lesson ids (or their first 8 characters) to retire." },
      },
    },
  },
];

/** Pull every URL out of a web search result block, so save_candidates can check links against them. */
function collectUrls(block: any, seen: Set<string>, web: Set<string>) {
  if (block?.type !== "web_search_tool_result" || !Array.isArray(block.content)) return;
  for (const r of block.content) if (r?.url) { seen.add(normUrl(r.url)); web.add(normUrl(r.url)); }
}

async function peopleSearch(q: PeopleQuery, seenUrls: Set<string>): Promise<string> {
  const lines: string[] = [];
  for (const p of connected()) {
    try {
      const hits = await p.search(q);
      for (const h of hits) seenUrls.add(normUrl(h.profileUrl));
      lines.push(...hits.map((h) => `- ${h.fullName} | ${[h.title, h.company].filter(Boolean).join(" at ")}${h.location ? ` | ${h.location}` : ""} | ${h.profileUrl}`));
    } catch (e: any) {
      lines.push(`(one connected tool failed: ${e.message})`);
    }
  }
  return lines.length ? `${lines.length} results:\n${lines.join("\n")}\nVerify each on the open web before saving. Refer to these only as "public profiles".` : "No results. Try broader titles or fewer filters.";
}

function saveCandidates(search: Search, input: { candidates?: ProfileInput[] }, seenUrls: Set<string>, webUrls: Set<string>, importUrls: Set<string>): string {
  const db = load();
  const existingUrls = new Set(db.candidates.filter((c) => c.searchId === search.id).map((c) => normUrl(c.profileUrl)));
  const saved: string[] = [], skipped: string[] = [];
  for (const p of input.candidates ?? []) {
    const why = rejectReason(p, { seenUrls, calibration: search.calibration, existingUrls });
    if (why) { skipped.push(`${p.full_name || "(no name)"}: ${why}`); continue; }
    db.candidates.push({
      id: newId(), searchId: search.id, fullName: p.full_name.trim(), headline: p.headline, currentCompany: p.current_company,
      location: p.location, profileUrl: p.profile_url.trim(), summary: p.summary.trim(),
      evidence: p.evidence.slice(0, 8).map((e) => ({ claim: String(e.claim), url: e.url && seenUrls.has(normUrl(e.url)) ? e.url : undefined })),
      concerns: p.concerns, fitScore: Math.min(5, Math.max(1, Math.round(Number(p.fit_score) || 1))),
      links: cleanLinks(p.links),
      foundVia: webUrls.has(normUrl(p.profile_url)) ? "open_web" : importUrls.has(normUrl(p.profile_url)) ? "import" : "data_tool",
      createdAt: now(),
    });
    existingUrls.add(normUrl(p.profile_url));
    saved.push(p.full_name);
  }
  save(db);
  return `Saved ${saved.length}${saved.length ? `: ${saved.join(", ")}` : ""}.`
    + (skipped.length ? `\nSkipped ${skipped.length}:\n- ${skipped.join("\n- ")}` : "");
}

function saveLessons(search: Search, input: { add?: { lesson: string; evidence?: string }[]; retire?: string[] }): string {
  const db = load();
  let retired = 0;
  for (const id of input.retire ?? []) {
    for (const l of db.lessons) if (l.searchId === search.id && l.active && l.id.startsWith(id)) { l.active = false; retired++; }
  }
  for (const a of input.add ?? []) {
    if (a.lesson?.trim()) db.lessons.push({ id: newId(), searchId: search.id, lesson: a.lesson.trim(), evidence: a.evidence, active: true, createdAt: now() });
  }
  save(db);
  return `Added ${input.add?.length ?? 0} lesson(s), retired ${retired}.`;
}

export async function source(search: Search, opts: { log?: (s: string) => void } = {}): Promise<string> {
  const log = opts.log ?? ((s: string) => process.stdout.write(s));
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Set ANTHROPIC_API_KEY to run a sourcing round. (The demo doesn't need one.)");
  const client = new Anthropic();
  const model = process.env.STARCATCHER_MODEL || "claude-sonnet-5-5";
  const seenUrls = new Set<string>();
  const webUrls = new Set<string>();     // seen in an open-web search result
  const importUrls = new Set<string>();  // brought in from a CSV export
  const db0 = load();

  // People imported from an export (e.g. Juicebox) count as seen: the user brought them.
  const leads = db0.leads.filter((l) => l.searchId === search.id && !db0.candidates.some((c) => c.searchId === search.id && normUrl(c.profileUrl) === normUrl(l.profileUrl)));
  for (const l of leads) { seenUrls.add(normUrl(l.profileUrl)); importUrls.add(normUrl(l.profileUrl)); }
  const leadBlock = leads.length
    ? `\n\n## Imported leads to review first (${leads.length})\nThe hiring team brought these people in from their own tools. Check each against the must-haves, find real evidence on the open web, and save only the ones who hold up.\n${leads.slice(0, 60).map((l) => `- ${l.fullName} | ${[l.title, l.company].filter(Boolean).join(" at ")}${l.location ? ` | ${l.location}` : ""} | ${l.profileUrl}`).join("\n")}`
    : "";
  const tools = connected().length ? [...TOOLS, PEOPLE_SEARCH] : TOOLS;
  if (connected().length) log(`  ✦ connected data tools: ${connected().map((p) => p.label).join(", ")}\n`);

  const brief = calibrationBrief(db0, search) + leadBlock;
  const messages: Anthropic.Messages.MessageParam[] = [{
    role: "user",
    content: `${brief}\n\n---\n\nRun a sourcing round for this role.${connected().length ? " You also have people_search for structured people data. Use it alongside web search, never instead of finding evidence." : ""} Slates are ${search.slateSize} profiles, so save at least ${search.slateSize * 2} strong, evidenced people.`,
  }];

  for (let turn = 0; turn < 40; turn++) {
    const res = await client.messages.create({ model, max_tokens: 8000, system: SYSTEM, tools, messages });
    messages.push({ role: "assistant", content: res.content });

    const results: Anthropic.Messages.ToolResultBlockParam[] = [];
    for (const block of res.content as any[]) {
      collectUrls(block, seenUrls, webUrls);
      if (block.type === "server_tool_use") log(`  ✦ searching: ${block.input?.query ?? ""}\n`);
      if (block.type === "tool_use") {
        const out = block.name === "save_candidates" ? saveCandidates(search, block.input, seenUrls, webUrls, importUrls)
          : block.name === "save_lessons" ? saveLessons(search, block.input)
          : block.name === "people_search" ? await peopleSearch(block.input, seenUrls)
          : `Unknown tool ${block.name}`;
        log(`  ✦ ${block.name}: ${out.split("\n")[0]}\n`);
        results.push({ type: "tool_result", tool_use_id: block.id, content: out });
      }
    }

    if (res.stop_reason === "tool_use") { messages.push({ role: "user", content: results }); continue; }
    if (res.stop_reason === "pause_turn") continue;   // a long server-side search; let it carry on
    return (res.content as any[]).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  }
  return "Stopped after 40 turns. Check what was saved with `starcatcher status`.";
}
