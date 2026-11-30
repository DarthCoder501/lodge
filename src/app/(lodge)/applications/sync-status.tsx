import { retrySyncAction } from "../actions.ts";
import type { DeskStatus } from "../../../lodge/store.ts";

const emptyCopy = {
  empty: {
    title: "A quiet start",
    body: "Connect Gmail or Outlook to find applications.",
    action: "Go to mailboxes",
    kicker: "No mailbox connected",
  },
  recognized: {
    title: "Nothing recognized yet",
    body: "This mailbox is connected. No applications yet.",
    action: "View connected mailbox",
    kicker: null,
  },
} as const;

export function SyncStatus({
  status,
  gmailApiUrl,
}: {
  status: DeskStatus;
  gmailApiUrl?: string | null;
}) {
  if (status === "empty" || status === "recognized") {
    const copy = emptyCopy[status];
    return (
      <div className="quiet">
        {copy.kicker ? <p className="kicker">{copy.kicker}</p> : null}
        <div className="empty">
          <h2>{copy.title}</h2>
          <p>{copy.body}</p>
        </div>
        <a className="primary" href="/mailboxes">
          {copy.action}
        </a>
      </div>
    );
  }

  if (status === "running") {
    return (
      <p className="sync-note" role="status">
        Syncing mailboxes. You can keep working.
      </p>
    );
  }

  if (status === "finished") {
    return (
      <p className="sync-note" role="status">
        Your list is up to date.
      </p>
    );
  }

  if (status === "failed") {
    return (
      <>
        <p className="sync-note bad" role="alert">
          {gmailApiUrl
            ? "Sync couldn’t finish. The Gmail API is off for this Google Cloud project. Turn it on, wait a minute, then retry. Saved applications are unchanged."
            : "Sync couldn’t finish. Saved applications are unchanged."}
        </p>
        {gmailApiUrl ? (
          <a className="source" href={gmailApiUrl}>
            Turn on the Gmail API
          </a>
        ) : null}
        <form action={retrySyncAction}>
          <button type="submit" className="primary">
            Retry sync
          </button>
        </form>
      </>
    );
  }

  return null;
}
