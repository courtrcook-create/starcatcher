/**
 * Import people from a CSV export: Juicebox, a LinkedIn Recruiter project, a spreadsheet.
 *
 * Juicebox has no public search API (its MCP server reads your saved projects through your own
 * login, for AI clients). Its CSV export is the reliable way in, and it's what you already pay for.
 * Columns are matched by name, so most exports work as they are.
 */
import { readFileSync } from "node:fs";
import { withHttps } from "./http.ts";

/** A small RFC 4180 parser: quoted fields, escaped quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");
const COLS = {
  name: ["fullname", "name", "candidatename", "personname"],
  first: ["firstname", "first"],
  last: ["lastname", "last"],
  title: ["title", "jobtitle", "currenttitle", "headline", "position", "currentposition"],
  company: ["company", "companyname", "currentcompany", "employer", "currentemployer", "organization"],
  location: ["location", "city", "personlocation", "locality"],
  url: ["linkedin", "linkedinurl", "linkedinprofile", "linkedinprofileurl", "profileurl", "profile", "url", "publicprofileurl"],
};

export interface ImportedRow { fullName: string; title?: string; company?: string; location?: string; profileUrl: string }

export function rowsFromCsv(text: string): { rows: ImportedRow[]; skipped: number; columns: string[] } {
  const [head, ...body] = parseCsv(text);
  if (!head) return { rows: [], skipped: 0, columns: [] };
  const idx = (keys: string[]) => head.findIndex((h) => keys.includes(norm(h)));
  const at = Object.fromEntries(Object.entries(COLS).map(([k, v]) => [k, idx(v)])) as Record<keyof typeof COLS, number>;
  const get = (r: string[], k: keyof typeof COLS) => (at[k] >= 0 ? (r[at[k]] ?? "").trim() : "");
  const rows: ImportedRow[] = [];
  let skipped = 0;
  for (const r of body) {
    const fullName = get(r, "name") || [get(r, "first"), get(r, "last")].filter(Boolean).join(" ");
    const profileUrl = withHttps(get(r, "url"));
    if (!fullName || !profileUrl) { skipped++; continue; }
    rows.push({ fullName, title: get(r, "title") || undefined, company: get(r, "company") || undefined, location: get(r, "location") || undefined, profileUrl });
  }
  return { rows, skipped, columns: head };
}

export const readCsvFile = (path: string) => rowsFromCsv(readFileSync(path, "utf8"));
