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
 *   import <search> <file.csv>
 *                        Bring in people from an export (Juicebox, LinkedIn Recruiter, a spreadsheet).
 *                        Starcatcher reviews them first on its next sourcing run.
 *   connections          Which data tools and delivery channels are switched on.
 *   remind               Post a Slack reminder for any slate left unrated for a day or more.
 *   slack-test           Send a test message to your Slack webhook.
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
import { PROVIDERS } from "./providers/index.ts";
import { readCsvFile } from "./providers/importCsv.ts";
import { slackReady, postToSlack, slateMessage, reminderMessage } from "./slack.ts";
import { normUrl } from "./guardrails.ts";
import type { Search } from "./types.ts";

// Read .env if there is one. Keys stay on this machine.
try { process.loadEnvFile(); } catch { /* no .env yet, which is fine for the demo */ }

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
      for (const s of targets) {
        const r = releaseSlate(s.id, { ignoreDay: flag("--now") });
        console.log(explain(r, s.title));
        if (r.status === "released" && slackReady()) {
          try { await postToSlack(slateMessage(s, r.slate, load().candidates)); console.log("  ✦ sent to Slack"); }
          catch (e: any) { console.log(`  ! Slack: ${e.message}`); }
        }
      }
      return;
    }
    case "remind": {
      if (!slackReady()) throw new Error("Set SLACK_WEBHOOK_URL in .env first.");
      const db = load(); const today = new Date().toISOString().slice(0, 10);
      let sent = 0;
      for (const s of db.searches) {
        const st = slateState(db, s.id);
        if (st.slate && st.unrated && st.slate.releasedOn < today) { await postToSlack(reminderMessage(s, st.unrated)); sent++; }
      }
      console.log(sent ? `✦ Sent ${sent} reminder${sent === 1 ? "" : "s"} to Slack.` : "· Nothing waiting on ratings. No reminders sent.");
      return;
    }
    case "slack-test": {
      await postToSlack({ text: "✦ Starcatcher is connected. Your daily slates will land here." });
      console.log("✦ Sent. Check your Slack channel.");
      return;
    }
    case "import": {
      const file = rest[0];
      if (!arg || !file) throw new Error("Usage: starcatcher import <search> <file.csv>");
      const db = load(); const s = findSearch(db, arg);
      const { rows, skipped, columns } = readCsvFile(file);
      if (!rows.length) throw new Error(`No usable rows. Each row needs a name and a profile link. Columns found: ${columns.join(", ") || "none"}`);
      const have = new Set([...db.leads, ...db.candidates].filter((x) => x.searchId === s.id).map((x) => normUrl(x.profileUrl)));
      let added = 0;
      for (const r of rows) {
        if (have.has(normUrl(r.profileUrl))) continue;
        db.leads.push({ id: newId(), searchId: s.id, ...r, source: flag("--source") ? String(rest[rest.indexOf("--source") + 1]) : "csv-import", createdAt: now() });
        have.add(normUrl(r.profileUrl)); added++;
      }
      save(db);
      console.log(`✦ Imported ${added} lead${added === 1 ? "" : "s"} into "${s.title}"${skipped ? `, skipped ${skipped} without a name or profile link` : ""}${rows.length - added ? `, ${rows.length - added} already there` : ""}.`);
      console.log(`  Starcatcher reviews them first on the next run: starcatcher source ${s.id.slice(0, 8)}`);
      return;
    }
    case "connections": {
      console.log("Data tools (run on your own account):");
      for (const p of PROVIDERS) console.log(`  ${p.ready() ? "✦ on " : "· off"}  ${p.label.padEnd(12)} ${p.ready() ? p.costNote : `add ${p.id.toUpperCase()}_API_KEY to .env`}`);
      console.log(`  · csv  Juicebox and other exports: starcatcher import <search> <file.csv>`);
      console.log("Delivery:");
      console.log(`  ${slackReady() ? "✦ on " : "· off"}  Slack        ${slackReady() ? "new slates post to your webhook" : "add SLACK_WEBHOOK_URL to .env"}`);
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
      console.log(`  Imported leads: ${db.leads.filter((l) => l.searchId === s.id).length}`);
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
