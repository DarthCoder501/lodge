import { query } from "../identity/db.ts";
import { IdentityError } from "../identity/errors.ts";
import { assertCanConnectMailbox } from "../identity/mailbox-gate.ts";
import type { LoginProvider } from "../identity/types.ts";
import { classifyMail, type MailMessage } from "./classify.ts";
import { messageLink } from "./mail.ts";
import { applyCopiedMessage } from "./store.ts";

export type InboundMessage = {
  messageId: string;
  fromName: string;
  fromAddress: string;
  subject: string;
  snippet: string;
  url: string;
  at: Date;
};

const outlookMessageUrl = "https://outlook.office.com/mail/";
const maxEmlMessages = 50;

// 2026-08-04 00:00 in America/New_York. August is EDT (UTC-4).
export const outlookPassSince = new Date("2026-08-04T00:00:00-04:00");

export function messageIdFromHeader(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith("<") && trimmed.endsWith(">") && trimmed.length > 2) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function reserveLocalPart(accountId: string): string {
  return `u${accountId}`;
}

export async function reserveAddress(
  accountId: string,
): Promise<{ localPart: string; display: string }> {
  const localPart = reserveLocalPart(accountId);
  await query(
    `insert into lodge.inbound_addresses (account_id, local_part)
     values ($1::bigint, $2)
     on conflict (account_id) do nothing`,
    [accountId, localPart],
  );
  return { localPart, display: `${localPart}@localhost` };
}

export async function ingestMessage(input: {
  accountId: string;
  mailboxAddress: string;
  message: InboundMessage;
}): Promise<{ stored: boolean; applicationId: string | null }> {
  await requireVerified(input.accountId);
  const messageId = messageIdFromHeader(input.message.messageId);
  if (!messageId) {
    throw new IdentityError("VALIDATION_ERROR", "This message has no Message-ID");
  }
  if (Number.isNaN(input.message.at.getTime())) {
    throw new IdentityError("VALIDATION_ERROR", "This message has no date");
  }
  const mailboxAddress = input.mailboxAddress.trim().toLowerCase();
  if (!mailboxAddress) {
    throw new IdentityError("VALIDATION_ERROR", "Enter the mailbox address");
  }
  const mailboxId = await mailboxFor(input.accountId, mailboxAddress);
  const url = messageLink(
    input.message.url.startsWith("https://")
      ? input.message.url
      : outlookMessageUrl,
  );
  const inserted = await query<{ message_id: string }>(
    `insert into lodge.inbound_messages (account_id, message_id, mailbox_id)
     values ($1::bigint, $2, $3::bigint)
     on conflict (account_id, message_id) do nothing
     returning message_id`,
    [input.accountId, messageId, mailboxId],
  );
  if (!inserted[0]) {
    if (url.includes("/id/") || url.includes("mail.google.com")) {
      await query(
        `update lodge.applications
         set source_url = $3
         where account_id = $1::bigint and message_id = $2`,
        [input.accountId, messageId, url],
      );
    }
    return { stored: false, applicationId: null };
  }
  const mail: MailMessage = {
    id: messageId,
    fromName: input.message.fromName,
    fromAddress: input.message.fromAddress,
    subject: input.message.subject,
    snippet: input.message.snippet,
    url,
    at: input.message.at,
  };
  await applyCopiedMessage(input.accountId, mailboxId, mail, mailboxAddress);
  const classified = classifyMail(mail, mailboxAddress);
  if (!classified) return { stored: true, applicationId: null };
  const applications = await query<{ id: string }>(
    `select id::text as id from lodge.applications
     where account_id = $1::bigint and dedupe = $2`,
    [input.accountId, classified.dedupe],
  );
  return { stored: true, applicationId: applications[0]?.id ?? null };
}

