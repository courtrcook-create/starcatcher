/**
 * De-identification. Runs on the user's own machine, before anything is sent.
 *
 * The goal: keep the judgment (role, career shape, rating, reason) and remove anything that points
 * to one person or reveals the hiring company's confidential details. That's what makes the data
 * "deidentified" under the CCPA and what EU guidance means by no singling out, no linkage, no inference.
 *
 *   Removed always:  names, profile links, photos, emails, phone numbers, @handles, URLs,
 *                    the hiring company's name, intake notes, compensation.
 *   Generalized:     small employers become "[employer]", cities become a state or country,
 *                    exact dates become a month.
 *   Kept:            role title and requirements, career shape, large well-known employers,
 *                    skills, what they built, the rating and the reason.
 *
 * Anything that still looks like it might name a person after scrubbing is marked needsReview,
 * and stays out of any dataset until a human has checked it.
 */

/** Large employers whose names don't single anyone out (thousands of employees each). */
const LARGE_EMPLOYERS = [
  "Google", "Alphabet", "DeepMind", "Meta", "Facebook", "Instagram", "WhatsApp", "Apple", "Amazon", "AWS", "Microsoft", "LinkedIn", "GitHub",
  "Netflix", "Nvidia", "Intel", "AMD", "Qualcomm", "Broadcom", "Texas Instruments", "Micron", "Samsung", "Sony", "IBM", "Oracle", "Salesforce",
  "Adobe", "Cisco", "VMware", "Dell", "HP", "Hewlett Packard Enterprise", "Uber", "Lyft", "Airbnb", "DoorDash", "Instacart", "Stripe", "Block",
  "Square", "PayPal", "Shopify", "Spotify", "Snap", "Pinterest", "Reddit", "X", "Twitter", "ByteDance", "TikTok", "Tesla", "SpaceX", "Waymo",
  "Cruise", "Rivian", "Ford", "General Motors", "GM", "Toyota", "Boeing", "Lockheed Martin", "Northrop Grumman", "Raytheon", "RTX",
  "General Electric", "GE", "Siemens", "Bosch", "Honeywell", "3M", "Medtronic", "Johnson & Johnson", "Pfizer", "Target", "Walmart", "Best Buy",
  "UnitedHealth", "Optum", "Mayo Clinic", "JPMorgan", "Goldman Sachs", "Morgan Stanley", "Bank of America", "Wells Fargo", "Capital One",
  "Accenture", "Deloitte", "McKinsey", "PwC", "EY", "KPMG", "OpenAI", "Anthropic", "Databricks", "Snowflake", "Palantir", "Atlassian",
  "ServiceNow", "Workday", "Intuit", "eBay", "Yahoo", "Zillow", "Expedia", "Booking.com", "Coinbase", "Robinhood", "Datadog", "Cloudflare",
  "MongoDB", "Twilio", "Zoom", "Slack", "Dropbox", "Box", "Autodesk", "Siemens Healthineers", "Philips", "ARM", "Applied Materials",
  "Lam Research", "KLA", "ASML", "TSMC", "GlobalFoundries", "Synopsys", "Cadence", "Caterpillar", "Deere", "John Deere", "CNH", "Cargill",
];
const LARGE = new Set(LARGE_EMPLOYERS.map((e) => e.toLowerCase()));
export const isLargeEmployer = (name?: string) => !!name && LARGE.has(name.trim().toLowerCase());

