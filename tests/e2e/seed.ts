import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

function loadEnv(): void {
  if (process.env.DATABASE_URL) return;
  const text = readFileSync(join(process.cwd(), ".env.local"), "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const splitAt = trimmed.indexOf("=");
    if (splitAt === -1) continue;
    const key = trimmed.slice(0, splitAt);
    let value = trimmed.slice(splitAt + 1);
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

async function withDb<T>(run: (client: pg.Client) => Promise<T>): Promise<T> {
  loadEnv();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const client = new pg.Client({
    connectionString,
    ssl: connectionString.includes("supabase.co")
      ? { rejectUnauthorized: false }
      : undefined,
  });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

export async function seedMilestone(
  email: string,
  company: string,
  milestone: {
    messageId: string;
    kind: string;
    occurredAt: string;
    label?: string | null;
    statedRound?: number | null;
  },
): Promise<void> {
  await withDb(async (client) => {
    const accounts = await client.query<{ id: string }>(
      "select id::text as id from identity.accounts where email = $1",
      [email.toLowerCase()],
    );
    const accountId = accounts.rows[0]?.id;
    if (!accountId) throw new Error(`No account for ${email}`);
    const applications = await client.query<{ id: string; mailbox_id: string }>(
      `select id::text as id, mailbox_id::text as mailbox_id
       from lodge.applications
       where account_id = $1::bigint and company = $2`,
      [accountId, company],
    );
    const application = applications.rows[0];
    if (!application) throw new Error(`No application ${company}`);
    await client.query(
      `insert into lodge.milestones (
         account_id, application_id, mailbox_id, message_id, kind,
         stated_round, label, repeat_existing, occurred_at
       ) values ($1::bigint, $2::bigint, $3::bigint, $4, $5, $6, $7, false, $8)`,
      [
        accountId,
        application.id,
        application.mailbox_id,
        milestone.messageId,
        milestone.kind,
        milestone.statedRound ?? null,
        milestone.label ?? null,
        milestone.occurredAt,
      ],
    );
  });
}

export async function seedMailbox(
  email: string,
  input: {
    address: string;
    provider: "gmail" | "outlook";
    sync?: "finished" | "running" | "failed";
    failure?: string;
    application?: {
      company: string;
      role: string;
      stage: string;
      event: string;
      needsReview?: boolean;
      excerpt?: string;
      sourceUrl: string;
      cycle?: string;
    };
  },
): Promise<void> {
  await withDb(async (client) => {
    const accounts = await client.query<{ id: string }>(
      "select id::text as id from identity.accounts where email = $1",
      [email.toLowerCase()],
    );
    const accountId = accounts.rows[0]?.id;
    if (!accountId) throw new Error(`No account for ${email}`);
    const mailbox = await client.query<{ id: string }>(
      `insert into lodge.mailboxes (account_id, address, provider, refresh_token)
       values ($1::bigint, $2, $3, 'test-token')
       on conflict (account_id, address) do update
         set provider = excluded.provider,
             refresh_token = excluded.refresh_token,
             disconnected_at = null
       returning id::text as id`,
      [accountId, input.address, input.provider],
    );
    const mailboxId = mailbox.rows[0]?.id;
    if (!mailboxId) throw new Error("Mailbox was not seeded");
    if (input.sync) {
      await client.query(
        `insert into lodge.sync_runs (mailbox_id, status, finished_at, failure)
         values ($1::bigint, $2, case when $2 = 'running' then null else now() end, $3)`,
        [mailboxId, input.sync, input.failure ?? null],
      );
    }
    const application = input.application;
    if (!application) return;
    await client.query(
      `insert into lodge.applications (
         account_id, mailbox_id, company, role, dedupe, stage, event,
         source_url, excerpt, message_id, needs_review, cycle
       ) values (
         $1::bigint, $2::bigint, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12
       )`,
      [
        accountId,
        mailboxId,
        application.company,
        application.role,
        `${application.company.toLowerCase()}|${application.role.toLowerCase()}`,
        application.stage,
        application.event,
        application.sourceUrl,
        application.excerpt ?? "",
        `seed-${mailboxId}-${application.company}`,
        application.needsReview ?? false,
        application.cycle ?? "",
      ],
    );
  });
}
