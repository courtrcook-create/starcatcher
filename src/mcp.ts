#!/usr/bin/env -S npx tsx
/**
 * Starcatcher as an MCP server, so you can run it from inside Claude (or any MCP client).
 *
 *   "Start a Starcatcher search for a founding CV engineer in SF"
 *   "Show me today's slate"
 *   "Yes to Maya, she's shipped on edge hardware. No to the other two, pure research."
 *
 * Same engine, same rules as the CLI and the portal: three profiles a day, nothing new until the
 * slate is rated, and the hiring manager's own words are what Starcatcher learns from.
 *
 * Runs over stdio. Your data stays on your machine, in ~/.starcatcher unless STARCATCHER_DATA says otherwise.
 * Sharing ratings with Arra can only be switched on from the CLI (`starcatcher share on`), by a person.
 */
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

// stdout belongs to the MCP protocol. Anything else that prints goes to stderr.
console.log = console.error;
try { process.loadEnvFile(); } catch { /* keys come from the MCP client's env block */ }
// The Claude Desktop extension passes its settings through. A key left blank there can arrive empty or as an
// unfilled placeholder, and either way it means "no key yet", which is fine for the demo.
for (const k of ["ANTHROPIC_API_KEY"]) {
  const v = process.env[k]?.trim();
  if (!v || v.startsWith("${")) delete process.env[k];
}
// An MCP client starts us from a folder we don't control, so keep data in one predictable place.
process.env.STARCATCHER_DATA ||= join(homedir(), ".starcatcher");

const { load, save, newId, now } = await import("./store.ts");
const { releaseSlate, slateState, findSearch, yeses, rate, setOutcome, latestSlate } = await import("./slates.ts");
const { calibrationBrief } = await import("./brief.ts");
const { readCsvFile } = await import("./providers/importCsv.ts");
const { normUrl } = await import("./guardrails.ts");
const { sharingActive } = await import("./share/consent.ts");
const { shareUrl, sendPending } = await import("./share/client.ts");
const { OUTCOMES } = await import("./types.ts");
type Search = import("./types.ts").Search;

declare const __STARCATCHER_VERSION__: string | undefined;   // set by scripts/build.mjs
const here = dirname(fileURLToPath(import.meta.url));
const DEMO_COMPANY = "Northlight Robotics";
const sourcing = new Map<string, { startedAt: string; done?: string; error?: string }>();

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const fail = (e: unknown) => ({ content: [{ type: "text" as const, text: `✦ ${(e as Error)?.message ?? e}` }], isError: true });
const safe = <A,>(fn: (a: A) => Promise<ReturnType<typeof text>> | ReturnType<typeof text>) =>
  async (a: A) => { try { return await fn(a); } catch (e) { return fail(e); } };

function slateCards(search: Search): string {
  const db = load();
  const slate = latestSlate(db, search.id);
  if (!slate) return `No slate yet for "${search.title}". Run a sourcing round, then release one.`;
  const byId = new Map(db.candidates.map((c) => [c.id, c]));
  const st = slateState(db, search.id);
  const cards = slate.items.map((i) => {
    const c = byId.get(i.candidateId)!;
    // No fit score: the hiring manager sees reasons, not grades.
    return [
      `### ${i.slot}. ${c.fullName}${c.headline ? `, ${c.headline}` : ""}${c.currentCompany ? ` at ${c.currentCompany}` : ""}`,
      `candidate_id: ${c.id}`,
      c.location ? `Location: ${c.location}` : "",
      `Profile: ${c.profileUrl}`,
      "", c.summary,
      ...(c.evidence ?? []).map((e) => `- ${e.claim}${e.url ? ` (${e.url})` : ""}`),
      c.concerns ? `\nConcerns: ${c.concerns}` : "",
      `\nRating: ${i.rating ?? "not rated yet"}${i.feedback ? ` — "${i.feedback}"` : ""}`,
    ].filter((l) => l !== "").join("\n");
  });
  return [
    `## ${search.title} at ${search.company}: slate ${slate.slateNo} (${slate.releasedOn})`,
    `slate_id: ${slate.id}`,
    st.unrated ? `${st.unrated} of ${slate.items.length} still need a rating. Nothing new arrives until all are rated.` : "Fully rated. The next slate can go out tomorrow.",
    "", ...cards,
  ].join("\n\n");
}

