/** The shapes Starcatcher works with. Small on purpose: a search, the people found for it, and the slates they arrive on. */

export type Rating = "yes" | "maybe" | "no";

/** Everything Starcatcher knows about a role. Two fields are rules, the rest is guidance. */
export interface Calibration {
  /** RULE. If non-empty, anyone based elsewhere is rejected when saved, however strong. */
  locationAllow: string[];
  /** RULE. Never source from these companies. Put the client's own team here too. */
  avoidCompanies: string[];
  mustHaves: string[];
  niceToHaves: string[];
  /** Where to look first. */
  targetCompanies: string[];
  /** Plain words, e.g. "senior IC, 6 to 10 years, has shipped to production". */
  seniority?: string;
  /** Notes from the intake call, in the hiring manager's own words where possible. */
  intakeNotes?: string;
  jobDescription?: string;
}

export interface Search {
  id: string;
  title: string;
  company: string;
  brief: string;
  calibration: Calibration;
  /** Profiles per slate. Three is the default: enough to calibrate, few enough to actually read. */
  slateSize: number;
  createdAt: string;
}

export interface Candidate {
  id: string;
  searchId: string;
  fullName: string;
  headline?: string;
  currentCompany?: string;
  location?: string;
  /** Must have appeared in a search Starcatcher actually ran. Never guessed. */
  profileUrl: string;
  /** The first sentence is the reason this person was picked. */
  summary: string;
  /** Specific, sourced claims. Every one should carry a link. */
  evidence: { claim: string; url?: string }[];
  concerns?: string;
  /** Starcatcher's own honest read, 1 to 5. Used to order the pool, never shown as a grade. */
  fitScore: number;
  links: Record<string, string>;
  createdAt: string;
}

export interface SlateItem {
  candidateId: string;
  slot: number;
  rating: Rating | null;
  /** Why. This is the half that actually teaches. */
  feedback: string | null;
  ratedAt: string | null;
}

export interface Slate {
  id: string;
  searchId: string;
  slateNo: number;
  /** UTC date, YYYY-MM-DD. One slate per search per day. */
  releasedOn: string;
  items: SlateItem[];
}

/** What Starcatcher concluded from the ratings, kept so the next run starts from it instead of re-deriving it. */
export interface Lesson {
  id: string;
  searchId: string;
  lesson: string;
  evidence?: string;
  active: boolean;
  createdAt: string;
}

/**
 * A person from a connected data tool or an imported export, not yet reviewed. Starcatcher reads
 * these during a sourcing run, checks the evidence on the open web, and only then saves a profile.
 */
export interface Lead {
  id: string;
  searchId: string;
  fullName: string;
  title?: string;
  company?: string;
  location?: string;
  profileUrl: string;
  /** Internal only (e.g. "juicebox-import"). Never shown in a write-up or the portal. */
  source: string;
  createdAt: string;
}

export interface Db {
  searches: Search[];
  candidates: Candidate[];
  slates: Slate[];
  lessons: Lesson[];
  leads: Lead[];
}
