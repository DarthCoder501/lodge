# Spec: inbound

Intent: the copied-mail rows in `CAPABILITY-MAP.md`.

## Objective

A signed-in person can put mail into Lodge on this machine without a public inbound domain. Lodge reserves one address per account for later. That address does not receive mail yet.

This module accepts a parsed message, or one `.eml` file. It dedupes by `Message-ID`. A recognized message sets an application through the same path `sync` already uses. An older message does not replace a newer stage.

`outlook-backfill` ships in this same pass. It reads the Outlook tab the person already has open, from 2026-08-04 through the day it runs, and calls this module. It copies applications, rejections, and offers. A rejection after an application sets the stage to rejected. An offer sets the stage to offer. It does not store a mailbox password. Messages may arrive in any order.

The applications list shows company, role, and stage as separate text. Each stage has a filter, and each cycle has a filter. Source opens that exact message in a new tab. An Outlook link uses `/mail/deeplink/read/` so the new tab stays on the message. Delete removes a row that is not an application.

### Contract

Other modules depend on this shape and on nothing else from inbound.

```typescript
interface InboundMessage {
  messageId: string
  fromName: string
  fromAddress: string
  subject: string
  snippet: string
  url: string
  at: Date
}

interface ReservedAddress {
  localPart: string
  display: string
}

interface Inbound {
  reserveAddress(accountId: string): Promise<ReservedAddress>
  ingestMessage(input: {
    accountId: string
    mailboxAddress: string
    message: InboundMessage
  }): Promise<{ stored: boolean; applicationId: string | null }>
  ingestEml(input: {
    accountId: string
    mailboxAddress: string
    raw: string
  }): Promise<{ stored: number; skipped: number }>
  copyOutlookPass(input: {
    accountId: string
    mailboxAddress: string
    messages: InboundMessage[]
  }): Promise<{ stored: number; skipped: number }>
}
```

`reserveAddress` returns the same `localPart` for that account every time. `localPart` is `u` plus the account id, for example `u15`. `display` is `{localPart}@localhost`.

`ingestMessage` stores the message once per account per `messageId`. A second call with the same id returns `stored: false` and does not change the application.

`applicationId` is set when the existing classifier keeps the message. When the classifier rejects it, the id is still stored for dedupe and `applicationId` is null.

`copyOutlookPass` keeps a message when its `at` is 2026-08-04 00:00 in America/New_York or later, and the classifier keeps it. Anything earlier, or anything the classifier rejects, is skipped and not stored.

`ingestEml` reads one RFC 822 message. When that message has `message/rfc822` parts, or parts whose filename ends in `.eml`, each of those parts is its own message. The outer message is also ingested when it has its own `Message-ID` and is not only a wrapper of those parts. More than 50 messages in one file fails the call and stores none of them.

`messageId` is the `Message-ID` header with surrounding whitespace removed and one pair of angle brackets removed. The rest is kept as written. A message with no `Message-ID` is skipped. `ingestEml` counts that skip. `ingestMessage` fails with `VALIDATION_ERROR` when `messageId` is blank.

`mailboxAddress` is the inbox the mail was taken from, trimmed and lowercased. The first ingest for that address creates a `lodge.mailboxes` row with a null refresh token. The provider is `gmail` when the host is `gmail.com` or `googlemail.com`. Otherwise it is `outlook`. Sync already skips a null token, so this row is not read from Google or Microsoft.

`url` must start with `https://`. When the caller has no per-message link, inbound uses `https://outlook.office.com/mail/`.

`at` comes from the `Date` header. A missing or unreadable date skips that message.

The account page shows `display` and the sentence "Reserved. This address does not receive mail yet."

Errors use the identity shape:

```typescript
interface APIError {
  error: {
    code: "VALIDATION_ERROR" | "UNAUTHENTICATED" | "EMAIL_UNVERIFIED"
    message: string
  }
}
```

`ingestMessage` and `ingestEml` call `assertCanConnectMailbox` first. An unverified account fails with `EMAIL_UNVERIFIED` and stores nothing.

## Tech Stack

- TypeScript
- Next.js App Router
- PostgreSQL hosted on Supabase, in the private `lodge` schema
- The server reads and writes the rows. The browser never sees the database URL.

