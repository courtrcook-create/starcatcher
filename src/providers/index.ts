/**
 * Optional people-data tools. Each one switches on when its key is in .env, and runs on the
 * user's own account and credits. With none connected, Starcatcher searches the open web only.
 *
 * Adding another tool means writing one file that exports a PeopleProvider and adding it to the
 * list below. Pull requests welcome.
 */
import { apollo } from "./apollo.ts";
import { rocketreach } from "./rocketreach.ts";

export interface PeopleQuery {
  titles?: string[];
  companies?: string[];
  locations?: string[];
  keywords?: string;
  limit?: number;
}

export interface PersonHit {
  fullName: string;
  title?: string;
  company?: string;
  location?: string;
  /** The person's main public profile, usually LinkedIn. Hits without one are dropped. */
  profileUrl: string;
}

export interface PeopleProvider {
  id: string;
  label: string;
  /** Plain words on what a search costs on the user's account. */
  costNote: string;
  ready(): boolean;
  search(q: PeopleQuery): Promise<PersonHit[]>;
}

export const PROVIDERS: PeopleProvider[] = [rocketreach, apollo];

export const connected = () => PROVIDERS.filter((p) => p.ready());

/** Names that should never appear in anything a hiring manager reads. Say "public profiles" instead. */
export const VENDOR_NAMES = /\b(apollo(\.io)?|rocket ?reach|juicebox|peoplegpt|zoominfo|contactout|wiza|signalhire|lusha|people data labs|pdl)\b/i;

export { fetchJson, withHttps } from "./http.ts";
