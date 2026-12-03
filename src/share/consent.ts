/**
 * Consent for sharing ratings. Off until the user turns it on, and it only ever covers ratings
 * made after they agreed (never anything collected before). Changing these terms bumps the
 * version, and nothing is sent under a new version until the user agrees again.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { dataDir, writePrivate } from "../store.ts";

export const CONSENT_VERSION = "2026-12-03.v1";

export const CONSENT_TEXT = `Share your ratings with Arra

Starcatcher can send Arra an anonymized copy of your ratings: the role's requirements, a
de-identified version of each profile, your yes, maybe or no, and your reason. Arra combines them
into a dataset about how experienced hiring teams judge fit, and may license that dataset to AI
companies and researchers.

What is sent:     role title, seniority and requirements; each profile's career shape, skills and
                  what they built; large well-known employers; state or country; your rating and
                  reason; what happened next, if you record it; your role and years in hiring.
What never is:    names, profile links, photos, contact details, your company's name, your intake
                  notes, the role's description, pay, or anyone found through a paid data tool or an
                  imported export.
                  Profiles of people based in Europe or the UK are held back entirely.
How it's handled: scrubbed on this computer before sending, scrubbed again on arrival, and anything
                  that might still name someone is held out of the dataset. Arra commits publicly not
                  to re-identify anyone, and every buyer is contractually bound to the same.
Your control:     only ratings you make from now on. Turn it off any time with
                  \`starcatcher share off\`. Delete everything you've sent with \`starcatcher share delete\`.
What you get:     5 profiles a day instead of 3, on roles that use the default slate size.

Starcatcher works fully with sharing off. Full details: DATA.md`;

export const ATTESTATION = "I have the right to share these role requirements and my ratings (for example, my employer or client allows it).";

/** Exactly what the person read and confirmed. Its fingerprint is checked on Arra's side. */
export const consentRecordText = () => `${CONSENT_TEXT}\n\n${ATTESTATION}`;
export const TOOL_VERSION = "starcatcher/0.1";

export type RaterRole = "hiring_manager" | "recruiter" | "founder" | "other";
export type YearsBucket = "0-2" | "3-5" | "6-10" | "10+";

export interface SharingState {
  enabled: boolean;
  installId: string;
  consentVersion: string | null;
  consentedAt: string | null;
  rater: { role: RaterRole; years: YearsBucket } | null;
  /** Arra's receipt for this install's consent: proof on both sides. Null until recorded. */
  consentReceipt?: { id: number; recorded_at: string; version: string } | null;
  /** A withdrawal that couldn't reach Arra yet. Retried on every share command. */
  pendingWithdrawal?: boolean;
  /** slate item keys ("slateId:candidateId") already sent, with the outcome last sent for each. */
  sent: Record<string, { at: string; outcome: string | null; rating: string }>;
}

const file = () => join(dataDir(), "sharing.json");

export function loadSharing(): SharingState {
  if (existsSync(file())) return JSON.parse(readFileSync(file(), "utf8"));
  return { enabled: false, installId: randomUUID(), consentVersion: null, consentedAt: null, rater: null, sent: {} };
}

/** Holds the install's secret ID, which proves ownership for deletion. Owner-only, like the database. */
export function saveSharing(s: SharingState) {
  writePrivate(file(), JSON.stringify(s, null, 2));
}

/** On, and agreed to the current terms. Anything else means nothing is sent. */
export const sharingActive = (s = loadSharing()) => s.enabled && s.consentVersion === CONSENT_VERSION && !!s.rater;

/** The sharing perk: 5 a day on roles left at the default slate size of 3. */
export const effectiveSlateSize = (size: number, s = loadSharing()) => (sharingActive(s) && size === 3 ? 5 : size);
