import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.STARCATCHER_DATA = mkdtempSync(join(tmpdir(), "starcatcher-share-"));

const { load, save, reset, newId, now } = await import("../src/store.ts");
const { releaseSlate, rate, setOutcome } = await import("../src/slates.ts");
const { scrubText, generalizeLocation, generalizeEmployer } = await import("../src/share/deidentify.ts");
const { buildRecords } = await import("../src/share/records.ts");
const { saveSharing, loadSharing, CONSENT_VERSION } = await import("../src/share/consent.ts");
const { rejectReason: serverReject } = await import("../server/supabase/functions/_shared/check.ts");

const ctx = { personNames: ["Mara Lindqvist", "Dev Raghunathan"], hiddenCompanies: ["Northlight Robotics", "Furrow Autonomy"] };

test("names go, including first names on their own and possessives", () => {
  const r = scrubText("Mara Lindqvist built it. Mara's model beat Dev's on recall.", ctx);
  assert.doesNotMatch(r.text, /Mara|Lindqvist|Dev/);
});

test("contact details, links, handles and pay go", () => {
  const r = scrubText("Email mara@furrow.ai, call (415) 555-0134, see https://github.com/mara and @maral. Wants $220k-$250k.", ctx);
  for (const bad of ["@furrow", "555-0134", "github.com", "@maral", "220k"]) assert.ok(!r.text.includes(bad), `${bad} leaked: ${r.text}`);
});

test("short forms of company names are hidden too", () => {
  const r = scrubText("Runs on every Furrow harvester. Skyward's drones too.", { personNames: [], hiddenCompanies: ["Furrow Autonomy", "Skyward Survey", "Pollen Labs (acquired)"] });
  assert.doesNotMatch(r.text, /Furrow|Skyward/);
  assert.match(scrubText("Great at pollination robotics.", { personNames: [], hiddenCompanies: ["Pollen Labs (acquired)"] }).text, /pollination/);
});

test("the hiring company and small employers are hidden, big ones kept", () => {
  assert.match(scrubText("Great fit for Northlight Robotics.", ctx).text, /\[company\]/);
  assert.equal(generalizeEmployer("Google"), "Google");
  assert.equal(generalizeEmployer("Furrow Autonomy"), "[employer]");
});

test("a name nobody told us about gets flagged for a human, ordinary words don't", () => {
  assert.equal(scrubText("Stronger than the person Priyanka referred last week.", ctx).needsReview, true);
  assert.equal(scrubText("Shipped detection to production on Jetson at Google, strong Python and CUDA.", ctx).needsReview, false);
});

test("locations get no finer than a state, and Europe is spotted", () => {
  assert.deepEqual(generalizeLocation("Davis, CA"), { region: "California, US", gdpr: false });
  assert.deepEqual(generalizeLocation("Bay Area"), { region: "California, US", gdpr: false });
  assert.equal(generalizeLocation("Berlin, Germany").gdpr, true);
  assert.equal(generalizeLocation("London, UK").gdpr, true);
});

function seed() {
  reset();
  saveSharing({ enabled: false, installId: "11111111-2222-3333-4444-555555555555", consentVersion: null, consentedAt: null, rater: null, sent: {} });
  const db = load();
  const search = { id: newId(), title: "Founding CV Engineer", company: "Northlight Robotics", brief: "First CV hire at Northlight Robotics.", slateSize: 3, createdAt: now(),
    calibration: { locationAllow: ["CA"], avoidCompanies: [], mustHaves: ["Shipped edge vision"], niceToHaves: [], targetCompanies: [], intakeNotes: "SECRET roadmap: launching in Fresno in Q2", jobDescription: "Pays $240k" } };
  db.searches.push(search);
  const mk = (name: string, via: any, loc = "Davis, CA", company = "Furrow Autonomy") => ({ id: newId(), searchId: search.id, fullName: name, headline: "Perception Engineer", currentCompany: company,
    location: loc, profileUrl: `https://example.com/${name.replace(/\s/g, "")}`, summary: `${name} built the fruit detector at ${company}.`, evidence: [{ claim: `${name.split(" ")[0]}'s talk on glare`, url: "https://example.com/t" }],
    fitScore: 5, links: {}, foundVia: via, createdAt: now() });
  db.candidates.push(mk("Mara Lindqvist", "open_web"), mk("Ada Okafor", "data_tool"), mk("Lena Vogel", "open_web", "Munich, Germany"));
  save(db);
  return search;
}

