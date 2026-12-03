import type { Ref } from "react";
import type { DeskApplication } from "../../../lodge/store.ts";

export function ApplicationRow({
  application,
  pinned,
  onPin,
  onDelete,
  onReview,
  reviewRef,
}: {
  application: DeskApplication;
  pinned: boolean;
  onPin: () => void;
  onDelete: () => void;
  onReview?: () => void;
  reviewRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <li className={application.fresh && !pinned ? "row fresh" : "row"}>
      <span className="inlay" aria-hidden="true" />
      <button
        type="button"
        className={pinned ? "pin on" : "pin"}
        aria-pressed={pinned}
        aria-label={`${pinned ? "Unpin" : "Pin"} ${application.company}`}
        onClick={onPin}
      >
        <span className="pin-mark" aria-hidden="true" />
      </button>
      <div className="identity">
        <p className="company">{application.company}</p>
        <p className="role">{application.role}</p>
        {application.cycle ? <p className="meta">{application.cycle}</p> : null}
        {application.note ? <p className="round-note">{application.note}</p> : null}
        {application.needsReview ? (
          <p className="unchanged">Stage unchanged</p>
        ) : null}
      </div>
      <div className="stage">
        <p className="stage-word">{application.stageLabel}</p>
        <p className="when">{application.time}</p>
      </div>
      {onReview ? (
        <button
          ref={reviewRef}
          type="button"
          className="review-link"
          aria-label={`Review ${application.company}`}
          onClick={onReview}
        >
          Review
        </button>
      ) : null}
      {application.sourceUrl ? (
        <a
          className="source"
          href={application.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Source for ${application.company}`}
        >
          Source
        </a>
      ) : null}
      <button
        type="button"
        className="delete"
        aria-label={`Delete ${application.company}`}
        onClick={onDelete}
      >
        Delete
      </button>
    </li>
  );
}
