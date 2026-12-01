# Capability Map: Inbox Stages

Approved with one change: an OA that has been received and not done is its own stage.

| Module id | Responsibility | Depends on |
|---|---|---|
| identity | Accounts and sessions. Anyone can sign up with Google, Microsoft, or email and password. The email is verified before a mailbox can be connected. A Google or Microsoft login asks whether that same account should be linked for sync. | — |
| mailboxes | Connect and disconnect Gmail and Outlook. More than one inbox per person, including school mail on those providers. | identity |
| sync | Background read of a connected inbox. The person can leave the page or close the site. A small notice if it finishes while they are still here. The next open shows the result. | mailboxes |
| stages | One application record per role. A recognized email or a confirmation sets the stage. Application-shaped mail that does not match a known template leaves the stage and opens a review prompt. Confirming sets that application’s stage. Marking it “not a move” clears the prompt. A confirm does not add a template for anyone else. A message from inbound sets the stage the same way. An older message does not replace a newer stage. | sync, inbound |
| inbound | Local ingest of one message or one .eml file for the signed-in account. Dedupes by Message-ID. Reserves one future address per account. The address does not receive mail until a domain exists. | identity |
| outlook-backfill | A browser pass over the Outlook mailbox the person is already signed into, from a date they supply, copying application mail into inbound. Does not store the mailbox password. | inbound |
| inbox-ui | The list, a popup of only what is new since last time, pins, newest applications, and the link to the email. | stages |
| alerts | Optional push when a recognized email is a positive next step: an OA, an interview, a request to set up a call, an offer. | stages |
| stats | Totals for the search, overall and per cycle, plus the round note on each application. Keeps every milestone a sync finds. | stages |

Build order: identity → mailboxes → sync → stages → inbox-ui and alerts in parallel → stats.

Copied mail: identity → inbound → outlook-backfill. Stages accepts a message from sync or from inbound.

## Stage list

Owned by `stages`. Recorded here so later specs use the same words.

- `applied`
- `oa-not-done` — an OA was received and has not been completed
- `interview-not-done` — an interview was received and has not been done
- `in-progress` — the OA or the interview is done, and they are waiting on the company
- `offer`
- `rejected`

Assumption: “OA not completed or done yet” is `oa-not-done`. Completing the OA moves the application to `in-progress`, the same way completing an interview does.

## Copied mail

Approved with the map on 2026-12-01. `stages` now also accepts inbound. The other earlier rows stay.

- `inbound` stores a message or an `.eml` on this machine. It dedupes by Message-ID. It reserves one address per account. That address does not receive mail until a domain exists.
- `outlook-backfill` reads the Outlook tab the person is already signed into. The pass starts at 2026-08-04 and stops at the day it runs. It copies application mail into `inbound`. It does not store the school password. Messages may arrive in any order.
- `SPEC-inbound.md` is the spec for `inbound`. `outlook-backfill` waits until that spec is approved. The pass does not run in the spec turn.

## Outside every module

- Taking the next step inside the app (scheduling, replying)
- Inboxes that are not Gmail or Outlook
- Push for a review prompt
- Teaching the shared template list from one person’s confirm
