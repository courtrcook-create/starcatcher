# Rating sharing: what's collected, and Arra's commitments

Starcatcher can share an anonymized copy of your ratings with Arra. It is **off by default**, and Starcatcher works fully without it. This page says exactly what happens when you turn it on. It is also Arra's public commitment about how that data is handled.

*Terms version: 2026-12-03.v1*

"Arra" on this page means **Arra Talent LLC**, a Minnesota limited liability company. Arra Talent LLC collects shared ratings, owns the resulting dataset, and is the party to every data license.

## The deal

Turn on sharing with `starcatcher share on`. In return you get **5 profiles a day instead of 3** on roles that use the default slate size. You can turn it off at any time, and sharing it is never required for anything else.

Arra combines shared ratings into a dataset about how experienced hiring teams judge fit, and may license that dataset to AI companies and researchers.

## What is sent

For each profile you rate, after you turn sharing on:

- **The role:** title, seniority, must-haves and nice-to-haves, and the state or country it's based in
- **The profile, de-identified:** headline, career summary, what they built, Starcatcher's concerns and fit read, their state or country, and their employer **only if it's a large, well-known company** (every other employer becomes `[employer]`)
- **Your judgment:** yes, maybe or no, your reason, and the month you rated it
- **What happened next,** if you record it (reached out, interviewed, hired and so on), with the month
- **About you:** your role (hiring manager, recruiter, founder, other) and a range for your years in hiring
- **Context:** which profiles you rated side by side, using a random key

## What is never sent

- Names, of the candidate or anyone else. Every known name is removed, including first names on their own.
- Profile links, photos, emails, phone numbers, social handles or any URL
- Your company's name, the role's description, your intake notes, the job description, or pay
- Any rating made before you turned sharing on
- **Anyone found through a paid data tool or an imported export.** Only people Starcatcher found on the open web are ever eligible. Data you licensed from a vendor stays yours.
- **Anyone based in Europe or the UK.** Those profiles are kept on your machine entirely.
- Roles where you set `"share": false` in the role file

Run `starcatcher share preview` at any time to see the exact records that would be sent, and why anything is held back.

## How it's protected

1. **De-identified on your computer, before sending.** Names and contact details are removed, cities become states, small employers become placeholders, and timestamps become months.
2. **Checked again on arrival.** Anything with an email, link, phone number or data-vendor name is rejected. Anything that might still name a person is stored as *needs review* and kept out of every dataset until a human has checked it.
3. **Your consent is on record on both sides.** When you agree, Arra records which version of these terms you saw (checked word for word against this repo), that you confirmed you're allowed to share, and when. You keep the same receipt. Withdrawals and deletion requests are recorded too, and that record can't be edited or erased. Arra refuses any rating from an install without consent on record.
4. **Stored separately and locked down.** Shared ratings live in a database used for nothing else. Nothing outside can read it. Your install is known only by a one-way hash of a random ID: no name, no email, no account. Like any web service, the hosting provider keeps standard request logs (including the network address a request came from) for a short period. Arra never copies them into the dataset.
5. **Private on your computer too.** Starcatcher's local folder, which holds the real names of people you've rated, is readable only by your own account.

## Arra's commitments

Arra commits to:

- **maintain and use this data only in de-identified form,** and **never attempt to re-identify** anyone in it;
- **contractually require every recipient** of the data to do the same, and to not use it to make or inform decisions about any individual;
- release data only as versioned snapshots under a signed data license, and keep a record of every release;
- honor deletion: `starcatcher share delete` removes everything your install has sent and keeps it out of any future release;
- never apply these terms to anything you shared under an earlier version, or change what's collected without asking you again first. A new terms version means nothing is sent until you agree to it.

## Questions

Courtney Cook, Arra · [arratalent.com](https://arratalent.com)
