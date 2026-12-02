import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { exec, query } from "../../src/identity/db.ts";
import { IdentityError } from "../../src/identity/errors.ts";
import { signInWithProvider } from "../../src/identity/provider-sign-in.ts";
import { signOut } from "../../src/identity/session.ts";
import { signUpWithPassword } from "../../src/identity/sign-up.ts";
import { messageLink } from "../../src/lodge/mail.ts";
import {
  copyOutlookPass,
  ingestEml,
  ingestMessage,
  parseEml,
  reserveAddress,
  type InboundMessage,
} from "../../src/lodge/inbound.ts";
import { ensureSync } from "../../src/lodge/store.ts";

process.env.IDENTITY_COOKIE_STORE = "memory";

const owner = "inbound.owner@example.com";
const other = "inbound.other@example.com";
const school = "joshua.peguero24@my.stjohns.edu";

function letter(input: {
  id: string;
  date: string;
  from: string;
  subject: string;
  body: string;
  type?: string;
  encoding?: string;
}): string {
  const headers = [
    `Message-ID: <${input.id}>`,
    `Date: ${input.date}`,
    `From: ${input.from}`,
    `Subject: ${input.subject}`,
    `Content-Type: ${input.type ?? "text/plain; charset=utf-8"}`,
  ];
  if (input.encoding) headers.push(`Content-Transfer-Encoding: ${input.encoding}`);
  return `${headers.join("\r\n")}\r\n\r\n${input.body}`;
}

