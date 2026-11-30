import { requireUser } from "../../../identity/session.ts";
import { resendVerificationLink } from "../../../identity/verify-email.ts";
import { mailboxNotice } from "../../../lodge/copy.ts";
import { ensureSync, listMailboxes } from "../../../lodge/store.ts";
import { disconnectMailboxAction } from "../actions.ts";
import { MailboxesDesk } from "./mailbox-sheet.tsx";

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function sendLink() {
  "use server";
  const user = await requireUser();
  if (!user.emailVerified) await resendVerificationLink(user.email);
}

export default async function MailboxesPage({
  searchParams,
}: {
  searchParams: Promise<{
    gone?: string | string[];
    kept?: string | string[];
    notice?: string | string[];
  }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const unread = first(params.notice) === "unread";
  const notice = unread
    ? "Mail was not allowed. Connect again and approve reading it."
    : mailboxNotice(first(params.gone), first(params.kept));
  if (user.emailVerified) await ensureSync(user.id);
  const mailboxes = user.emailVerified ? await listMailboxes(user.id) : [];

  return (
    <>
      {!user.emailVerified ? (
        <div className="mail">
          <h1>Your mailboxes</h1>
          <p className="gate" role="alert">
            Verify your email before a mailbox can connect.
          </p>
          <p className="note">
            A link is with {user.email}. It lasts 24 hours.
          </p>
          <form action={sendLink}>
            <button className="primary" type="submit">
              Send a new link
            </button>
          </form>
          <a className="back" href="/applications">
            Back to applications
          </a>
          <p className="optional held">Another inbox is optional.</p>
          <button className="connect" type="button" disabled>
            Connect Gmail
          </button>
          <button className="connect" type="button" disabled>
            Connect Outlook
          </button>
        </div>
      ) : (
        <MailboxesDesk
          mailboxes={mailboxes}
          notice={notice}
          disconnect={disconnectMailboxAction}
        />
      )}
      <style>{`
        .mail {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 16px;
        }
        .desk .mail h1 {
          margin: 0;
          color: var(--espresso);
          font-size: 22px;
          font-weight: 600;
          line-height: 29px;
        }
        .gate, .note, .optional, .address, .meta, .loading-line { margin: 0; }
        .gate { color: var(--error-ink); font-size: 16px; line-height: 21px; }
        .note { color: var(--mute); font-size: 16px; line-height: 21px; }
        .mail > .note { max-width: 65ch; }
        .optional { color: var(--mute); font-size: 14px; line-height: 18px; }
        .optional.held { color: var(--disabled); }
        .rows {
          display: flex;
          flex-direction: column;
          gap: 8px;
          width: 100%;
          margin: 0;
          padding: 0;
          list-style: none;
        }
        .row {
          display: flex;
          align-items: center;
          gap: 12px;
          box-sizing: border-box;
          width: 100%;
          padding: 14px 12px 14px 14px;
          border-radius: 4px;
          background: var(--travertine);
        }
        .inlay {
          width: 4px;
          height: 28px;
          border-radius: 1px;
          background: var(--pine);
          flex: none;
        }
        .identity { flex: 1; min-width: 0; }
        .address {
          color: var(--espresso);
          font-size: 16px;
          font-weight: 500;
          line-height: 21px;
          overflow-wrap: anywhere;
        }
        .meta { color: var(--mute); font-size: 13px; line-height: 17px; }
        .disconnect, .back {
          border: 0;
          background: transparent;
          color: var(--hearth);
          font: inherit;
          font-weight: 500;
          text-decoration: none;
          cursor: pointer;
        }
        .disconnect {
          flex: none;
          min-height: 24px;
          padding: 0;
          font-size: 14px;
          line-height: 18px;
        }
        .back { min-height: 44px; font-size: 15px; line-height: 44px; }
        .disconnect:focus-visible, .back:focus-visible,
        .primary:focus-visible, .connect:focus-visible {
          outline: 2px solid var(--hearth);
          outline-offset: 2px;
        }
        .mail form, .primary, .connect, .empty { width: 100%; }
        .mail form { margin: 0; }
        .primary, .connect {
          display: flex;
          align-items: center;
          box-sizing: border-box;
          border: 0;
          border-radius: 4px;
          font: inherit;
          font-size: 16px;
          font-weight: 500;
          line-height: 21px;
        }
        .primary {
          justify-content: center;
          height: 48px;
          background: var(--hearth);
          color: var(--on-hearth);
          font-weight: 600;
          cursor: pointer;
        }
        .connect {
          height: 48px;
          padding: 0 16px;
          justify-content: flex-start;
          background: var(--travertine);
          color: var(--espresso);
          text-decoration: none;
          cursor: pointer;
        }
        .connect.center { justify-content: center; padding: 0; }
        .connect:disabled {
          background: var(--stone);
          color: var(--disabled);
          cursor: not-allowed;
        }
        .empty {
          display: flex;
          flex-direction: column;
          gap: 12px;
          box-sizing: border-box;
          padding: 16px;
          border-radius: 4px;
          background: var(--travertine);
        }
        .empty h2 {
          margin: 0;
          color: var(--espresso);
          font-size: 22px;
          font-weight: 600;
          line-height: 29px;
        }
        .empty p {
          margin: 0;
          max-width: 65ch;
          color: var(--mute);
          font-size: 16px;
          line-height: 21px;
        }
        .loading { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; }
        .loading-line { color: var(--mute); font-size: 16px; line-height: 21px; }
        .ticks { display: inline-flex; align-items: center; gap: 4px; height: 14px; }
        .ticks span { width: 4px; background: var(--hearth); border-radius: 1px; }
        .ticks span:nth-child(odd) { height: 8px; }
        .ticks span:nth-child(2) { height: 14px; }
        .mail.with-sheet {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          align-items: start;
          gap: 24px;
          width: 100%;
          max-width: none;
        }
        .col {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 16px;
          width: 100%;
          min-width: 0;
        }
        .note.pine { color: var(--pine); }
        .inlay.hot { background: var(--hearth); }
        .sheet {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 12px;
          box-sizing: border-box;
          width: 100%;
          padding: 24px;
          background: var(--travertine);
        }
        .sheet-ask, .sheet-address, .sheet-stay { margin: 0; }
        .sheet-ask { color: var(--mute); font-size: 14px; line-height: 18px; }
        .sheet-address {
          color: var(--espresso);
          font-size: 22px;
          font-weight: 600;
          line-height: 29px;
          overflow-wrap: anywhere;
        }
        .sheet-stay { color: var(--mute); font-size: 15px; line-height: 20px; }
        .drop, .quiet-cancel {
          border: 0;
          font: inherit;
          cursor: pointer;
        }
        .drop {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          width: 100%;
          height: 48px;
          border-radius: 4px;
          background: var(--well-error);
          color: var(--error-ink);
          font-size: 16px;
          font-weight: 600;
          line-height: 21px;
        }
        .drop .ticks span { background: var(--error-ink); }
        .quiet-cancel {
          min-height: 44px;
          padding: 0;
          background: transparent;
          color: var(--mute);
          font-size: 15px;
          font-weight: 500;
          line-height: 44px;
        }
        .drop:focus-visible, .quiet-cancel:focus-visible {
          outline: 2px solid var(--hearth);
          outline-offset: 2px;
        }
        @media (min-width: 768px) {
          .mail.with-sheet {
            grid-template-columns: minmax(0, 1fr) minmax(16rem, 25rem);
            gap: 0;
          }
          .sheet { padding: 0 24px 24px; }
        }
      `}</style>
    </>
  );
}
