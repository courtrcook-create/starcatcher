/**
 * A single JSON file on disk. No database to set up, nothing to sign up for.
 *
 * Starcatcher's volume is tiny by design (three profiles a day per role), so a file is plenty.
 * If you outgrow it, everything goes through load() and save(), so swapping in Postgres or
 * Supabase means replacing this one module.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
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

/** Write to a temp file and rename, so a crash mid-write never leaves half a database. */
export function save(db: Db): void {
  mkdirSync(dataDir(), { recursive: true });
  const tmp = `${file()}.tmp`;
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, file());
}

export function reset(): void {
  save(empty());
}

export const newId = () => randomUUID();
export const now = () => new Date().toISOString();
export const todayUtc = () => new Date().toISOString().slice(0, 10);