function wrap(messages: string[]): string {
  const boundary = "bound";
  const parts = messages
    .map(
      (message) =>
        `--${boundary}\r\nContent-Type: message/rfc822\r\n\r\n${message}`,
    )
    .join("\r\n");
  return [
    "From: Joshua <joshua.peguero24@my.stjohns.edu>",
    "Date: Tue, 4 Aug 2026 12:00:00 -0400",
    "Subject: batch",
    "Message-ID: <outer@school.edu>",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    parts,
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

function offer(at: string): InboundMessage {
  return {
    messageId: "<offer@acme.com>",
    fromName: "Hiring",
    fromAddress: "jobs@acme.com",
    subject: "Your offer for the Design role",
    snippet: "We are pleased to offer you the role.",
    url: "https://outlook.office.com/mail/inbox/id/offer",
    at: new Date(at),
  };
}

async function removePeople(): Promise<void> {
  await query("delete from identity.accounts where email = any($1::text[])", [
    [owner, other, "inbound.unverified@example.com"],
  ]);
}

before(async () => {
  const dir = join("supabase", "migrations");
  for (const name of readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    await exec(readFileSync(join(dir, name), "utf8"));
  }
  await removePeople();
});

after(async () => {
  await signOut();
  await removePeople();
});

beforeEach(async () => {
  await signOut();
  await removePeople();
});

test("an outlook source link keeps the message id in the inbox path", () => {
  assert.equal(
    messageLink(
      "https://outlook.cloud.microsoft/mail/id/AAQk%2Babc%3D?q=offer",
    ),
    "https://outlook.office.com/mail/deeplink/read/AAQk%2Babc%3D",
  );
  assert.equal(
    messageLink("https://mail.google.com/mail/u/0/#all/x"),
    "https://mail.google.com/mail/u/0/#all/x",
  );
});

test("reserves one localhost address per account", async () => {
  const user = await signInWithProvider({
    provider: "google",
    email: owner,
    linkAsMailbox: false,
  });
  const first = await reserveAddress(user.id);
  const second = await reserveAddress(user.id);
  assert.equal(first.localPart, `u${user.id}`);
  assert.equal(first.display, `${first.localPart}@localhost`);
  assert.deepEqual(second, first);

  await signOut();
  const stranger = await signInWithProvider({
    provider: "google",
    email: other,
    linkAsMailbox: false,
  });
  const theirs = await reserveAddress(stranger.id);
  assert.notEqual(theirs.localPart, first.localPart);
  const seen = await query<{ local_part: string }>(
    `select local_part from lodge.inbound_addresses where account_id = $1::bigint`,
    [stranger.id],
  );
  assert.deepEqual(
    seen.map((row) => row.local_part),
    [theirs.localPart],
  );
});

test("an unverified account stores nothing", async () => {
  const user = await signUpWithPassword({
    email: "inbound.unverified@example.com",
    password: "long-enough-1",
  });
  await assert.rejects(
    () =>
      ingestMessage({
        accountId: user.id,
        mailboxAddress: school,
        message: offer("2026-09-01T15:00:00-04:00"),
      }),
    (error: unknown) => {
      assert.ok(error instanceof IdentityError);
      assert.equal(error.code, "EMAIL_UNVERIFIED");
      return true;
    },
  );
  const rows = await query(
    `select message_id from lodge.inbound_messages where account_id = $1::bigint`,
    [user.id],
  );
  assert.equal(rows.length, 0);
});

test("stores one application and ignores a repeat and an older stage", async () => {
  const user = await signInWithProvider({
    provider: "google",
    email: owner,
    linkAsMailbox: false,
  });
  const kept = await ingestMessage({
    accountId: user.id,
    mailboxAddress: school,
    message: offer("2026-09-01T15:00:00-04:00"),
  });
  const repeat = await ingestMessage({
    accountId: user.id,
    mailboxAddress: school,
    message: offer("2026-09-01T15:00:00-04:00"),
  });
  const older = await ingestMessage({
    accountId: user.id,
    mailboxAddress: school,
    message: {
      ...offer("2026-08-04T15:00:00-04:00"),
      messageId: "<applied@acme.com>",
      subject: "Thank you for applying for the Design role",
      snippet: "Thank you for applying for the Design role.",
    },
  });
  assert.equal(kept.stored, true);
  assert.ok(kept.applicationId);
  assert.equal(repeat.stored, false);
  assert.equal(older.stored, true);
  const applications = await query<{ stage: string; message_id: string }>(
    `select stage, message_id from lodge.applications where account_id = $1::bigint`,
    [user.id],
  );
  assert.equal(applications.length, 1);
  assert.equal(applications[0]?.stage, "offer");
  assert.equal(applications[0]?.message_id, "offer@acme.com");
  const mailbox = await query<{ provider: string; refresh_token: string | null }>(
    `select provider, refresh_token from lodge.mailboxes
     where account_id = $1::bigint and address = $2`,
    [user.id, school],
  );
  assert.equal(mailbox[0]?.provider, "outlook");
  assert.equal(mailbox[0]?.refresh_token, null);
  await ensureSync(user.id);
  const runs = await query(
    `select r.id from lodge.sync_runs r
     join lodge.mailboxes m on m.id = r.mailbox_id
     where m.account_id = $1::bigint`,
    [user.id],
  );
  assert.equal(runs.length, 0);

  await signOut();
  const stranger = await signInWithProvider({
    provider: "google",
    email: other,
    linkAsMailbox: false,
  });
  const hidden = await query(
    `select message_id from lodge.inbound_messages where account_id = $1::bigint`,
    [stranger.id],
  );
  assert.equal(hidden.length, 0);
});

test("a rejected message is recorded and a blank id is not", async () => {
  const user = await signInWithProvider({
    provider: "google",
    email: owner,
    linkAsMailbox: false,
  });
  const ignored = await ingestMessage({
    accountId: user.id,
    mailboxAddress: "ada@gmail.com",
    message: {
      messageId: "lunch-1",
      fromName: "Friend",
      fromAddress: "friend@gmail.com",
      subject: "Lunch tomorrow",
      snippet: "See you at noon",
      url: "not-https",
      at: new Date("2026-08-10T12:00:00-04:00"),
    },
  });
  assert.equal(ignored.stored, true);
  assert.equal(ignored.applicationId, null);
  const mailbox = await query<{ provider: string }>(
    `select provider from lodge.mailboxes where account_id = $1::bigint`,
    [user.id],
  );
  assert.equal(mailbox[0]?.provider, "gmail");
  const applications = await query(
    `select id from lodge.applications where account_id = $1::bigint`,
    [user.id],
  );
  assert.equal(applications.length, 0);
  await assert.rejects(
    () =>
      ingestMessage({
        accountId: user.id,
        mailboxAddress: school,
        message: { ...offer("2026-09-01T15:00:00-04:00"), messageId: "  " },
      }),
    (error: unknown) => {
      assert.ok(error instanceof IdentityError);
      assert.equal(error.code, "VALIDATION_ERROR");
      return true;
    },
  );
});

test("unpacks two attached messages and rejects a 51st", async () => {
  const parsed = parseEml(
    wrap([
      letter({
        id: "one@acme.com",
        date: "Tue, 4 Aug 2026 10:00:00 -0400",
        from: "Hiring <jobs@acme.com>",
        subject: "Thank you for applying for the Design role",
        body: "Thank you for applying.",
      }),
      letter({
        id: "two@acme.com",
        date: "Tue, 1 Sep 2026 10:00:00 -0400",
        from: "=?UTF-8?B?SGlyaW5n?= <jobs@acme.com>",
        subject: "Your offer for the Design role",
        body: "We are pleased to offer you the role.",
        type: "text/html; charset=utf-8",
        encoding: "quoted-printable",
      }),
    ]),
  );
  assert.deepEqual(
    parsed.map((message) => message.messageId),
    ["one@acme.com", "two@acme.com"],
  );
  assert.equal(parsed[1]?.fromName, "Hiring");
  assert.match(parsed[1]?.snippet ?? "", /pleased to offer/);

  const user = await signInWithProvider({
    provider: "google",
    email: owner,
    linkAsMailbox: false,
  });
  const stored = await ingestEml({
    accountId: user.id,
    mailboxAddress: school,
    raw: wrap([
      letter({
        id: "one@acme.com",
        date: "Tue, 4 Aug 2026 10:00:00 -0400",
        from: "Hiring <jobs@acme.com>",
        subject: "Thank you for applying for the Design role",
        body: "Thank you for applying.",
      }),
      letter({
        id: "two@acme.com",
        date: "Tue, 1 Sep 2026 10:00:00 -0400",
        from: "Hiring <jobs@acme.com>",
        subject: "Your offer for the Design role",
        body: "We are pleased to offer you the role.",
      }),
    ]),
  });
  assert.deepEqual(stored, { stored: 2, skipped: 0 });
  const stage = await query<{ stage: string }>(
    `select stage from lodge.applications where account_id = $1::bigint`,
    [user.id],
  );
  assert.equal(stage.length, 1);
  assert.equal(stage[0]?.stage, "offer");

  const many = Array.from({ length: 51 }, (_item, index) =>
    letter({
      id: `n${index}@acme.com`,
      date: "Tue, 4 Aug 2026 10:00:00 -0400",
      from: "Hiring <jobs@acme.com>",
      subject: "Thank you for applying",
      body: "Thank you for applying.",
    }),
  );
  await assert.rejects(
    () => ingestEml({ accountId: user.id, mailboxAddress: school, raw: wrap(many) }),
    (error: unknown) => {
      assert.ok(error instanceof IdentityError);
      assert.equal(error.message, "This file has more than 50 messages");
      return true;
    },
  );
  const ids = await query(
    `select message_id from lodge.inbound_messages
     where account_id = $1::bigint and message_id like 'n%'`,
    [user.id],
  );
  assert.equal(ids.length, 0);
});

test("the Outlook pass starts on 2026-08-04 and skips other mail", async () => {
  const user = await signInWithProvider({
    provider: "google",
    email: owner,
    linkAsMailbox: false,
  });
  const result = await copyOutlookPass({
    accountId: user.id,
    mailboxAddress: school,
    messages: [
      offer("2026-08-03T23:00:00-04:00"),
      {
        ...offer("2026-08-04T00:00:00-04:00"),
        messageId: "<edge@acme.com>",
      },
      {
        messageId: "lunch-2",
        fromName: "Friend",
        fromAddress: "friend@gmail.com",
        subject: "Lunch tomorrow",
        snippet: "See you at noon",
        url: "https://outlook.office.com/mail/",
        at: new Date("2026-08-10T12:00:00-04:00"),
      },
    ],
  });
  assert.deepEqual(result, { stored: 1, skipped: 2 });
  const rows = await query<{ message_id: string }>(
    `select message_id from lodge.inbound_messages where account_id = $1::bigint`,
    [user.id],
  );
  assert.deepEqual(
    rows.map((row) => row.message_id),
    ["edge@acme.com"],
  );
});