export async function ingestEml(input: {
  accountId: string;
  mailboxAddress: string;
  raw: string;
}): Promise<{ stored: number; skipped: number }> {
  await requireVerified(input.accountId);
  const messages = parseEml(input.raw);
  let stored = 0;
  let skipped = 0;
  for (const message of messages) {
    if (!message.messageId || Number.isNaN(message.at.getTime())) {
      skipped += 1;
      continue;
    }
    const result = await ingestMessage({
      accountId: input.accountId,
      mailboxAddress: input.mailboxAddress,
      message,
    });
    if (result.stored) stored += 1;
    else skipped += 1;
  }
  return { stored, skipped };
}

// shortcut: the open Outlook list exposes an item id, not the Message-ID header. Dedupe uses the id passed in.
export async function copyOutlookPass(input: {
  accountId: string;
  mailboxAddress: string;
  messages: InboundMessage[];
}): Promise<{ stored: number; skipped: number }> {
  let stored = 0;
  let skipped = 0;
  for (const message of input.messages) {
    if (message.at.getTime() < outlookPassSince.getTime()) {
      skipped += 1;
      continue;
    }
    const mail: MailMessage = {
      id: messageIdFromHeader(message.messageId),
      fromName: message.fromName,
      fromAddress: message.fromAddress,
      subject: message.subject,
      snippet: message.snippet,
      url: message.url.startsWith("https://") ? message.url : outlookMessageUrl,
      at: message.at,
    };
    if (!mail.id || !classifyMail(mail, input.mailboxAddress)) {
      skipped += 1;
      continue;
    }
    const result = await ingestMessage({
      accountId: input.accountId,
      mailboxAddress: input.mailboxAddress,
      message: { ...message, messageId: mail.id, url: mail.url },
    });
    if (result.stored) stored += 1;
    else skipped += 1;
  }
  return { stored, skipped };
}

export function parseEml(raw: string): InboundMessage[] {
  const messages: InboundMessage[] = [];
  collect(raw, messages);
  if (messages.length > maxEmlMessages) {
    throw new IdentityError(
      "VALIDATION_ERROR",
      "This file has more than 50 messages",
    );
  }
  return messages;
}

function collect(raw: string, out: InboundMessage[]): void {
  const splitAt = raw.search(/\r?\n\r?\n/);
  const headerText = splitAt === -1 ? raw : raw.slice(0, splitAt);
  const body = splitAt === -1 ? "" : raw.slice(splitAt).replace(/^\r?\n\r?\n/, "");
  const headers = headerMap(headerText);
  const type = headers.get("content-type") ?? "text/plain";
  const decoded = decodeTransfer(body, headers.get("content-transfer-encoding") ?? "");
  const boundary = headerParam(type, "boundary");
  if (boundary) {
    let plain = "";
    let html = "";
    let nested = 0;
    for (const part of multipartParts(decoded, boundary)) {
      const partSplit = part.search(/\r?\n\r?\n/);
      const partHeaders = headerMap(partSplit === -1 ? part : part.slice(0, partSplit));
      const partBody =
        partSplit === -1 ? "" : part.slice(partSplit).replace(/^\r?\n\r?\n/, "");
      const partDecoded = decodeTransfer(
        partBody,
        partHeaders.get("content-transfer-encoding") ?? "",
      );
      if (isNested(partHeaders)) {
        nested += 1;
        collect(partDecoded, out);
        continue;
      }
      const partType = (partHeaders.get("content-type") ?? "").toLowerCase();
      if (partType.startsWith("text/plain") && !plain) plain = partDecoded;
      else if (partType.startsWith("text/html") && !html) html = partDecoded;
    }
    if (nested > 0 && !plain.trim() && !html.trim()) return;
    pushMessage(headers, plain || stripHtml(html), out);
    return;
  }
  if (isNested(headers)) {
    collect(decoded, out);
    return;
  }
  const text = type.toLowerCase().includes("text/html") ? stripHtml(decoded) : decoded;
  pushMessage(headers, text, out);
}

