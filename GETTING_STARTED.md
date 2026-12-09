<p align="center"><img src="assets/poses/starcatcher-09-delighted.png" width="140" alt="" /></p>

# Get started with Starcatcher in Claude

Starcatcher is an AI sourcer that lives inside Claude. It finds three people a day for a role, you tell it yes, maybe or no and why, and it gets sharper every day you do.

You don't need to code, open a terminal, or set anything up beyond one download. This takes about two minutes.

## 1. Install it

You need the [Claude desktop app](https://claude.ai/download) for Mac or Windows.

1. **[Download Starcatcher](https://github.com/courtrcook-create/starcatcher/releases/latest/download/starcatcher.mcpb)**
2. Double-click the file you downloaded. Claude opens and asks if you want to install it. Click **Install**.
3. It will ask for an Anthropic API key. You can leave it blank for now and try the demo first.

If double-clicking doesn't open Claude, open Claude, go to **Settings → Extensions**, and drag the file in.

## 2. Try the demo

Start a new chat in Claude and type:

> Load the Starcatcher demo

You'll get three made-up candidates for a founding computer vision role. Nobody in the demo is real, so play with it.

Rate them the way you'd talk to a coworker:

> Yes to Mara, she's actually shipped models on real hardware out in the field.
> No to Akosua, too research-heavy. Maybe on Hana, strong but I'm not sure she wants a startup.

Once all three are rated, ask for the next slate. In real searches the next one comes tomorrow. The demo lets you skip ahead:

> Release the next demo slate now

That's the whole loop. Three people, your honest take, and tomorrow's three are better because of what you said.

## 3. Run a real search

For real roles, Starcatcher searches the open web, so it needs an Anthropic API key.

1. Get a key at [console.anthropic.com](https://console.anthropic.com). Sourcing runs on your own API account, so you pay Anthropic directly for what you use.
2. In Claude, go to **Settings → Extensions → Starcatcher** and paste the key.
3. Start a chat and describe the role like you would on an intake call:

> Start a Starcatcher search for a Senior Backend Engineer at Acme. Remote in the US. Must have built payments systems at scale and owned on-call. Nice to have fintech startup experience. Don't source from Stripe or Acme itself.

Then:

> Run a sourcing round for the Acme role

It takes a few minutes. Ask *"how's the Acme search going?"* to check in. When the pool is ready:

> Release today's slate for Acme

## Things you can say

| You want to... | Say something like |
|---|---|
| See what's waiting | *Show me today's Starcatcher slate* |
| Rate someone | *Yes to Jordan, exactly the scale we need* |
| Change your mind | *Actually make Jordan a maybe* |
| Check on a search | *How's the Acme search going?* |
| See what it learned | *Show me the Starcatcher brief for Acme* |
| Bring in your own list | *Import /Users/me/Downloads/juicebox-export.csv into the Acme search* |
| Log what happened after a yes | *Jordan interviewed with the team* or *Jordan got an offer* |
| Rate on cards instead | *Open the Starcatcher portal* |

## Tips that make it work

**Always say why.** "No" teaches Starcatcher a little. "No, too academic, needs to have shipped" teaches it a lot. Your exact words are what it reads before its next search.

**Read the nos hardest.** What you rule out is sharper than what you approve. A few honest nos in the first week does more than anything else.

**Rate the whole slate.** Nothing new arrives until all three are rated. That's on purpose, so it can't run ahead of what it has learned.

**Tell it what happened.** An interview or a hire counts for more than any rating.

**Starcatcher never contacts anyone.** A yes means you or your recruiter reaches out. That stays a human's job.

## Where your data lives

Everything stays on your computer in a folder called `.starcatcher` in your home folder. Nothing is shared with anyone unless you choose to turn on rating sharing from the command line, and you can read exactly what that involves in [DATA.md](DATA.md).

## If something's off

- **Claude doesn't seem to know about Starcatcher.** Quit Claude fully and reopen it. Then check that Starcatcher is switched on under **Settings → Extensions**.
- **"Sourcing needs an API key."** Add your key under **Settings → Extensions → Starcatcher**. The demo doesn't need one.
- **"Waiting on ratings."** Something on the current slate still needs a yes, maybe or no.
- **Something else.** [Open an issue](https://github.com/courtrcook-create/starcatcher/issues) and I'll take a look.

## Using Claude Code, Cursor or another MCP app?

One line for Claude Code:

```bash
claude mcp add starcatcher -e ANTHROPIC_API_KEY=sk-ant-... -- npx -y starcatcher mcp
```

Anywhere else that takes an MCP config:

```json
{
  "mcpServers": {
    "starcatcher": {
      "command": "npx",
      "args": ["-y", "starcatcher", "mcp"],
      "env": { "ANTHROPIC_API_KEY": "sk-ant-..." }
    }
  }
}
```

You'll need [Node.js](https://nodejs.org) 20 or newer for these.

---

Built by [Courtney Cook](https://arratalent.com) at Arra.