/** Words that look like names (capitalised) but are normal in a hiring write-up. */
const ALLOWED_CAPS = new Set(`I A An The And But Or If So Yes No Maybe Not Too Very Great Strong Solid Good Senior Staff Principal Lead Junior Mid Head
Director Manager Engineer Engineering Founder Founding Co CEO CTO COO VP IC PhD MS BS BA MBA MSc BSc Masters Bachelors University College School
Python Rust Go Golang Java JavaScript TypeScript C C++ CUDA SQL Kubernetes Docker AWS GCP Azure Linux ROS PyTorch TensorFlow JAX ONNX TensorRT
OpenCV Jetson ML AI CV NLP LLM LLMs RL MLOps DevOps GPU GPUs CPU FPGA SoC API APIs SDK UI UX iOS Android React Node GitHub Kaggle Scholar arXiv
CVPR ICCV ECCV NeurIPS ICLR ICML TPAMI AAAI ACL EMNLP SIGGRAPH IEEE ACM US USA UK EU SF NYC Bay Area Remote Hybrid Onsite Series Seed Startup
Fortune Big Tech FAANG Ph.D. Dr Mr Ms He She They His Her Their Them We Our You Your It Its This That These Those Has Have Had Was Were Is Are
Built Shipped Led Owns Owned Wrote Ran Designed Created Maintains Maintained Worked Works Spent Took Moved Joined Left Started Founded Scaled
Exactly Perfect Love Loved Like Liked Wants Want Needs Need Missing Lacks Lack Close Almost Nice Worth Check Ask Pure Research Production
Detection Segmentation Perception Vision Computer Machine Learning Data Platform Infrastructure Backend Frontend Fullstack Full Stack Hardware
Software Firmware Embedded Edge Cloud Robotics Autonomous Autonomy Mining Agriculture Drone Drones Field Fleet Open Source Talk Paper Patent
Monday Tuesday Wednesday Thursday Friday January February March April May June July August September October November December
Google Meta Apple Amazon Microsoft Nvidia Tesla Stripe OpenAI Anthropic`.split(/\s+/));

/** First words of company names that are ordinary English and shouldn't be redacted everywhere. */
const GENERIC_COMPANY_WORDS = new Set(["the", "first", "open", "general", "united", "american", "national", "global", "applied", "advanced", "digital",
  "data", "smart", "next", "new", "true", "blue", "green", "red", "big", "one", "all", "field", "deep", "machine", "vision", "robotics", "labs", "ai"]);

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9.-]+\.(?:com|io|ai|co|org|net|dev|app|edu|me)(?:\/\S*)?/gi;
const PHONE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const HANDLE = /(^|\s)@[a-z0-9_]{2,}/gi;
const MONEY = /\$\s?\d[\d,.]*\s?(?:k|K|m|M|million|thousand)?(?:\s?(?:-|to)\s?\$?\s?\d[\d,.]*\s?(?:k|K|m|M)?)?/g;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export interface ScrubContext {
  /** Every person name known locally: candidates, imported leads. Redacted wherever they appear. */
  personNames: string[];
  /** Company names to hide: the hiring company, and small employers. */
  hiddenCompanies: string[];
}

/** Remove direct identifiers from free text. Returns the text and whether something still looks risky. */
export function scrubText(text: string | undefined | null, ctx: ScrubContext): { text: string; needsReview: boolean } {
  let t = String(text ?? "");
  if (!t.trim()) return { text: "", needsReview: false };
  t = t.replace(EMAIL, "[email]").replace(URL_RE, "[link]").replace(PHONE, "[phone]").replace(HANDLE, "$1[handle]").replace(MONEY, "[comp]");

  // Known people: full names first, then each part of the name on its own (first names count).
  const parts = new Set<string>();
  for (const full of ctx.personNames) {
    const name = full.trim();
    if (name.length < 2) continue;
    t = t.replace(new RegExp(`\\b${escapeRe(name)}\\b`, "gi"), "[person]");
    for (const p of name.split(/[\s-]+/)) if (p.length >= 3) parts.add(p);
  }
  for (const p of parts) t = t.replace(new RegExp(`\\b${escapeRe(p)}(?:'s)?\\b`, "gi"), "[person]");

  for (const c of ctx.hiddenCompanies) {
    const name = c.replace(/\(.*?\)/g, "").trim();
    if (name.length >= 2) t = t.replace(new RegExp(`\\b${escapeRe(name)}\\b`, "gi"), "[company]");
    // People shorten company names ("Furrow" for "Furrow Autonomy"), so the brand word goes too.
    const brand = name.split(/\s+/)[0] ?? "";
    if (brand.length >= 3 && !GENERIC_COMPANY_WORDS.has(brand.toLowerCase())) {
      t = t.replace(new RegExp(`\\b${escapeRe(brand)}(?:'s)?\\b`, "gi"), "[company]");
    }
  }

  // Anything that still reads like a proper name, mid-sentence, gets flagged for a human to check.
  let needsReview = false;
  const sentences = t.split(/(?<=[.!?])\s+|\n+/);
  for (const s of sentences) {
    const words = s.split(/\s+/).filter(Boolean);
    words.forEach((w, i) => {
      const bare = w.replace(/^[^A-Za-z]+|[^A-Za-z.+]+$/g, "");
      if (i === 0 || !bare || !/^[A-Z][a-z]{2,}$/.test(bare)) return;
      if (ALLOWED_CAPS.has(bare) || isLargeEmployer(bare)) return;
      needsReview = true;
    });
  }
  return { text: t.trim(), needsReview };
}