function pushMessage(
  headers: Map<string, string>,
  text: string,
  out: InboundMessage[],
): void {
  const messageId = messageIdFromHeader(headers.get("message-id") ?? "");
  const at = new Date(headers.get("date") ?? "");
  if (!messageId || Number.isNaN(at.getTime())) return;
  const from = fromHeader(decodeWords(headers.get("from") ?? ""));
  const snippet = text.replace(/\s+/g, " ").trim().slice(0, 280);
  out.push({
    messageId,
    fromName: from.name,
    fromAddress: from.address,
    subject: decodeWords(headers.get("subject") ?? ""),
    snippet,
    url: outlookMessageUrl,
    at,
  });
}

function isNested(headers: Map<string, string>): boolean {
  const type = headers.get("content-type") ?? "";
  const file =
    headerParam(headers.get("content-disposition") ?? "", "filename") ||
    headerParam(type, "name");
  return (
    type.toLowerCase().startsWith("message/rfc822") ||
    file.toLowerCase().endsWith(".eml")
  );
}

function headerMap(headerText: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of headerText.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const index = line.indexOf(":");
    if (index === -1) continue;
    const name = line.slice(0, index).trim().toLowerCase();
    if (!map.has(name)) map.set(name, line.slice(index + 1).trim());
  }
  return map;
}

function headerParam(header: string, name: string): string {
  const match = header.match(
    new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, "i"),
  );
  return (match?.[1] ?? match?.[2] ?? "").trim();
}

function multipartParts(body: string, boundary: string): string[] {
  const parts: string[] = [];
  for (const chunk of body.split(`--${boundary}`).slice(1)) {
    if (chunk.startsWith("--")) break;
    const part = chunk.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
    if (part.trim()) parts.push(part);
  }
  return parts;
}

function decodeTransfer(body: string, encoding: string): string {
  const enc = encoding.trim().toLowerCase();
  if (enc === "base64") {
    return Buffer.from(body.replace(/\s/g, ""), "base64").toString("utf8");
  }
  if (enc !== "quoted-printable") return body;
  const bytes: number[] = [];
  const soft = body.replace(/=\r?\n/g, "");
  for (let i = 0; i < soft.length; i += 1) {
    if (soft[i] === "=" && /[0-9A-Fa-f]{2}/.test(soft.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(soft.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(soft.charCodeAt(i) & 0xff);
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

function decodeWords(value: string): string {
  return value.replace(
    /=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g,
    (_all, _charset: string, encoding: string, text: string) => {
      if (encoding.toUpperCase() === "B") {
        return Buffer.from(text, "base64").toString("utf8");
      }
      return decodeTransfer(text.replaceAll("_", " "), "quoted-printable");
    },
  );
}

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

function fromHeader(value: string): { name: string; address: string } {
  const match = value.match(/^(.*)<([^>]+)>\s*$/);
  if (!match) return { name: "", address: value.trim() };
  return {
    name: match[1].replaceAll('"', "").trim(),
    address: match[2].trim(),
  };
}

function loginProvider(value: string): LoginProvider {
  if (value === "google" || value === "microsoft" || value === "password") return value;
  throw new Error("Unexpected login provider");
}

async function requireVerified(accountId: string): Promise<void> {
  const rows = await query<{
    email: string;
    email_verified: boolean;
    login_provider: string;
  }>(
    `select email, email_verified, login_provider
     from identity.accounts where id = $1::bigint`,
    [accountId],
  );
  const row = rows[0];
  if (!row) throw new IdentityError("UNAUTHENTICATED", "Sign in required");
  assertCanConnectMailbox({
    id: accountId,
    email: row.email,
    emailVerified: row.email_verified,
    loginProvider: loginProvider(row.login_provider),
  });
}

async function mailboxFor(accountId: string, address: string): Promise<string> {
  const host = address.split("@")[1] ?? "";
  const provider =
    host === "gmail.com" || host === "googlemail.com" ? "gmail" : "outlook";
  const rows = await query<{ id: string }>(
    `insert into lodge.mailboxes (account_id, address, provider, refresh_token, disconnected_at)
     values ($1::bigint, $2, $3, null, null)
     on conflict (account_id, address) do update
       set disconnected_at = null
     returning id::text as id`,
    [accountId, address, provider],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error("Mailbox was not stored");
  return id;
}