function releaseText(search: Search, r: ReturnType<typeof releaseSlate>): string {
  switch (r.status) {
    case "released": return `✦ Slate ${r.slate.slateNo} is out.\n\n${slateCards(search)}`;
    case "waiting_on_ratings": return `Waiting on ${r.unrated} rating${r.unrated === 1 ? "" : "s"}. Nothing new until this slate is finished.\n\n${slateCards(search)}`;
    case "already_released_today": return `Today's slate is already out. The next one comes tomorrow.\n\n${slateCards(search)}`;
    case "needs_more_profiles": return `Needs ${r.need} unseen profiles and has ${r.have}. Run starcatcher_source first.`;
  }
}

const server = new McpServer(
  { name: "starcatcher", version: typeof __STARCATCHER_VERSION__ === "string" ? __STARCATCHER_VERSION__ : "dev" },
  {
    instructions: [
      "Starcatcher is an AI sourcer that sends three calibrated profiles a day for a role and learns from the hiring manager's yes / maybe / no ratings.",
      "Its rules are the product, so keep them: one slate a day, nothing new until the current slate is fully rated, and never present a fit score.",
      "When the user rates someone, always ask for or pass along a short reason in their own words. The reason is what Starcatcher learns from.",
      "Starcatcher never contacts candidates. A yes means a human recruiter reaches out.",
      "New users can try it with starcatcher_load_demo, which needs no API key and uses made-up people.",
    ].join(" "),
  },
);

server.registerTool("starcatcher_load_demo", {
  title: "Load the demo",
  description: "Load a made-up founding computer vision role with made-up profiles and release slate 1. No API key needed. Use this when someone wants to try Starcatcher.",
  inputSchema: {},
}, safe(() => {
  const db = load();
  const existing = db.searches.find((s) => s.company === DEMO_COMPANY);
  if (existing) return text(`The demo is already loaded.\n\n${slateCards(existing)}`);
  const role = JSON.parse(readFileSync(join(here, "../examples/search.example.json"), "utf8"));
  const search = createSearch(role);
  const demo = JSON.parse(readFileSync(join(here, "../examples/demo-candidates.json"), "utf8"));
  const db2 = load();
  for (const c of demo.candidates) db2.candidates.push({ ...c, id: newId(), searchId: search.id, createdAt: now() });
  save(db2);
  return text(`Everyone in the demo is made up. Rate them and watch the gate work.\n\n${releaseText(search, releaseSlate(search.id))}`);
}));

function createSearch(raw: any): Search {
  const c = raw.calibration ?? raw;
  const search: Search = {
    id: newId(), title: String(raw.title), company: String(raw.company ?? ""), brief: String(raw.brief ?? ""),
    slateSize: Math.min(10, Math.max(1, Number(raw.slateSize ?? raw.slate_size) || 3)), createdAt: now(),
    calibration: {
      locationAllow: c.locationAllow ?? c.location_allow ?? [], avoidCompanies: c.avoidCompanies ?? c.avoid_companies ?? [],
      mustHaves: c.mustHaves ?? c.must_haves ?? [], niceToHaves: c.niceToHaves ?? c.nice_to_haves ?? [],
      targetCompanies: c.targetCompanies ?? c.target_companies ?? [], seniority: c.seniority,
      intakeNotes: c.intakeNotes ?? c.intake_notes, jobDescription: c.jobDescription ?? c.job_description,
    },
  };
  const db = load(); db.searches.push(search); save(db);
  return search;
}

server.registerTool("starcatcher_create_search", {
  title: "Start a search",
  description: "Create a new search for a role. Ask the user for the must-haves and any location limits before calling. Intake notes are best in the hiring manager's own words.",
  inputSchema: {
    title: z.string().describe("Role title"),
    company: z.string().describe("Hiring company"),
    brief: z.string().describe("A few sentences on the role and what the person will own"),
    must_haves: z.array(z.string()).default([]),
    nice_to_haves: z.array(z.string()).default([]),
    location_allow: z.array(z.string()).default([]).describe("RULE. If set, anyone based elsewhere is rejected"),
    avoid_companies: z.array(z.string()).default([]).describe("RULE. Never source from these. Include the hiring company itself"),
    target_companies: z.array(z.string()).default([]).describe("Where to look first"),
    seniority: z.string().optional(),
    intake_notes: z.string().optional(),
    job_description: z.string().optional(),
    slate_size: z.number().int().min(1).max(10).default(3),
  },
}, safe((a) => {
  const s = createSearch(a);
  return text(`✦ Created "${s.title}" (search_id ${s.id}). Next, run starcatcher_source to go looking.`);
}));