No new dependency. No Postmark, Mailgun, or Resend. No `mailparser`. The `.eml` reader in this module decodes `quoted-printable` and `base64` text parts. It prefers `text/plain` for the snippet, then falls back to text from `text/html` with tags removed. The snippet is at most 280 characters, which is what `stages` already stores.

## Commands

```
Dev:   npm run dev
Test:  npm test
Lint:  npm run lint
Build: npm run build
```

## Project Structure

```
CAPABILITY-MAP.md                 → Module index
SPEC-inbound.md                   → This spec
src/lodge/inbound.ts              → Reserve, parse, dedupe, ingest
src/app/(lodge)/account/page.tsx  → Shows the reserved address
supabase/migrations/              → inbound_addresses and inbound_messages
tests/lodge/inbound.test.ts       → Parser and ingest tests
```

This module does not take over sign-in, OAuth connect, or the stage list. It calls the application update `sync` already uses. `outlook-backfill` is not in these files.

## Code Style

TypeScript. `camelCase` for functions and fields. `PascalCase` for types. Module ids stay kebab-case in filenames and docs.

Normalize the mailbox address before storing or comparing it. Store the `Message-ID` only after the bracket trim above. Never log the raw `.eml`.

```typescript
function messageId(value: string): string {
  const trimmed = value.trim()
  if (trimmed.startsWith("<") && trimmed.endsWith(">")) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}
```

## Testing Strategy

Tests live in `tests/lodge/inbound.test.ts`. Run them with `npm test`.

The tests follow `tests/lodge/sync.test.ts`: apply the SQL migrations, then use the database. They do not call Gmail, Microsoft, or a mail provider. They do not open a browser.

The success criteria are the required cases. A change to parse, dedupe, or the reserved address updates those tests in the same change.

## Boundaries

- Always: scope every read and write by the signed-in account, call `assertCanConnectMailbox` before ingest, dedupe by `Message-ID` per account, keep a null refresh token on an inbound mailbox, enable row level security on the new tables with no Data API policies, run `npm test` before this module is called done.
- Ask first: a live domain, a mail provider, a dependency, a cap other than 50 messages per file, a reserved address other than `u{accountId}@localhost`.
- Never: commit secrets, store or log a mailbox password, open Outlook from this module, send mail, accept a file that is not one `.eml`, return one account's messages to another account.

## Success Criteria

- `reserveAddress` for one account returns the same `u{accountId}` every time. A second account gets a different local part.
- The account page shows that display address and says it does not receive mail yet.
- An unverified account cannot ingest. Nothing is stored.
- Ingesting the same `Message-ID` twice stores one row. The second call does not change the application.
- Account A cannot see account B's reserved address or ingested messages.
- A message the classifier keeps creates or updates one application. The stage matches a synced copy of that same message.
- A message the classifier rejects stores the `Message-ID` and creates no application.
- An `.eml` with two `message/rfc822` attachments stores two messages, each under its own `Message-ID`.
- An `.eml` with 51 messages stores nothing.
- A message whose `Date` is older than the application's current `occurred_at` does not change the stage.
- The inbound mailbox row has a null refresh token. A sync run does not call Google or Microsoft for it.
- No test and no ingest path calls Postmark, Mailgun, Resend, Gmail, or Microsoft.
- `copyOutlookPass` stores an application message dated 2026-08-04 and does not store a message dated 2026-08-03. A message the classifier rejects is not stored by the pass.
- A later rejection on the same application sets the stage to rejected. A later offer sets the stage to offer.
- Source is the message URL and opens in a new tab.
- Delete hides that row from the signed-in account only.
- The stage filter and the cycle filter can both be on. Company, role, and stage are separate text.

## Decisions

Approved:

- The reserved address is `u{accountId}@localhost` until a domain exists.
- One `.eml` may contain at most 50 messages. Over that, the file is rejected and nothing from it is stored.
- There is no provider and no new package.
- The Outlook pass starts at 2026-08-04 and is part of this delivery.

## Open Questions

None. The domain stays unset on purpose. The start date is recorded for the next module.