test("only consented, open-web, non-EU ratings become records, and none carry a name or the company's secrets", () => {
  const search = seed();
  const r = releaseSlate(search.id) as any;
  assert.equal(r.status, "released");
  saveSharing({ enabled: true, installId: "11111111-2222-3333-4444-555555555555", consentVersion: CONSENT_VERSION, consentedAt: "2000-01-01T00:00:00Z", rater: { role: "recruiter", years: "6-10" }, sent: {} });
  for (const i of r.slate.items) rate(r.slate.id, i.candidateId, "yes", "Exactly the field time we want, unlike Dev");
  const mara = load().candidates.find((c) => c.fullName === "Mara Lindqvist")!;
  setOutcome(r.slate.id, mara.id, "interviewed");

  const { records, skipped } = buildRecords(load(), loadSharing());
  assert.equal(records.length, 1, "only Mara qualifies");
  assert.deepEqual(skipped.map((s) => s.reason).sort(), ["based in Europe or the UK", "found via data tool, so it never leaves this machine"]);
  const blob = JSON.stringify(records);
  for (const bad of ["Mara", "Lindqvist", "Northlight", "Furrow", "SECRET", "Fresno", "240k", "example.com"]) assert.ok(!blob.includes(bad), `${bad} leaked`);
  // "Dev" is a name Starcatcher never saw, so it can't be removed automatically. It must be flagged.
  assert.equal(records[0].needs_review, true, "an unknown name holds the record for a human check");
  assert.equal(records[0].candidate.location_region, "California, US");
  assert.equal(records[0].outcome.stage, "interviewed");
  assert.equal((records[0].role as any).summary, undefined, "the role's free-text description is never sent");
  assert.equal(records[0].judgment.rating, "yes");
  assert.match(records[0].judgment.rationale, /field time/);
  assert.equal(serverReject(records[0]), null, "the server accepts what the client builds");
});

test("ratings made before consent are never included", () => {
  seed();
  const search = load().searches[0];
  const r = releaseSlate(search.id) as any;
  for (const i of r.slate.items) rate(r.slate.id, i.candidateId, "no");
  saveSharing({ enabled: true, installId: "11111111-2222-3333-4444-555555555555", consentVersion: CONSENT_VERSION, consentedAt: new Date(Date.now() + 60_000).toISOString(), rater: { role: "recruiter", years: "6-10" }, sent: {} });
  const { records, skipped } = buildRecords(load(), loadSharing());
  assert.equal(records.length, 0);
  assert.ok(skipped.some((s) => s.reason === "rated before sharing was turned on"));
});

test("the server rejects anything carrying a hard identifier", () => {
  const good: any = { schema: "starcatcher.rating.v1", record_key: "a".repeat(32), consent_version: CONSENT_VERSION, rater: { role: "recruiter", years_in_hiring: "3-5" },
    judgment: { rating: "yes", rationale: "ok" }, outcome: { stage: null }, provenance: { found_via: "open_web" } };
  assert.equal(serverReject(good), null);
  assert.match(serverReject({ ...good, judgment: { rating: "yes", rationale: "reach her at a@b.co" } })!, /email/);
  assert.match(serverReject({ ...good, judgment: { rating: "yes", rationale: "linkedin.com/in/x" } })!, /link/);
  assert.match(serverReject({ ...good, provenance: { found_via: "data_tool" } })!, /open-web/);
});

test("sharing unlocks 5 a day on default-size roles", () => {
  const search = seed();
  const db = load();
  for (let i = 0; i < 4; i++) db.candidates.push({ ...db.candidates[0], id: newId(), fullName: `Extra ${i}`, profileUrl: `https://example.com/x${i}` });
  save(db);
  saveSharing({ enabled: true, installId: "11111111-2222-3333-4444-555555555555", consentVersion: CONSENT_VERSION, consentedAt: now(), rater: { role: "founder", years: "0-2" }, sent: {} });
  assert.equal((releaseSlate(search.id) as any).slate.items.length, 5);
});

test("the consent text users see matches the fingerprint Arra's server checks", async () => {
  const { createHash } = await import("node:crypto");
  const { consentRecordText, CONSENT_VERSION: v } = await import("../src/share/consent.ts");
  const { CONSENT_TEXT_SHA256 } = await import("../server/supabase/functions/_shared/check.ts");
  const actual = createHash("sha256").update(consentRecordText()).digest("hex");
  assert.equal(actual, CONSENT_TEXT_SHA256[v], "consent wording changed: bump CONSENT_VERSION and add its fingerprint on the server");
});