const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida",
  GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine",
  MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska",
  NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio",
  OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas",
  UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", DC: "District of Columbia",
};
const STATE_NAMES = new Set(Object.values(US_STATES).map((s) => s.toLowerCase()));
const US_HINTS: Record<string, string> = {
  "san francisco": "California", "bay area": "California", "oakland": "California", "berkeley": "California", "palo alto": "California",
  "san jose": "California", "los angeles": "California", "san diego": "California", "seattle": "Washington", "new york": "New York",
  "nyc": "New York", "brooklyn": "New York", "boston": "Massachusetts", "austin": "Texas", "chicago": "Illinois", "minneapolis": "Minnesota",
  "denver": "Colorado", "pittsburgh": "Pennsylvania", "atlanta": "Georgia", "miami": "Florida",
};
/** EU, EEA and UK. Profiles of people based here are held back by default: GDPR applies to them in full. */
const GDPR_COUNTRIES = ["austria", "belgium", "bulgaria", "croatia", "cyprus", "czech", "denmark", "estonia", "finland", "france", "germany", "greece",
  "hungary", "ireland", "italy", "latvia", "lithuania", "luxembourg", "malta", "netherlands", "poland", "portugal", "romania", "slovakia", "slovenia",
  "spain", "sweden", "iceland", "liechtenstein", "norway", "united kingdom", "uk", "england", "scotland", "wales", "london", "berlin", "paris",
  "amsterdam", "dublin", "munich", "stockholm", "madrid", "barcelona", "zurich", "switzerland"];

/** City, State → state (US) or country. Never finer than that. */
export function generalizeLocation(loc?: string): { region: string; gdpr: boolean } {
  const raw = String(loc ?? "").trim();
  if (!raw) return { region: "unknown", gdpr: false };
  const l = raw.toLowerCase();
  if (GDPR_COUNTRIES.some((c) => new RegExp(`\\b${c}\\b`).test(l))) return { region: "Europe or UK", gdpr: true };
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  for (const p of parts.reverse()) {
    const up = p.toUpperCase();
    if (US_STATES[up]) return { region: `${US_STATES[up]}, US`, gdpr: false };
    if (STATE_NAMES.has(p.toLowerCase())) return { region: `${p}, US`, gdpr: false };
  }
  for (const [hint, state] of Object.entries(US_HINTS)) if (l.includes(hint)) return { region: `${state}, US`, gdpr: false };
  if (/\b(us|usa|united states)\b/.test(l)) return { region: "US", gdpr: false };
  return { region: parts[0] ?? "unknown", gdpr: false };
}

/** Keep large, well-known employers. Every other employer becomes a placeholder. */
export const generalizeEmployer = (company?: string) => (isLargeEmployer(company) ? company!.trim() : company ? "[employer]" : "");

/** "2026-12-03T14:22:01Z" → "2026-12". Exact timestamps help link records to people; months don't. */
export const toMonth = (iso?: string | null) => (iso ? String(iso).slice(0, 7) : null);
