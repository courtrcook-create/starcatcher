---
name: starcatcher
description: Run a Starcatcher candidate search. Use when the user wants to source candidates for a role, see or rate today's Starcatcher slate, check on a search, record what happened after a yes, or try the Starcatcher demo.
---

# Running Starcatcher

Starcatcher finds three evidenced candidate profiles a day for a role. The hiring manager rates each one yes, maybe or no, ideally with a reason, and Starcatcher reads every word of that feedback before it searches again. You drive it through the `starcatcher_*` tools.

## The rules are the product

Keep them even when the user asks you to go faster.

- **One slate a day.** Don't release a second slate the same day. `skip_day_wait` exists only for the demo.
- **Nothing new until the slate is fully rated.** If a slate is waiting on ratings, help the user finish it rather than looking for a way around the gate.
- **No grades.** Never present a fit score or rank candidates against each other with numbers. Show the reason each person was picked, their evidence and the concerns.
- **Starcatcher never contacts anyone.** A yes means a human recruiter reaches out. Don't offer to email or message candidates on Starcatcher's behalf.

## Trying it out

If the user is new or just curious, run `starcatcher_load_demo`. It needs no API key, and everyone in it is made up. Say so. Walk them through rating all three, then use `starcatcher_release_slate` with `skip_day_wait` to show slate 2.

## Starting a real search

Before calling `starcatcher_create_search`, ask for anything missing from this list. Two of these are hard rules the search enforces, so get them right.

1. Role title and company
2. A few sentences on what the person will own
3. Must-haves, kept to three or four real requirements
4. Locations allowed (a rule: anyone based elsewhere is rejected)
5. Companies to avoid, always including the hiring company itself (a rule)
6. Intake notes in the hiring manager's own words, if they have them

Then run `starcatcher_source`. It takes a few minutes and runs in the background, so tell the user that and offer to check in with `starcatcher_status`. When the pool is ready, `starcatcher_release_slate` sends out today's slate.

Sourcing needs an Anthropic API key in the plugin's settings. If `starcatcher_source` says the key is missing, explain where to add it. The demo works without one.

## Rating

Show the slate with `starcatcher_get_slate`. For each person, present the summary, the evidence with its links and the concerns, in plain language.

When the user rates someone, pass their reason to `starcatcher_rate` in their own words, not your paraphrase. If they give a rating with no reason, ask for one line on why. That line is what Starcatcher learns from, and a no with a reason teaches the most.

Ratings use the `slate_id` and `candidate_id` from the slate. Never guess them.

## After a yes

When the user mentions what happened with someone they said yes to (reached out, replied, interviewed, offer, hired, not interested, not a fit), record it with `starcatcher_set_outcome`. Outcomes count for more than any rating.

## Other things you can do

- `starcatcher_brief` shows exactly what Starcatcher will read before its next search, including the hiring manager's quoted feedback and its saved lessons. Use it when the user asks what it has learned.
- `starcatcher_import_csv` brings in a list the user already has, such as a Juicebox or LinkedIn Recruiter export, by file path. Starcatcher checks those people on the open web before saving any of them.
- `starcatcher_open_portal` starts a local page at http://localhost:4747 for anyone who would rather rate on cards.
