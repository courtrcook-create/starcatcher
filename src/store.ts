/**
 * A single JSON file on disk. No database to set up, nothing to sign up for.
 *
 * Starcatcher's volume is tiny by design (three profiles a day per role), so a file is plenty.
 * If you outgrow it, everything goes through load() and save(), so swapping in Postgres or
 * Supabase means replacing this one module.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync, chmodSync } from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import type { Db } from "./types.ts";

export const dataDir = () => resolve(process.env.STARCATCHER_DATA || ".starcatcher");
const file = () => join(dataDir(), "db.json");

const empty = (): Db => ({ searches: [], candidates: [], slates: [], lessons: [], leads: [] });

export function load(): Db {
  if (!existsSync(file())) return empty();
  return { ...empty(), ...JSON.parse(readFileSync(file(), "utf8")) };
}

/**
 * The data folder holds real candidate names and ratings, so only the user's own account can open
 * it: the folder is 700 and every file in it 600. Older folders are tightened the next time they're written.
 */
export function ensurePrivateDir(): void {
  mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
  try { chmodSync(dataDir(), 0o700); } catch { /* not supported on this filesystem */ }
}

export function writePrivate(path: string, contents: string): void {
  ensurePrivateDir();
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, contents, { mode: 0o600 });
  try { chmodSync(tmp, 0o600); } catch { /* not supported on this filesystem */ }
  renameSync(tmp, path);   // write then rename, so a crash mid-write never leaves half a file
}

export function save(db: Db): void {
  writePrivate(file(), JSON.stringify(db, null, 2));
}

export function reset(): void {
  save(empty());
}

export const newId = () => randomUUID();
export const now = () => new Date().toISOString();
export const todayUtc = () => new Date().toISOString().slice(0, 10);
