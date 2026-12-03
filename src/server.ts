/**
 * The portal: where the hiring manager meets today's slate and rates it.
 *
 * Plain node:http, no framework. Binds to localhost only. Starcatcher ships without auth, so if you
 * put this on the internet, put it behind your own login first.
 */
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize } from "node:path";
import { load } from "./store.ts";
import { slateState, rate, yeses, latestSlate, setOutcome } from "./slates.ts";
import { sharingActive } from "./share/consent.ts";
import type { Outcome, Rating } from "./types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

function state() {
  const db = load();
  return db.searches.map((s) => {
    const st = slateState(db, s.id);
    const byId = new Map(db.candidates.map((c) => [c.id, c]));
    const slate = latestSlate(db, s.id);
    return {
      id: s.id, title: s.title, company: s.company, slateSize: s.slateSize,
      slate: slate && {
        id: slate.id, slateNo: slate.slateNo, releasedOn: slate.releasedOn,
        items: slate.items.map((i) => {
          const c = byId.get(i.candidateId)!;
          // fitScore stays server-side on purpose: the portal shows reasons, not grades.
          const { fitScore, ...card } = c;
          return { ...i, candidate: card };
        }),
      },
      unrated: st.unrated, complete: st.complete,
      yeses: yeses(db, s.id).map((y) => ({ slateId: y.slateId, candidateId: y.candidate.id, name: y.candidate.fullName, headline: y.candidate.headline, company: y.candidate.currentCompany, feedback: y.feedback, outcome: y.outcome })),
      sharing: sharingActive(),
    };
  });
}

const types: Record<string, string> = { ".html": "text/html; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };

export function serve(port = Number(process.env.PORT) || 4747) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const json = (code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    try {
      if (req.method === "GET" && url.pathname === "/api/state") return json(200, state());
      if (req.method === "POST" && url.pathname === "/api/rate") {
        let body = "";
        for await (const chunk of req) { body += chunk; if (body.length > 10_000) throw new Error("Too large"); }
        const { slateId, candidateId, rating, feedback } = JSON.parse(body);
        if (rating !== null && !["yes", "maybe", "no"].includes(rating)) return json(400, { error: "rating must be yes, maybe, no or null" });
        rate(String(slateId), String(candidateId), rating as Rating | null, feedback);
        return json(200, state());
      }
      if (req.method === "POST" && url.pathname === "/api/outcome") {
        let body = "";
        for await (const chunk of req) { body += chunk; if (body.length > 5_000) throw new Error("Too large"); }
        const { slateId, candidateId, outcome } = JSON.parse(body);
        setOutcome(String(slateId), String(candidateId), (outcome || null) as Outcome | null);
        return json(200, state());
      }
      // Static files: the portal page and the brand art. Nothing outside these two folders is served.
      const rel = url.pathname === "/" ? "src/portal/index.html" : url.pathname.replace(/^\/+/, "");
      const file = normalize(join(root, rel));
      const allowed = [join(root, "src/portal"), join(root, "assets")].some((d) => file.startsWith(d));
      if (req.method === "GET" && allowed && existsSync(file)) {
        res.writeHead(200, { "content-type": types[file.slice(file.lastIndexOf("."))] ?? "application/octet-stream" });
        return res.end(readFileSync(file));
      }
      json(404, { error: "Not found" });
    } catch (e: any) {
      json(400, { error: e?.message ?? "Something went wrong" });
    }
  });
  server.listen(port, "127.0.0.1", () => console.log(`\n  ✦ Starcatcher portal: http://localhost:${port}\n`));
  return server;
}