server.registerTool("starcatcher_list_searches", {
  title: "List searches",
  description: "List every search and where each stands.",
  inputSchema: {},
}, safe(() => {
  const db = load();
  if (!db.searches.length) return text("No searches yet. Try starcatcher_load_demo, or starcatcher_create_search for a real role.");
  return text(db.searches.map((s) => {
    const st = slateState(db, s.id);
    const job = sourcing.get(s.id);
    return `- ${s.title} at ${s.company} (search_id ${s.id}): slate ${st.slate?.slateNo ?? 0}, ${st.unrated} unrated${job && !job.done && !job.error ? ", sourcing now" : ""}`;
  }).join("\n"));
}));

server.registerTool("starcatcher_source", {
  title: "Run a sourcing round",
  description: "Starcatcher searches the open web for evidenced profiles for a search. Takes a few minutes and runs in the background, so check back with starcatcher_status. Needs ANTHROPIC_API_KEY.",
  inputSchema: { search: z.string().describe("search_id, or its first few characters") },
}, safe(async ({ search }) => {
  const s = findSearch(load(), search);
  const job = sourcing.get(s.id);
  if (job && !job.done && !job.error) return text(`Already sourcing for "${s.title}" since ${job.startedAt}. Check starcatcher_status.`);
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Sourcing needs ANTHROPIC_API_KEY in the MCP server's env. The demo doesn't.");
  const { source } = await import("./agent.ts");
  const entry: { startedAt: string; done?: string; error?: string } = { startedAt: now() };
  sourcing.set(s.id, entry);
  source(s, { log: (line) => process.stderr.write(line) })
    .then((summary) => { entry.done = summary || "Done."; })
    .catch((e) => { entry.error = e?.message ?? String(e); });
  return text(`✦ Starcatcher is looking for "${s.title}". This takes a few minutes. Ask for starcatcher_status to see how it's going.`);
}));

server.registerTool("starcatcher_status", {
  title: "Search status",
  description: "Where a search stands: pool size, current slate, yeses, lessons learned, and whether a sourcing round is running.",
  inputSchema: { search: z.string() },
}, safe(({ search }) => {
  const db = load(); const s = findSearch(db, search); const st = slateState(db, s.id);
  const pool = db.candidates.filter((c) => c.searchId === s.id).length;
  const slated = db.slates.filter((x) => x.searchId === s.id).reduce((n, x) => n + x.items.length, 0);
  const job = sourcing.get(s.id);
  return text([
    `${s.title} at ${s.company}`,
    `Pool: ${pool} found, ${pool - slated} not yet shown`,
    `Slate ${st.slate?.slateNo ?? 0}: ${st.slate ? `${st.slate.items.length - st.unrated}/${st.slate.items.length} rated` : "none yet"}`,
    `Yeses: ${yeses(db, s.id).map((y) => y.candidate.fullName).join(", ") || "none yet"}`,
    `Lessons: ${db.lessons.filter((l) => l.searchId === s.id && l.active).length} active`,
    job ? `Sourcing: ${job.error ? `stopped with an error: ${job.error}` : job.done ? `finished. ${job.done}` : `running since ${job.startedAt}`}` : "",
  ].filter(Boolean).join("\n"));
}));

server.registerTool("starcatcher_release_slate", {
  title: "Release today's slate",
  description: "Release today's slate if one is due. It won't release while the current slate has unrated profiles, or twice in one day.",
  inputSchema: {
    search: z.string(),
    skip_day_wait: z.boolean().default(false).describe("Demo only: release the next slate today instead of tomorrow"),
  },
}, safe(async ({ search, skip_day_wait }) => {
  const s = findSearch(load(), search);
  // The one-a-day rhythm is a rule. Skipping it is allowed only to show the demo.
  const r = releaseSlate(s.id, { ignoreDay: skip_day_wait && s.company === DEMO_COMPANY });
  let note = "";
  if (r.status === "released" && sharingActive() && shareUrl()) {
    try { const sent = await sendPending(); if (sent.sent) note = `\n\n✦ Shared ${sent.sent} anonymized rating${sent.sent === 1 ? "" : "s"} with Arra.`; }
    catch (e: any) { note = `\n\nSharing: ${e.message}`; }
  }
  return text(releaseText(s, r) + note);
}));

