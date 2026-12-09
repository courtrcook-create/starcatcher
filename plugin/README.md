<p align="center"><img src="icon.png" width="120" alt="Starcatcher" /></p>

# Starcatcher

**The AI sourcer that gets smarter every time you say no.**

Starcatcher finds three candidate profiles a day for a role, each with the reason it picked them and links to the evidence. The hiring manager rates them yes, maybe or no, ideally with one line on why. Nothing new arrives until those three are rated. Then Starcatcher reads every word that was said, changes where it looks, and comes back tomorrow with three more.

It's the engine behind [Arra](https://arratalent.com), a recruiting firm, and it's open source.

## Try it

Ask Claude:

> Load the Starcatcher demo

The demo needs no API key, and everyone in it is made up. Rate the three people the way you'd talk to a coworker, for example "yes to Mara, she's actually shipped on real hardware, no to the other two, too academic."

## Use it for a real role

Add your Anthropic API key in this plugin's settings, then tell Claude about the role the way you would on an intake call. Claude asks for anything it needs, starts the search, and shows you each day's slate. The [Get started guide](https://github.com/courtrcook-create/starcatcher/blob/main/GETTING_STARTED.md) has the full walkthrough and the things you can say.

## What this plugin runs

The plugin starts one local MCP server, the [`starcatcher` npm package](https://www.npmjs.com/package/starcatcher), at a pinned version with `npx`. It needs [Node.js](https://nodejs.org) 20 or newer on your computer. The full source is in this repository, and each npm release is built from it on GitHub with a signed provenance statement.

It also includes one skill that tells Claude how to run a search and keep Starcatcher's rules.

## What data goes where

- **Stays on your computer.** Your searches, the candidates found, your ratings and your notes are saved in a `.starcatcher` folder in your home folder, readable only by your account.
- **Anthropic.** When you run a sourcing round, Starcatcher sends the role details and your past feedback to the Anthropic API with your own API key, and uses Anthropic's web search to find public profiles.
- **Arra, only if you opt in.** Rating sharing is off by default and can only be turned on by a person from the command line (`starcatcher share on`). When it's on, de-identified ratings are sent to Arra. Names, links and contact details are never sent. [DATA.md](https://github.com/courtrcook-create/starcatcher/blob/main/DATA.md) lists exactly what is and isn't shared.
- **Nothing else from this plugin.** Starcatcher can also connect to Slack, RocketReach or Apollo, but only if you set those up yourself in a local `.env` file. The plugin doesn't configure them.

Starcatcher never contacts candidates. A yes means a person reaches out.

See the [privacy policy](https://github.com/courtrcook-create/starcatcher/blob/main/PRIVACY.md) for more.

## Support

[Open an issue](https://github.com/courtrcook-create/starcatcher/issues) or reach Courtney Cook at [arratalent.com](https://arratalent.com).
