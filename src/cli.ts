#!/usr/bin/env -S npx tsx
/**
 * starcatcher <command>
 *
 *   demo                 Load a made-up role and profiles, release slate 1, open the portal. No API key needed.
 *   init <role.json>     Create a search from a role file (see examples/search.example.json).
 *   list                 Your searches.
 *   source <search>      Run a sourcing round. Starcatcher searches the web and saves evidenced profiles.
 *   release [search]     Release today's slate, if one is due. Run it daily (cron is fine).
 *   status <search>      Where a search stands: pool, slates, ratings, lessons.
 *   brief <search>       Print the exact brief Starcatcher will read next.
 *   serve                Start the portal at http://localhost:4747
 *
 * <search> can be the full id or its first few characters.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { load, save, reset, newId, now } from "./store.ts";
import { releaseSlate, slateState, findSearch, yeses, type ReleaseResult } from "./slates.ts";
import { calibrationBrief } from "./brief.ts";
import { serve } from "./server.ts";
import type { Search } from "./types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const [cmd, arg, ...rest] = process.argv.slice(2);
const flag = (f: string) => rest.includes(f) || arg === f;

function createSearch(file: string): Search {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const c = raw.calibration ?? {};
  const search: Search = {
    id: newId(), title: String(raw.title), company: String(raw.company ?? ""), brief: String(raw.brief ?? ""),
    slateSize: Math.min(10, Math.max(1, Number(raw.slateSize) || 3)), createdAt: now(),
    calibration: {
      locationAllow: c.locationAllow ?? [], avoidCompanies: c.avoidCompanies ?? [], mustHaves: c.mustHaves ?? [],
      niceToHaves: c.niceToHaves ?? [], targetCompanies: c.targetCompanies ?? [], seniority: c.seniority,
      intakeNotes: c.intakeNotes, jobDescription: c.jobDescription,
    },
  };
  const db = load(); db.searches.push(search); save(db);
  return search;
}

function explain(r: ReleaseResult, title: string): string {
  switch (r.status) {
    case "released": return `✦ Slate ${r.slate.slateNo} is out for "${title}" with ${r.slate.items.length} profiles.`;
    case "waiting_on_ratings": return `· "${title}": waiting on ${r.unrated} rating${r.unrated === 1 ? "" : "s"}. Nothing new until the slate is finished.`;
    case "already_released_today": return `· "${title}": today's slate is already out. Next one tomorrow.`;
    case "needs_more_profiles": return `! "${title}": needs ${r.need} unseen profiles, has ${r.have}. Run \`starcatcher source\` before the slate can go out.`;
  }
}

async function main() {
  switch (cmd) {
    case "demo": {
      reset();
      const search = createSearch(join(here, "../examples/search.example.json"));
      const demo = JSON.parse(readFileSync(join(here, "../examples/demo-candidates.json"), "utf8"));
      const db = load();
      for (const c of demo.candidates) db.candidates.push({ ...c, id: newId(), searchId: search.id, createdAt: now() });
      save(db);
      console.log(explain(releaseSlate(search.id), search.title));
      console.log("  Every person in the demo is made up. Rate them in the portal and watch the gate work.");
      console.log("  To release the next slate early (demo only): npm run starcatcher -- release --now");
      serve();
      return;
    }
    case "init": {
      if (!arg) throw new Error("Usage: starcatcher init <role.json>");
      const s = createSearch(arg);
      console.log(`✦ Created "${s.title}" (${s.id.slice(0, 8)}). Next: starcatcher source ${s.id.slice(0, 8)}`);
      return;
    }
    case "list": {
      const db = load();
      if (!db.searches.length) return console.log("No searches yet. Try `starcatcher demo` or `starcatcher init <role.json>`.");
      for (const s of db.searches) {
        const st = slateState(db, s.id);
        console.log(`${s.id.slice(0, 8)}  ${s.title} at ${s.company}  ·  slate ${st.slate?.slateNo ?? 0}, ${st.unrated} unrated`);
      }
      return;
    }
    case "source": {
      if (!arg) throw new Error("Usage: starcatcher source <search>");
      const s = findSearch(load(), arg);
      console.log(`✦ Starcatcher is looking for "${s.title}"...\n`);
      const { source } = await import("./agent.ts");
      console.log(`\n${await source(s)}`);
      return;
    }
    case "release": {
      const db = load();
      const targets = arg && !arg.startsWith("--") ? [findSearch(db, arg)] : db.searches;
      for (const s of targets) console.log(explain(releaseSlate(s.id, { ignoreDay: flag("--now") }), s.title));
      return;
    }
    case "status": {
      if (!arg) throw new Error("Usage: starcatcher status <search>");
      const db = load(); const s = findSearch(db, arg); const st = slateState(db, s.id);
      const pool = db.candidates.filter((c) => c.searchId === s.id).length;
      const slated = db.slates.filter((x) => x.searchId === s.id).reduce((n, x) => n + x.items.length, 0);
      console.log(`${s.title} at ${s.company}`);
      console.log(`  Pool: ${pool} found, ${pool - slated} not yet shown`);
      console.log(`  Slate ${st.slate?.slateNo ?? 0}: ${st.slate ? `${st.slate.items.length - st.unrated}/${st.slate.items.length} rated` : "none yet"}`);
      console.log(`  Yeses: ${yeses(db, s.id).map((y) => y.candidate.fullName).join(", ") || "none yet"}`);
      console.log(`  Lessons: ${db.lessons.filter((l) => l.searchId === s.id && l.active).length} active`);
      return;
    }
    case "brief": {
      if (!arg) throw new Error("Usage: starcatcher brief <search>");
      const db = load(); console.log(calibrationBrief(db, findSearch(db, arg)));
      return;
    }
    case "serve": serve(); return;
    default:
      console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0].replace(/^#!.*\n\/\*\*\n?/, "").replace(/^ \* ?/gm, ""));
  }
}

main().catch((e) => { console.error(`✦ ${e.message}`); process.exit(1); });
