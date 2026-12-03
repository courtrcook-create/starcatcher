/**
 * The brief Starcatcher reads before every sourcing run.
 *
 * Written as prose, on purpose. A number like "fit 4.2" tells an agent nothing it can search
 * differently on. "They said yes to two people who moved from hardware into software, and no to
 * three pure researchers because 'I need someone who has shipped'" does.
 *
 * The hiring manager's own words carry the most weight, so they are quoted, never summarised. A
 * paraphrase of "too junior, I need someone who has owned a roadmap" loses the half that matters.
 */
import type { Db, Search } from "./types.ts";

const list = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");

export function calibrationBrief(db: Db, search: Search): string {
  const c = search.calibration;
  const out: string[] = [`# ${search.title} at ${search.company}`, "", "## The ask", search.brief];

  if (c.locationAllow.length) {
    out.push("", "## Location (a rule, not a preference)",
      `Only people based in: ${c.locationAllow.join(", ")}. Anyone else is rejected when saved, however strong.`);
  }
  if (c.intakeNotes?.trim()) out.push("", "## Intake notes", c.intakeNotes.trim());
  if (c.mustHaves.length) out.push("", "## Must-haves (every profile meets every one)", list(c.mustHaves));
  if (c.niceToHaves.length) out.push("", "## Nice to have", list(c.niceToHaves));
  if (c.seniority) out.push("", "## Seniority", c.seniority);
  if (c.targetCompanies.length) out.push("", "## Look here first", c.targetCompanies.join(", "));
  if (c.avoidCompanies.length) out.push("", "## Never source from (a rule)", c.avoidCompanies.join(", "));
  if (c.jobDescription?.trim()) out.push("", "## Job description", c.jobDescription.trim().slice(0, 6000));

  out.push("", ratingsBrief(db, search), "", lessonsBrief(db, search));
  return out.join("\n");
}

export function ratingsBrief(db: Db, search: Search): string {
  const byId = new Map(db.candidates.map((c) => [c.id, c]));
  const rated = db.slates
    .filter((s) => s.searchId === search.id)
    .flatMap((s) => s.items)
    .filter((i) => i.rating)
    .map((i) => ({ ...i, c: byId.get(i.candidateId) }));

  if (!rated.length) {
    return "## What the hiring manager has said\nNothing yet. No ratings, so nothing is calibrated. Work from the brief.";
  }

  const describe = (c: any) => [c?.headline, c?.currentCompany].filter(Boolean).join(" at ") + (c?.location ? ` (${c.location})` : "");
  const section = (label: string, r: string, max: number) => {
    const rows = rated.filter((x) => x.rating === r).slice(0, max);
    if (!rows.length) return [];
    return ["", label, ...rows.map((x) => `- ${describe(x.c)}${x.feedback ? `. They said: "${x.feedback}"` : ""}`)];
  };
  const n = (r: string) => rated.filter((x) => x.rating === r).length;

  // Outcomes are the strongest signal there is: a hire is proof, a yes is only a prediction.
  const labels: Record<string, string> = {
    hired: "HIRED", offer: "GOT AN OFFER", interviewed: "INTERVIEWED", replied: "REPLIED", reached_out: "REACHED OUT, NO REPLY YET",
    not_interested: "NOT INTERESTED IN THE ROLE", not_a_fit: "NOT A FIT AFTER ALL",
  };
  const withOutcome = rated.filter((x) => x.rating === "yes" && x.outcome);
  const outcomes = withOutcome.length ? [
    "",
    "## What happened after a yes (trust this above everything else)",
    ...withOutcome.map((x) => `- ${labels[x.outcome!] ?? x.outcome}: ${describe(x.c)}${x.feedback ? `. Their yes said: "${x.feedback}"` : ""}`),
    "Hired, offer and interviewed show what actually works: find more people like them, for the same reasons.",
    "\"Not a fit after all\" means the yes was wrong. Work out what the profile hid and check for it next time.",
    "\"Not interested\" means the person was right but unavailable. Favor people with signs they'd move.",
  ] : [];

  return [
    "## What the hiring manager has said",
    `${rated.length} profiles rated: ${n("yes")} yes, ${n("maybe")} maybe, ${n("no")} no.`,
    ...section("**No. Stop bringing these:**", "no", 15),
    ...section("**Yes. Bring more of what is working here:**", "yes", 15),
    ...section("**Maybe. Close, something is off:**", "maybe", 10),
    "",
    "Read the nos hardest. What they rule out is sharper than what they approve, and a reason given for a no is the most specific thing a hiring manager ever tells you.",
    "Their words outrank your own read of the brief where the two disagree. They are the one hiring.",
    "Don't clone the yeses. If every yes is from one company you have found a seam, not a profile. Work out what is working about them and look for it somewhere else too.",
    ...outcomes,
  ].join("\n");
}

export function lessonsBrief(db: Db, search: Search): string {
  const rows = db.lessons.filter((l) => l.searchId === search.id && l.active).slice(-20).reverse();
  if (!rows.length) return "## Lessons saved from earlier rounds\nNone yet.";
  return [
    "## Lessons saved from earlier rounds (newest first)",
    ...rows.map((l) => `- ${l.lesson}${l.evidence ? ` (from: ${l.evidence})` : ""} [lesson ${l.id.slice(0, 8)}]`),
    "Follow these. If a new rating contradicts one, retire it with save_lessons instead of ignoring it.",
  ].join("\n");
}
