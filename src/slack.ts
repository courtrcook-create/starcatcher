/**
 * Daily slate, delivered to Slack.
 *
 * Uses a Slack incoming webhook: create one at https://api.slack.com/messaging/webhooks, pick the
 * channel or DM, and put the URL in .env as SLACK_WEBHOOK_URL. When a slate is released, the three
 * profiles land there with a button to rate them in the portal.
 *
 * Rating happens in the portal, on purpose. Rating from inside Slack would need a public server
 * for Slack to call back, and the one-line "why" matters too much to squeeze into a button.
 */
import type { Candidate, Search, Slate } from "./types.ts";

const portalUrl = () => (process.env.STARCATCHER_PORTAL_URL || `http://localhost:${process.env.PORT || 4747}`).replace(/\/+$/, "");

/** Slack's mrkdwn treats & < > specially. */
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function slateMessage(search: Search, slate: Slate, people: Candidate[]): Record<string, unknown> {
  const byId = new Map(people.map((c) => [c.id, c]));
  const blocks: any[] = [
    { type: "header", text: { type: "plain_text", text: clip(`✦ Today's ${slate.items.length}: ${search.title}`, 150) } },
    { type: "context", elements: [{ type: "mrkdwn", text: esc(`${search.company} · Slate ${slate.slateNo} · Rate all ${slate.items.length} and tomorrow's arrive sharper.`) }] },
  ];
  for (const item of slate.items) {
    const c = byId.get(item.candidateId);
    if (!c) continue;
    const meta = [c.headline, c.currentCompany].filter(Boolean).join(" at ") + (c.location ? ` · ${c.location}` : "");
    blocks.push({ type: "divider" });
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: clip(`*<${c.profileUrl}|${esc(c.fullName)}>*\n${esc(meta)}\n${esc(c.summary)}`, 2900) },
    });
    if (c.concerns) blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: clip(`Worth checking: ${esc(c.concerns)}`, 2900) }] });
  }
  blocks.push({ type: "divider" });
  blocks.push({
    type: "actions",
    elements: [{ type: "button", style: "primary", text: { type: "plain_text", text: "Rate today's slate" }, url: portalUrl() }],
  });
  return { text: `Today's ${slate.items.length} for ${search.title} are in. Rate them: ${portalUrl()}`, blocks };
}

export function reminderMessage(search: Search, unrated: number): Record<string, unknown> {
  const text = `✦ ${unrated} profile${unrated === 1 ? "" : "s"} still waiting on you for ${search.title}. Nothing new arrives until the slate is rated: ${portalUrl()}`;
  return { text };
}

export const slackReady = () => Boolean(process.env.SLACK_WEBHOOK_URL);

export async function postToSlack(payload: Record<string, unknown>): Promise<void> {
  const url = process.env.SLACK_WEBHOOK_URL;
  if (!url) throw new Error("Set SLACK_WEBHOOK_URL in .env to deliver slates to Slack.");
  if (!/^https:\/\/hooks\.slack\.com\//.test(url)) throw new Error("SLACK_WEBHOOK_URL should start with https://hooks.slack.com/");
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Slack said ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
