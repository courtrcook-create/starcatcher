import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.STARCATCHER_DATA = mkdtempSync(join(tmpdir(), "starcatcher-"));

const { load, save, reset, newId, now } = await import("../src/store.ts");
const { releaseSlate, rate } = await import("../src/slates.ts");
const { rejectReason, locationOk, normUrl } = await import("../src/guardrails.ts");
const { calibrationBrief } = await import("../src/brief.ts");

const calibration = { locationAllow: ["Oakland", "CA"], avoidCompanies: ["Acme"], mustHaves: [], niceToHaves: [], targetCompanies: [] };

function setup(poolSize: number) {
  reset();
  const db = load();
  const search = { id: newId(), title: "Test role", company: "Test Co", brief: "b", slateSize: 3, createdAt: now(), calibration };
  db.searches.push(search);
  for (let i = 0; i < poolSize; i++) {
    db.candidates.push({ id: newId(), searchId: search.id, fullName: `Person ${i}`, profileUrl: `https://example.com/p/${i}`,
      summary: "s", evidence: [{ claim: "c" }], fitScore: 5 - (i % 5), links: {}, createdAt: now() });
  }
  save(db);
  return search;
}

test("a short slate is never released", () => {
  const s = setup(2);
  assert.deepEqual(releaseSlate(s.id), { status: "needs_more_profiles", have: 2, need: 3 });
});

test("the next slate waits until every profile is rated", () => {
  const s = setup(9);
  const r = releaseSlate(s.id);
  assert.equal(r.status, "released");
  const slate = (r as any).slate;
  rate(slate.id, slate.items[0].candidateId, "yes", "shipped to the field");
  rate(slate.id, slate.items[1].candidateId, "no", "pure research");
  assert.deepEqual(releaseSlate(s.id, { ignoreDay: true }), { status: "waiting_on_ratings", unrated: 1 });
  rate(slate.id, slate.items[2].candidateId, "maybe");
  assert.equal(releaseSlate(s.id).status, "already_released_today");
  assert.equal(releaseSlate(s.id, { ignoreDay: true }).status, "released");
});

test("taking a rating back reopens the slate", () => {
  const s = setup(6);
  const slate = (releaseSlate(s.id) as any).slate;
  for (const i of slate.items) rate(slate.id, i.candidateId, "yes");
  rate(slate.id, slate.items[0].candidateId, null);
  assert.equal(releaseSlate(s.id, { ignoreDay: true }).status, "waiting_on_ratings");
});

test("nobody appears on two slates", () => {
  const s = setup(6);
  const a = (releaseSlate(s.id) as any).slate;
  for (const i of a.items) rate(a.id, i.candidateId, "maybe");
  const b = (releaseSlate(s.id, { ignoreDay: true }) as any).slate;
  const ids = new Set(a.items.map((i: any) => i.candidateId));
  assert.ok(b.items.every((i: any) => !ids.has(i.candidateId)));
});

test("the brief quotes the hiring manager's words", () => {
  const s = setup(3);
  const slate = (releaseSlate(s.id) as any).slate;
  rate(slate.id, slate.items[0].candidateId, "no", "too junior, I need someone who has owned a roadmap");
  assert.match(calibrationBrief(load(), s), /"too junior, I need someone who has owned a roadmap"/);
});

test("links Starcatcher never saw are rejected", () => {
  const seen = new Set([normUrl("https://example.com/people/real")]);
  const base = { full_name: "A", summary: "Built X.", evidence: [{ claim: "c" }], fit_score: 4, location: "Oakland, CA" };
  const ctx = { seenUrls: seen, calibration, existingUrls: new Set<string>() };
  assert.equal(rejectReason({ ...base, profile_url: "https://www.example.com/people/real/" }, ctx), null);
  assert.match(rejectReason({ ...base, profile_url: "https://example.com/people/invented" }, ctx)!, /didn't appear/);
});

test("location and never-source rules hold", () => {
  assert.equal(locationOk("Chicago, IL", ["CA"]), false);
  assert.equal(locationOk("Davis, CA", ["CA"]), true);
  const seen = new Set([normUrl("https://example.com/x")]);
  const ctx = { seenUrls: seen, calibration, existingUrls: new Set<string>() };
  const p = { full_name: "A", profile_url: "https://example.com/x", summary: "s", evidence: [{ claim: "c" }], fit_score: 4 };
  assert.match(rejectReason({ ...p, location: "Austin, TX" }, ctx)!, /location rule/);
  assert.match(rejectReason({ ...p, location: "Oakland", current_company: "Acme Robotics" }, ctx)!, /never-source/);
});

test("write-ups about who someone is, not what they did, are rejected", () => {
  const seen = new Set([normUrl("https://example.com/x")]);
  const ctx = { seenUrls: seen, calibration, existingUrls: new Set<string>() };
  const p = { full_name: "A", profile_url: "https://example.com/x", location: "Oakland", evidence: [{ claim: "c" }], fit_score: 4 };
  assert.match(rejectReason({ ...p, summary: "Young and hungry engineer." }, ctx)!, /skills and evidence/);
  assert.equal(rejectReason({ ...p, summary: "Fixed race conditions in the edge runtime." }, ctx), null);
});

test("outcomes after a yes reach the brief, ahead of ratings", async () => {
  const { setOutcome } = await import("../src/slates.ts");
  const s = setup(3);
  const slate = (releaseSlate(s.id) as any).slate;
  rate(slate.id, slate.items[0].candidateId, "yes", "shipped to the field");
  rate(slate.id, slate.items[1].candidateId, "yes");
  setOutcome(slate.id, slate.items[0].candidateId, "hired");
  setOutcome(slate.id, slate.items[1].candidateId, "not_a_fit");
  const brief = calibrationBrief(load(), s);
  assert.match(brief, /What happened after a yes/);
  assert.match(brief, /HIRED: .*shipped to the field/);
  assert.match(brief, /NOT A FIT AFTER ALL/);
});
