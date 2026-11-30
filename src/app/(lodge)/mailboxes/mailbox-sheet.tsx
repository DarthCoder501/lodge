"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { disconnectLines } from "../../../lodge/copy.ts";
import type { ListedMailbox } from "../../../lodge/store.ts";

function DropButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="drop"
      autoFocus
      aria-busy={pending ? true : undefined}
      disabled={pending}
    >
      {pending ? "Disconnecting" : "Disconnect mailbox"}
      {pending ? (
        <span className="ticks" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      ) : null}
    </button>
  );
}

export function MailboxesDesk({
  mailboxes,
  notice,
  disconnect,
}: {
  mailboxes: ListedMailbox[];
  notice: string;
  disconnect: (formData: FormData) => Promise<void>;
}) {
  const [targetId, setTargetId] = useState<string | null>(null);
  const openers = useRef<Record<string, HTMLButtonElement | null>>({});
  const target = mailboxes.find((mailbox) => mailbox.id === targetId) ?? null;
  const lines = target
    ? disconnectLines(
        target.label,
        mailboxes
          .filter((mailbox) => mailbox.id !== target.id)
          .map((mailbox) => mailbox.label),
      )
    : null;

  function closeSheet() {
    if (!targetId) return;
    openers.current[targetId]?.focus();
    setTargetId(null);
  }

  useEffect(() => {
    if (!targetId) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeSheet();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [targetId]);

  return (
    <div className={target ? "mail with-sheet" : "mail"}>
      <div className="col">
        <h1>Your mailboxes</h1>
        {notice ? (
          <p className="note pine" role="status">
            {notice}
          </p>
        ) : null}
        {mailboxes.length === 0 ? (
          <div className="empty">
            <h2>No mailbox yet</h2>
            <p>
              Connect one when you want. Disconnecting never deletes
              applications.
            </p>
          </div>
        ) : (
          <ul className="rows">
            {mailboxes.map((mailbox) => (
              <li key={mailbox.id} className="row">
                <span
                  className={mailbox.syncing ? "inlay hot" : "inlay"}
                  aria-hidden="true"
                />
                <div className="identity">
                  <p className="address">{mailbox.address}</p>
                  <p className="meta">
                    {mailbox.label} ·{" "}
                    {mailbox.syncing ? "Syncing" : "Connected"}
                  </p>
                </div>
                {mailbox.syncing ? (
                  <span className="ticks" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                ) : (
                  <button
                    type="button"
                    className="disconnect"
                    aria-label={`Disconnect ${mailbox.address}`}
                    ref={(node) => {
                      openers.current[mailbox.id] = node;
                    }}
                    onClick={() => setTargetId(mailbox.id)}
                  >
                    Disconnect
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {mailboxes.length > 0 && !target ? (
          <p className="optional">Another inbox is optional.</p>
        ) : null}
        {target
          ? null
          : (["Gmail", "Outlook"] as const).map((provider) => (
              <a
                key={provider}
                className={
                  mailboxes.length === 0 ? "connect center" : "connect"
                }
                href={
                  provider === "Gmail"
                    ? "/sign-in/google?intent=connect"
                    : "/sign-in/microsoft?intent=connect"
                }
              >
                Connect {provider}
              </a>
            ))}
      </div>
      {target && lines ? (
        <aside className="sheet" aria-labelledby="disconnect-ask">
          <p id="disconnect-ask" className="sheet-ask">
            Disconnect this mailbox?
          </p>
          <p className="sheet-address">{target.address}</p>
          <p className="sheet-stay">{lines.sheet}</p>
          <form action={disconnect}>
            <input type="hidden" name="id" value={target.id} />
            <DropButton />
          </form>
          <button type="button" className="quiet-cancel" onClick={closeSheet}>
            Cancel
          </button>
        </aside>
      ) : null}
    </div>
  );
}
