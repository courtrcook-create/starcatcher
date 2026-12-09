# Starcatcher privacy policy

*Last updated December 9, 2026*

Starcatcher is open-source software made by Courtney Cook and published by Arra Talent LLC ("Arra"). This policy covers the Starcatcher app, its command line tool, its Claude plugin and its Claude Desktop extension. It explains what data Starcatcher handles and where that data goes.

## The short version

Starcatcher runs on your own computer. Your searches, the candidates it finds and your ratings stay there. Arra doesn't receive any of it unless you choose to turn on rating sharing, and even then only de-identified ratings are sent.

## What Starcatcher stores on your computer

Starcatcher saves its data in a `.starcatcher` folder in your home folder (or the folder you set in `STARCATCHER_DATA`). That includes:

- the roles you create and the notes you add to them
- the candidate profiles it finds, which come from publicly available web pages, including names, job history and links to those pages
- your ratings, the reasons you give, and any outcomes you record

The folder is readable only by your own user account. Arra can't see it. You can delete it at any time to remove everything.

## What leaves your computer, and when

**To Anthropic, when you run a sourcing round.** Starcatcher sends the role's details, your past feedback and the candidates it has already found to the Anthropic API, using an API key you provide. It uses Anthropic's web search tool to find public profiles. Anthropic handles that data under your agreement with Anthropic and [Anthropic's privacy policy](https://www.anthropic.com/legal/privacy). The demo sends nothing anywhere.

**To Arra, only if you opt in to rating sharing.** Sharing is off by default and can only be turned on by a person running `starcatcher share on`, after reading the terms. When it's on, Starcatcher de-identifies each rating on your computer before sending it. Candidate names, profile links, contact details, your company's name and your intake notes are never sent. [DATA.md](DATA.md) lists exactly what is and isn't included, how it's protected, and Arra's commitments about it, including that Arra may license the de-identified dataset to AI companies and researchers. You can turn sharing off with `starcatcher share off` and delete everything you shared with `starcatcher share delete`.

**To services you connect yourself.** If you add a Slack webhook, a RocketReach key or an Apollo key to your own `.env` file, Starcatcher sends requests to those services under their own terms. None of these are set up by default.

**To npm, when the plugin or extension starts.** Installing or starting Starcatcher through `npx` downloads the package from the npm registry, like any npm package.

Starcatcher has no analytics, tracking or telemetry. Arra has no account for you and doesn't know who uses Starcatcher.

## Candidates

Starcatcher only looks at information people have made public. It never contacts candidates. A yes from a hiring manager means a person decides whether to reach out. If you use Starcatcher, you're responsible for using candidate information lawfully and fairly in your hiring.

## Children

Starcatcher is a hiring tool and isn't meant for anyone under 18.

## Changes

If this policy changes, the new version will be posted here with a new date. Changes to what rating sharing collects follow the versioned terms in [DATA.md](DATA.md), and nothing is shared under new terms until you agree to them.

## Contact

Courtney Cook, Arra Talent LLC · [arratalent.com](https://arratalent.com) · courtrcook@gmail.com
