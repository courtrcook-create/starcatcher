/** Shared HTTP helpers for the people-data tools. */

export async function fetchJson(url: string, init: RequestInit, label: string): Promise<any> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new Error(`${label} refused the key (${res.status}). Check it in .env.`);
  if (res.status === 402 || res.status === 429) throw new Error(`${label} is out of credits or rate-limited (${res.status}).`);
  if (!res.ok) throw new Error(`${label} returned ${res.status}: ${text.slice(0, 200)}`);
  try { return JSON.parse(text); } catch { throw new Error(`${label} sent back something that wasn't JSON.`); }
}

export const withHttps = (u: unknown): string | null => {
  const s = String(u ?? "").trim();
  if (!s) return null;
  return /^https?:\/\//i.test(s) ? s.replace(/^http:/i, "https:") : `https://${s.replace(/^\/+/, "")}`;
};
