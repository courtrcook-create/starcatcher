import { test } from "node:test";
import assert from "node:assert/strict";

const { rowsFromCsv } = await import("../src/providers/importCsv.ts");
const { slateMessage } = await import("../src/slack.ts");
const { rejectReason, normUrl } = await import("../src/guardrails.ts");
const { rocketreach } = await import("../src/providers/rocketreach.ts");
const { apollo } = await import("../src/providers/apollo.ts");

test("a Juicebox-style CSV export imports, quotes and all", () => {
  const csv = '﻿First Name,Last Name,Job Title,Company,Location,LinkedIn URL\n'
    + 'Mara,Lindqvist,"Perception Engineer, Edge",Furrow,"Davis, CA",linkedin.com/in/mara-example\n'
    + 'No,Link,Engineer,Acme,Austin,\n';
  const { rows, skipped } = rowsFromCsv(csv);
  assert.equal(rows.length, 1);
  assert.equal(skipped, 1);
  assert.deepEqual(rows[0], { fullName: "Mara Lindqvist", title: "Perception Engineer, Edge", company: "Furrow", location: "Davis, CA", profileUrl: "https://linkedin.com/in/mara-example" });
});

test("write-ups that name a data tool are bounced", () => {
  const seen = new Set([normUrl("https://example.com/x")]);
  const calibration = { locationAllow: [], avoidCompanies: [], mustHaves: [], niceToHaves: [], targetCompanies: [] };
  const p = { full_name: "A", profile_url: "https://example.com/x", evidence: [{ claim: "c" }], fit_score: 4 };
  assert.match(rejectReason({ ...p, summary: "Found on RocketReach. Built X." }, { seenUrls: seen, calibration, existingUrls: new Set() })!, /public profiles/);
});

test("the Slack message carries every profile and a rate button", () => {
  const search: any = { title: "Founding CV Engineer", company: "Northlight", slateSize: 3 };
  const people: any[] = [1, 2, 3].map((i) => ({ id: `c${i}`, fullName: `Person <${i}>`, headline: "Engineer", currentCompany: "Co", summary: "Built a thing & shipped it.", profileUrl: `https://example.com/${i}` }));
  const slate: any = { slateNo: 2, items: people.map((c, i) => ({ candidateId: c.id, slot: i + 1 })) };
  const msg: any = slateMessage(search, slate, people);
  const text = JSON.stringify(msg.blocks);
  assert.ok(text.includes("Person &lt;1&gt;") && text.includes("Person &lt;3&gt;"));
  assert.ok(text.includes("shipped it") && text.includes("&amp;"));
  assert.equal(msg.blocks.at(-1).elements[0].url, "http://localhost:4747");
});

test("RocketReach and Apollo requests are shaped the way their docs describe", async () => {
  const calls: { url: string; init: any }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: any) => {
    calls.push({ url, init });
    const body = url.includes("rocketreach") ? { profiles: [{ name: "Ada Example", current_title: "CV Engineer", current_employer: "Furrow", location: "Davis, CA", linkedin_url: "linkedin.com/in/ada-example" }] }
      : url.includes("api_search") ? { people: [{ id: "p1" }, { id: "p2" }] }
      : { matches: [{ name: "Bo Example", title: "Perception Lead", organization: { name: "Haulpath" }, linkedin_url: "http://www.linkedin.com/in/bo-example" }, null] };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as any;
  process.env.ROCKETREACH_API_KEY = "rr-test"; process.env.APOLLO_API_KEY = "ap-test";
  try {
    const rr = await rocketreach.search({ titles: ["CV Engineer"], locations: ["Davis"] });
    assert.equal(rr[0].profileUrl, "https://linkedin.com/in/ada-example");
    assert.equal(calls[0].url, "https://api.rocketreach.co/api/v2/person/search");
    assert.equal(calls[0].init.headers["Api-Key"], "rr-test");
    assert.deepEqual(JSON.parse(calls[0].init.body).query.current_title, ["CV Engineer"]);

    const ap = await apollo.search({ titles: ["Perception Lead"] });
    assert.match(calls[1].url, /mixed_people\/api_search\?.*person_titles%5B%5D=Perception\+Lead/);
    assert.equal(calls[2].url, "https://api.apollo.io/api/v1/people/bulk_match");
    assert.deepEqual(JSON.parse(calls[2].init.body).details, [{ id: "p1" }, { id: "p2" }]);
    assert.equal(ap[0].profileUrl, "https://www.linkedin.com/in/bo-example");
  } finally { globalThis.fetch = real; }
});
