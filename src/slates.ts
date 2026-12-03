/**
 * The Starcatcher loop.
 *
 * A few profiles a day per role. The hiring manager rates them yes, maybe or no, ideally with a
 * reason. Nobody gets the next slate until they have rated the one they have. That gate is the
 * product, not a restriction bolted onto it.
 *
 * ── Three rules, and why each one is a rule ──
 *
 * 1. Only release when the last slate is fully rated.
 *    Most sourcing tools optimise for volume, which is how a hiring manager ends up with a backlog
 *    they never read and a vendor who cannot tell which profiles were any good. Holding the next
 *    slate keeps the pile small and guarantees the calibration signal arrives. A tool that keeps
 *    sending regardless of whether anyone looked learns nothing.
 *
 * 2. One a day, even if they finish early.
 *    Rate three at 9am, get three more at 9:01, and you are back to a feed. The daily rhythm makes
 *    it a habit instead of a queue, and gives Starcatcher a night to act on what it just learned.
 *
 * 3. Never release a short slate silently.
 *    Two profiles when you promised three looks exactly like the engine running dry. So a short
 *    slate is held, and the caller is told Starcatcher needs to find more.
 */
import { load, save, newId, todayUtc, now } from "./store.ts";
import { effectiveSlateSize } from "./share/consent.ts";
import type { Candidate, Db, Outcome, Rating, Search, Slate } from "./types.ts";
import { OUTCOMES } from "./types.ts";

export interface SlateState {
  slate: Slate | null;
  unrated: number;
  complete: boolean;
  releasedToday: boolean;
}

export function latestSlate(db: Db, searchId: string): Slate | null {
  return db.slates.filter((s) => s.searchId === searchId).sort((a, b) => b.slateNo - a.slateNo)[0] ?? null;
}

export function slateState(db: Db, searchId: string, today = todayUtc()): SlateState {
  const slate = latestSlate(db, searchId);
  if (!slate) return { slate: null, unrated: 0, complete: true, releasedToday: false };
  const unrated = slate.items.filter((i) => !i.rating).length;
  return {
    slate,
    unrated,
    // A partly rated slate is explicitly not done. The next slate is earned by finishing this one.
    complete: slate.items.length > 0 && unrated === 0,
    releasedToday: slate.releasedOn === today,
  };
}

/**
 * The next few, by Starcatcher's own fit read, then most recently found.
 *
 * Deliberately not reordered by the hiring manager's past ratings. That would quietly turn the
 * slate into a filter, and a slate that only shows what they already liked stops being calibration
 * and becomes an echo. Calibration belongs upstream, in what Starcatcher goes looking for, so a
 * surprising yes is still possible.
 */
export function nextCandidates(db: Db, searchId: string, size: number): Candidate[] {
  const seen = new Set(db.slates.flatMap((s) => s.items.map((i) => i.candidateId)));
  return db.candidates
    .filter((c) => c.searchId === searchId && !seen.has(c.id))
    .sort((a, b) => (b.fitScore - a.fitScore) || (Date.parse(b.createdAt) - Date.parse(a.createdAt)))
    .slice(0, size);
}

export type ReleaseResult =
  | { status: "released"; slate: Slate }
  | { status: "waiting_on_ratings"; unrated: number }
  | { status: "already_released_today" }
  | { status: "needs_more_profiles"; have: number; need: number };

/**
 * Release today's slate for one search, if one is genuinely due. Safe to call as often as you like.
 * `ignoreDay` exists for demos and tests only. In real use, rule 2 is the point.
 */
export function releaseSlate(searchId: string, opts: { ignoreDay?: boolean } = {}): ReleaseResult {
  const db = load();
  const search = db.searches.find((s) => s.id === searchId);
  if (!search) throw new Error(`No search with id ${searchId}`);
  const st = slateState(db, searchId);

  if (st.slate && !st.complete) return { status: "waiting_on_ratings", unrated: st.unrated };
  if (st.releasedToday && !opts.ignoreDay) return { status: "already_released_today" };

  const size = effectiveSlateSize(search.slateSize);
  const picks = nextCandidates(db, searchId, size);
  if (picks.length < size) return { status: "needs_more_profiles", have: picks.length, need: size };

  const slate: Slate = {
    id: newId(),
    searchId,
    slateNo: (st.slate?.slateNo ?? 0) + 1,
    releasedOn: todayUtc(),
    items: picks.map((c, i) => ({ candidateId: c.id, slot: i + 1, rating: null, feedback: null, ratedAt: null })),
  };
  db.slates.push(slate);
  save(db);
  return { status: "released", slate };
}

/** Rate one profile on a slate. A rating can be changed or taken back (pass null), and the slate reopens if so. */
export function rate(slateId: string, candidateId: string, rating: Rating | null, feedback?: string | null): Slate {
  const db = load();
  const slate = db.slates.find((s) => s.id === slateId);
  if (!slate) throw new Error(`No slate with id ${slateId}`);
  // Only the newest slate for a search can be rated. Old slates are the record of what was said.
  if (latestSlate(db, slate.searchId)?.id !== slate.id) throw new Error("Only the current slate can be rated.");
  const item = slate.items.find((i) => i.candidateId === candidateId);
  if (!item) throw new Error("That person is not on this slate.");
  item.rating = rating;
  item.feedback = feedback?.trim() ? feedback.trim().slice(0, 2000) : null;
  item.ratedAt = rating ? now() : null;
  save(db);
  return slate;
}

/** Record what happened after a yes. Any slate, not just the current one: outcomes arrive weeks later. */
export function setOutcome(slateId: string, candidateId: string, outcome: Outcome | null): void {
  if (outcome !== null && !OUTCOMES.includes(outcome)) throw new Error(`Outcome must be one of: ${OUTCOMES.join(", ")}`);
  const db = load();
  const item = db.slates.find((s) => s.id === slateId)?.items.find((i) => i.candidateId === candidateId);
  if (!item) throw new Error("That person is not on that slate.");
  if (item.rating !== "yes") throw new Error("Outcomes are tracked for yeses only.");
  item.outcome = outcome;
  item.outcomeAt = outcome ? now() : null;
  save(db);
}

/**
 * Everyone the hiring manager said yes to. A yes means a human reaches out, within a day.
 * Starcatcher never contacts anyone itself: a hiring manager's yes is a signal to a recruiter, not
 * permission for a bot.
 */
export function yeses(db: Db, searchId: string): { candidate: Candidate; feedback: string | null; ratedAt: string | null; slateId: string; outcome: Outcome | null }[] {
  const byId = new Map(db.candidates.map((c) => [c.id, c]));
  return db.slates
    .filter((s) => s.searchId === searchId)
    .flatMap((s) => s.items.map((i) => ({ i, slateId: s.id })))
    .filter(({ i }) => i.rating === "yes" && byId.has(i.candidateId))
    .map(({ i, slateId }) => ({ candidate: byId.get(i.candidateId)!, feedback: i.feedback, ratedAt: i.ratedAt, slateId, outcome: i.outcome ?? null }));
}

export function findSearch(db: Db, idOrPrefix: string): Search {
  const s = db.searches.find((x) => x.id === idOrPrefix || x.id.startsWith(idOrPrefix));
  if (!s) throw new Error(`No search matching "${idOrPrefix}". Run \`starcatcher list\` to see them.`);
  return s;
}
