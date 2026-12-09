<p align="center">
  <img src="assets/banner.jpg" alt="Starcatcher by Arra, AI sourcing agent" width="100%" />
</p>

<h1 align="center">Starcatcher</h1>

<p align="center">
  <strong>The AI sourcer that gets smarter every time you say no.</strong><br/>
  Three calibrated profiles a day. Rate them, and tomorrow's three get sharper.<br/>
  <sub>by <a href="https://arratalent.com">Arra</a> · built by <a href="#the-creator">Courtney Cook</a></sub>
</p>

---

Most sourcing tools hand you a firehose. Fifty profiles, a backlog you never read, and a vendor who has no idea which ones were any good.

Starcatcher does the opposite. It finds **three people a day** for a role. The hiring manager rates them **yes, maybe or no**, ideally with one line on why. **Nothing new arrives until those three are rated.** Then Starcatcher reads every word they said, adjusts where it looks, and comes back tomorrow with three more.

The gate is the product. A tool that keeps sending whether or not anyone looked learns nothing. This one can't run ahead of what it has learned.

This is the engine behind [Arra](https://arratalent.com), a recruiting firm superpowered by Starcatcher. It has filled Member of Technical Staff, Field Applications Engineer, Engineering Manager, GTM Engineer and Strategic Project Lead roles at AI and hardware companies. Now it's yours.

## Try it in one minute

**Not a developer?** [Download Starcatcher for Claude](https://github.com/courtrcook-create/starcatcher/releases/latest/download/starcatcher.mcpb) and follow the [Get started guide](GETTING_STARTED.md). No terminal needed.

Developers, the demo runs locally with no API key. Everyone in it is made up.

```bash
git clone https://github.com/courtrcook-create/starcatcher.git
cd starcatcher
npm install
npm run demo
```

Open **http://localhost:4747**. You get slate 1 for a fictional founding computer vision role.

<p align="center"><img src="assets/portal.png" alt="The Starcatcher portal: three profile cards, each rated yes, maybe or no" width="90%" /></p>
 Rate all three and watch the gate close. To skip ahead a day in the demo:

```bash
npm run starcatcher -- release --now
```

<p align="center"><img src="assets/poses/starcatcher-02-searching.png" width="120" alt="" /></p>

## How it works

```mermaid
flowchart LR
    A[Role brief<br/>must-haves, location,<br/>intake notes] --> B(Starcatcher searches<br/>the public web)
    B --> C[Pool of evidenced<br/>profiles]
    C --> D{Today's slate<br/>of 3}
    D --> E[Hiring manager rates<br/>yes / maybe / no<br/>+ why]
    E -->|every word, quoted| F[Calibration brief<br/>+ saved lessons]
    F --> B
    E -->|yes| G[A human recruiter<br/>reaches out within a day]
```

### Three rules, and why each one is a rule

**1. The next slate waits until this one is fully rated.** Two of three rated releases nothing. Holding the slate keeps the pile small and guarantees the calibration signal actually arrives.

**2. One slate a day, even if you finish early.** Rate three at 9am and get three more at 9:01, and you're back to a feed. The daily rhythm makes it a habit. It also gives Starcatcher a night to act on what it just learned.

**3. Never a short slate, silently.** Two profiles when you promised three looks exactly like the engine running dry. So a short slate is held, and you're told Starcatcher needs to find more.

### Calibration is written in words

Starcatcher never turns ratings into a score. A number like "fit 4.2" tells an agent nothing it can search differently on. Instead, before every run it reads a brief that quotes the hiring manager directly:

```
## What the hiring manager has said
6 profiles rated: 2 yes, 1 maybe, 3 no.

**No. Stop bringing these:**
- Robotics Engineer at a university lab. They said: "pure research, needs to have shipped"

**Yes. Bring more of what is working here:**
- Senior Perception Engineer at an ag-robotics startup. They said: "exactly the field time we want"

Read the nos hardest. What they rule out is sharper than what they approve.
Don't clone the yeses. If every yes is from one company you have found a seam, not a profile.
```

Then it reads what happened after each yes. Hires and interviews count for more than any rating, and "not a fit after all" tells it exactly where it went wrong.

It also saves **lessons** (durable conclusions like "founder rejects anyone without production edge deployment") and retires them when a new rating contradicts one. Run `starcatcher brief <search>` any time to see exactly what it will read next.

### The pool is never reordered by past ratings

This one is subtle. Starcatcher picks each slate by its own fit read, never by "who looks most like past yeses." A slate that only shows what you already liked stops being calibration and turns into an echo. The learning happens upstream, in where Starcatcher goes looking, so a surprising yes is always possible.

## Use it for a real role

You need Node 20+ and an [Anthropic API key](https://console.anthropic.com).

```bash
cp .env.example .env              # add your ANTHROPIC_API_KEY
cp examples/search.example.json my-role.json   # describe your role

npm run starcatcher -- init my-role.json       # prints a search id, e.g. 3f9a12c0
npm run starcatcher -- source 3f9a             # Starcatcher goes looking (a few minutes)
npm run starcatcher -- release 3f9a            # today's slate goes out
npm run serve                                  # rate it at http://localhost:4747
```

Then once a day, release and top up the pool. A cron line is plenty:

```bash
0 8 * * *  cd /path/to/starcatcher && npm run starcatcher -- release && npm run starcatcher -- source 3f9a
```

| Command | What it does |
|---|---|
| `demo` | Loads a made-up role, releases slate 1, opens the portal |
| `init <role.json>` | Creates a search from a role file |
| `list` | Your searches and where each one stands |
| `source <search>` | A sourcing round: search, evidence, save |
| `release [search]` | Releases today's slate if one is due |
| `status <search>` | Pool size, slates, yeses, lessons |
| `import <search> <file.csv>` | Bring in people from Juicebox or any CSV export |
| `connections` | Which data tools and Slack are switched on |
| `remind` | Slack nudge for slates left unrated a day or more |
| `slack-test` | Check your Slack webhook |
| `share <on, off, status, preview, send, delete>` | Opt-in rating sharing. See [DATA.md](DATA.md) |
| `brief <search>` | Prints the exact brief Starcatcher reads next |
| `mcp` | Runs Starcatcher as an MCP server for Claude and other MCP apps |
| `serve` | Starts the rating portal |

### The role file

```jsonc
{
  "title": "Founding Computer Vision Engineer",
  "company": "Northlight Robotics",
  "brief": "First CV hire. Owns perception end to end on outdoor robots.",
  "slateSize": 3,
  "calibration": {
    "locationAllow": ["Bay Area", "San Francisco", "Davis"],  // a rule
    "avoidCompanies": ["Northlight Robotics"],                 // a rule
    "mustHaves": ["Has shipped a vision model to edge hardware in production"],
    "niceToHaves": ["Agriculture or field robotics"],
    "targetCompanies": ["Ag-robotics startups", "Drone inspection companies"],
    "seniority": "Senior IC",
    "intakeNotes": "Founder: 'I care whether their model survived a farm.'"
  }
}
```

## Use it inside Claude

Starcatcher runs right inside the Claude desktop app, with no terminal and no code. Source, review and rate just by talking.

> "Load the Starcatcher demo."
> "Start a search for a founding CV engineer in SF. Must have shipped on edge hardware."
> "Yes to Mara, she's actually been out in the field. No to the other two, too academic."

**[Download Starcatcher for Claude](https://github.com/courtrcook-create/starcatcher/releases/latest/download/starcatcher.mcpb)**, double-click it, and click Install. The demo works without an API key.

**[Read the Get started guide →](GETTING_STARTED.md)** for the full walkthrough and the things you can say.

For Claude Code, Cursor or any other MCP app:

```bash
claude mcp add starcatcher -e ANTHROPIC_API_KEY=sk-ant-... -- npx -y starcatcher mcp
```

The rules don't change inside Claude. Three a day, nothing new until the slate is rated, no fit scores shown. Your data stays on your machine in `~/.starcatcher`. Sharing ratings with Arra can only be turned on by a person, from the command line.

## Connect your own data tools

Out of the box, Starcatcher searches the open web: GitHub, papers, patents, talks, company pages and personal sites. That's where a lot of the best people are found. If you already pay for a people-data tool, plug it in and Starcatcher searches it too, on your account and your credits.

| Tool | How it connects | What it costs you |
|---|---|---|
| **RocketReach** | `ROCKETREACH_API_KEY` in `.env` | People search doesn't use lookup credits. No contact info is pulled. |
| **Apollo** | `APOLLO_API_KEY` in `.env` (a master key) | Search is free. Filling in profile links uses credits, capped by `APOLLO_MATCH_LIMIT` (default 10 a search). |
| **Juicebox** | Export a CSV, then `import` it | Whatever the export cost you in Juicebox. |
| **Anything else with a CSV** | `import` | LinkedIn Recruiter projects, spreadsheets, your ATS. |

```bash
npm run starcatcher -- connections                       # what's switched on
npm run starcatcher -- import 3f9a juicebox-export.csv   # bring in a Juicebox export
npm run starcatcher -- source 3f9a                       # imported people get reviewed first
```

Why Juicebox comes in by CSV: Juicebox doesn't offer a public search API. Its MCP server reads your saved projects through your own login, for AI clients like Claude. The CSV export is the dependable way in, and it's what you already pay for. Column names are matched automatically, so most exports work as they are.

However a person arrives, the rules don't change. A data tool can suggest someone. Starcatcher still has to find real evidence on the open web before it saves them, and it never names the tool in a write-up. Hiring managers only ever see "public profiles."

Check your data tool's terms before you build anything for other people on top of it. Most allow you to use your own account for your own searches and limit sharing their data beyond that.

## Get your slate in Slack

Starcatcher can post each new slate to a Slack channel or DM, with a button that opens the portal to rate it.

1. Create an [incoming webhook](https://api.slack.com/messaging/webhooks) and pick where slates should land.
2. Add it to `.env` as `SLACK_WEBHOOK_URL`. If your portal lives somewhere other than localhost, set `STARCATCHER_PORTAL_URL` too, so the button points to it.
3. `npm run starcatcher -- slack-test` to check it.

From then on, every `release` posts the new three. `remind` nudges once a slate has sat unrated for a day. Rating stays in the portal on purpose: the one-line "why" is the most valuable thing a hiring manager gives, and it deserves more than a button.

```bash
0 8 * * *   cd /path/to/starcatcher && npm run starcatcher -- release
0 15 * * *  cd /path/to/starcatcher && npm run starcatcher -- remind
```

## Share your ratings, get 5 a day

Optional and off by default. Turn it on and Starcatcher sends Arra an anonymized copy of your ratings: the role's requirements, a de-identified version of each profile, your yes, maybe or no, and your reason. In return, roles on the default slate size get **5 profiles a day instead of 3**.

```bash
npm run starcatcher -- share on        # read exactly what's involved, then decide
npm run starcatcher -- share preview   # see the exact records, before anything is sent
npm run starcatcher -- share off       # stop any time
npm run starcatcher -- share delete    # remove everything this install has sent
```

What never leaves your machine: names, profile links, photos, contact details, your company's name, your intake notes, pay, anyone found through a paid data tool or an import, and anyone based in Europe or the UK. De-identification runs on your computer before sending and again on arrival, and anything that might still name someone is held out until a human checks it. Arra commits publicly never to re-identify anyone, and binds every recipient to the same. The full terms are in [DATA.md](DATA.md).

**Teach it with outcomes.** In the portal, mark what happened after each yes: reached out, interviewed, hired, or not a fit after all. Starcatcher reads every outcome before its next search and trusts it above everything else. A yes is a prediction. A hire is proof. The more outcomes you record, the faster it learns who actually gets hired for you.

## Guardrails that live in code

A rule the model can talk itself out of is a suggestion. These are enforced in [`src/guardrails.ts`](src/guardrails.ts) before anything is saved:

- **No invented people.** Every URL from every web search is recorded. A profile link Starcatcher didn't actually see in a result is rejected.
- **Location and never-source lists are hard rules.** Outside the allow-list or from an avoided company means rejected, however strong.
- **Skills and evidence only.** Write-ups that mention age, gender, ethnicity, religion, disability or common proxies (like "young and hungry" or graduation-year cutoffs) are bounced back for a rewrite.
- **No LinkedIn scraping.** Starcatcher works from search-result snippets and the open web: GitHub, papers, patents, talks, company pages, personal sites.
- **Data tools stay behind the scenes.** A write-up that names Apollo, RocketReach, Juicebox or similar is bounced for a rewrite.
- **Every claim carries a source.** Evidence links that weren't seen in a search are dropped.
- **The fit score stays private.** The portal shows reasons, never grades.

And two things Starcatcher will never do: **it never contacts a candidate**, and **it never rejects anyone.** When a hiring manager says yes, a human recruiter picks it up and reaches out.

## Responsible use

Starcatcher surfaces people from public professional information and explains why. Humans decide everything after that. If you use it in hiring, you're responsible for the rules where you hire. NYC Local Law 144, the Colorado AI Act and the EU AI Act are good places to start reading. Keep your `.starcatcher/` folder private: it holds your candidates and ratings, and it's in `.gitignore` for a reason.

## Under the hood

```
src/
  slates.ts      the gate: release, rate, one-a-day, never short
  brief.ts       ratings + lessons, written as prose for the agent
  agent.ts       the sourcing run (Claude + web search + two tools)
  prompt.md      Starcatcher's personality and rules
  guardrails.ts  everything checked before a profile is saved
  providers/     RocketReach, Apollo and CSV import. One file per tool
  slack.ts       the daily slate as a Slack message
  share/         opt-in rating sharing: consent, de-identification, sending
server/          Arra's side of sharing: a locked-down Supabase store (you don't need this)
  store.ts       one JSON file. Swap it for Postgres when you outgrow it
  server.ts      the portal API (localhost only, no auth: add your own)
  portal/        one HTML page, a starfield, and three cards
test/            the gate and the guardrails, tested
```

No framework, no database, no build step. About 2,000 lines you can read in an afternoon.

```bash
npm test          # the gate and guardrails
npm run typecheck
```

## Ideas for what's next

Pull requests welcome. Some directions that would be great:

- **ATS connectors** (Ashby, Greenhouse, Lever) so slates live where recruiters already work
- **A second front door for engineers**: GitHub scanning that reads what someone actually built
- **Research reads** for research roles: score topic overlap and quality separately, from the papers themselves
- **More data tools**: one file in `src/providers/` each (People Data Labs, Hunter, Crustdata...)
- **Rate from Slack** with interactive buttons, for teams running the portal on a public server
- **Email delivery** of the daily slate
- **Postgres / Supabase store** for teams

## The creator

<table>
<tr>
<td width="180" valign="top"><img src="assets/poses/starcatcher-01-signature.png" width="160" alt="Starcatcher, the illustrated character" /></td>
<td valign="top">

### Courtney Cook
**Tinkerer by heart, community builder by trade.**

Hi, I'm Courtney. I find the people nobody else can find. I've placed an ornithologist at an outdoor tech company, computer vision engineers other agencies gave up on, and semiconductor specialists in job titles that didn't exist yet.

I've been a founding recruiter twice. At Tactacam I was the first recruiter and helped take it from 150 to 500+ people, including building the R&D team from zero. After that I was employee number five at Twill, where I built out the delivery team. Before all of that I sourced engineers at Meta.

I've been building things since I was 18, when I started a digital agency. I also built a car dealership and exited it, which is still my favorite plot twist. Now I run [**Arra**](https://arratalent.com), where I recruit for AI, computer vision, research and hardware teams. My take is pretty simple. Busy hiring managers don't want a pile of resumes, they want the right person. So I built a sourcer that sends three a day and won't send more until it learns something from what you thought of them. I use it for all my clients and set up a custom version for each one, with their own portal for every hiring manager. And if I've actually talked to someone before I send them over, they usually get hired.

Outside of recruiting I'm always tinkering. Most of my free time goes to hardware projects and building cool things just to see if I can.

I'm also a certified hypnotherapist.

Say hi at [arratalent.com](https://arratalent.com).

</td>
</tr>
</table>

## License

[MIT](LICENSE). Use it, fork it, build a company on it. A star or a shout-out to [@Arra](https://arratalent.com) is always appreciated.

The Starcatcher character art and the Arra name and logo are Arra's brand. You're welcome to show them when you talk about this project. Please don't use them as the branding for your own product.

<p align="center"><img src="assets/poses/starcatcher-09-delighted.png" width="110" alt="" /><br/><sub>Searching in the stars, not wishing.</sub></p>