server.registerTool("starcatcher_get_slate", {
  title: "Show the current slate",
  description: "Show the current slate for a search: each profile's reason for being picked, evidence with links, concerns, and any rating so far.",
  inputSchema: { search: z.string() },
}, safe(({ search }) => text(slateCards(findSearch(load(), search)))));

server.registerTool("starcatcher_rate", {
  title: "Rate a profile",
  description: "Rate one profile on the current slate yes, maybe or no, with the reason in the user's own words. Pass rating null to take a rating back.",
  inputSchema: {
    slate_id: z.string(),
    candidate_id: z.string(),
    rating: z.enum(["yes", "maybe", "no"]).nullable(),
    feedback: z.string().optional().describe("Why, in the hiring manager's words. This is what Starcatcher learns from"),
  },
}, safe(({ slate_id, candidate_id, rating, feedback }) => {
  const slate = rate(slate_id, candidate_id, rating, feedback ?? null);
  const unrated = slate.items.filter((i) => !i.rating).length;
  const name = load().candidates.find((c) => c.id === candidate_id)?.fullName ?? "That profile";
  return text(`✦ ${name}: ${rating ?? "rating cleared"}${feedback ? ` ("${feedback}")` : ""}.`
    + (unrated ? ` ${unrated} left on this slate.` : " Slate fully rated. Starcatcher will use every word of it, and the next slate can go out tomorrow.")
    + (rating === "yes" ? " A yes means a human recruiter reaches out. Starcatcher never contacts anyone." : ""));
}));

server.registerTool("starcatcher_set_outcome", {
  title: "Record what happened after a yes",
  description: `Record what happened with someone who got a yes. Outcomes count for more than any rating. One of: ${OUTCOMES.join(", ")}.`,
  inputSchema: {
    slate_id: z.string(),
    candidate_id: z.string(),
    outcome: z.enum(OUTCOMES as [string, ...string[]]).nullable(),
  },
}, safe(({ slate_id, candidate_id, outcome }) => {
  setOutcome(slate_id, candidate_id, outcome as any);
  return text(`✦ Outcome saved: ${outcome ?? "cleared"}.`);
}));

server.registerTool("starcatcher_brief", {
  title: "Show the calibration brief",
  description: "Show the exact brief Starcatcher will read before its next sourcing round, including the hiring manager's quoted feedback and saved lessons.",
  inputSchema: { search: z.string() },
}, safe(({ search }) => { const db = load(); return text(calibrationBrief(db, findSearch(db, search))); }));

server.registerTool("starcatcher_import_csv", {
  title: "Import leads from a CSV",
  description: "Bring in people from an export (Juicebox, LinkedIn Recruiter, a spreadsheet) by file path. Starcatcher checks them on the open web first on its next sourcing round.",
  inputSchema: { search: z.string(), file_path: z.string().describe("Absolute path to the CSV on this computer") },
}, safe(({ search, file_path }) => {
  const db = load(); const s = findSearch(db, search);
  const { rows, skipped, columns } = readCsvFile(file_path);
  if (!rows.length) throw new Error(`No usable rows. Each row needs a name and a profile link. Columns found: ${columns.join(", ") || "none"}`);
  const have = new Set([...db.leads, ...db.candidates].filter((x) => x.searchId === s.id).map((x) => normUrl(x.profileUrl)));
  let added = 0;
  for (const r of rows) {
    if (have.has(normUrl(r.profileUrl))) continue;
    db.leads.push({ id: newId(), searchId: s.id, ...r, source: "csv-import", createdAt: now() });
    have.add(normUrl(r.profileUrl)); added++;
  }
  save(db);
  return text(`✦ Imported ${added} lead${added === 1 ? "" : "s"} into "${s.title}"${skipped ? `, skipped ${skipped} without a name or profile link` : ""}. They're reviewed first on the next sourcing round.`);
}));

let portal: ReturnType<typeof import("./server.ts").serve> | null = null;
server.registerTool("starcatcher_open_portal", {
  title: "Open the rating portal",
  description: "Start the Starcatcher portal at http://localhost:4747 for a hiring manager who would rather rate on cards than in chat.",
  inputSchema: {},
}, safe(async () => {
  if (!portal) { const { serve } = await import("./server.ts"); portal = serve(); }
  return text("✦ The portal is running at http://localhost:4747");
}));

await server.connect(new StdioServerTransport());
