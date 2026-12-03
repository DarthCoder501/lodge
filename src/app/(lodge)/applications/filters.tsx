"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Desk, DeskApplication } from "../../../lodge/store.ts";
import { reviewStages, stageIndex } from "../../../lodge/stages.ts";
import {
  confirmStageAction,
  deleteApplicationAction,
  keepStageAction,
  setPinAction,
} from "../actions.ts";
import { ApplicationRow } from "./application-row.tsx";
import { ReviewSheet } from "./review-wheel.tsx";
import { SyncStatus } from "./sync-status.tsx";
import { WhatsNew } from "./whats-new.tsx";

function AlertPing({ pings }: { pings: { id: string; title: string }[] }) {
  useEffect(() => {
    if (pings.length === 0) return;
    if (
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    ) {
      return;
    }
    for (const ping of pings) {
      const key = `lodge-ping:${ping.id}`;
      if (sessionStorage.getItem(key)) continue;
      sessionStorage.setItem(key, "1");
      new Notification(ping.title);
    }
  }, [pings]);
  return null;
}

function SyncRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), 3000);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}

function cycleRank(label: string): number {
  const match = label.match(/^(Fall|Winter\/Spring|Summer) (\d{4})$/);
  if (!match) return 99999;
  const season = match[1] === "Fall" ? 0 : match[1] === "Winter/Spring" ? 1 : 2;
  return Number(match[2]) * 10 + season;
}

function cycleButtons(items: DeskApplication[]) {
  const cycles = [
    ...new Set(items.flatMap((item) => (item.cycle ? [item.cycle] : []))),
  ].sort((a, b) => cycleRank(a) - cycleRank(b));
  return [
    { id: "all", label: "All cycles" },
    ...cycles.map((cycle) => ({ id: `cycle:${cycle}`, label: cycle })),
    { id: "since", label: "Since last visit" },
    { id: "pinned", label: "Pinned" },
  ];
}

function listed(status: Desk["status"], count: number) {
  if (count === 0) return false;
  return (
    status === "ready" ||
    status === "running" ||
    status === "finished" ||
    status === "failed"
  );
}

export function ApplicationsDesk({ desk }: { desk: Desk }) {
  const [items, setItems] = useState(desk.items);
  const [stageFilter, setStageFilter] = useState("all");
  const [cycleFilter, setCycleFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [saving, setSaving] = useState<"confirm" | "stay" | null>(null);
  const [stayNotice, setStayNotice] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const openButton = useRef<HTMLButtonElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const prompt = items.find((item) => item.needsReview) ?? null;
  const showList = listed(desk.status, items.length);
  const changes = items.filter((item) => item.fresh);

  useEffect(() => {
    setItems(desk.items);
  }, [desk.items]);

  const reviewWasOpen = useRef(false);
  useEffect(() => {
    if (reviewWasOpen.current && !reviewOpen) reviewButton.current?.focus();
    reviewWasOpen.current = reviewOpen;
  }, [reviewOpen]);

  function closeSheet() {
    setOpen(false);
    openButton.current?.focus();
  }

  function closeReview() {
    if (saving) return;
    setReviewOpen(false);
  }

  async function writeReview(kind: "confirm" | "stay") {
    if (!prompt || saving) return;
    setSaving(kind);
    const stage = reviewStages[index];
    if (kind === "confirm" && stage) {
      await confirmStageAction(prompt.id, stage.id);
      setItems((current) =>
        current.map((item) =>
          item.id === prompt.id
            ? {
                ...item,
                stage: stage.id,
                stageLabel: stage.label,
                event: "Stage confirmed by you",
                time: "Just now",
                needsReview: false,
              }
            : item,
        ),
      );
    } else {
      await keepStageAction(prompt.id);
      setItems((current) =>
        current.map((item) =>
          item.id === prompt.id ? { ...item, needsReview: false } : item,
        ),
      );
      setStayNotice(
        `Not a move. ${prompt.company} stays ${prompt.stageLabel}.`,
      );
    }
    setSaving(null);
    setReviewOpen(false);
  }

  useEffect(() => {
    if (!open && !reviewOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (reviewOpen) closeReview();
      else closeSheet();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, reviewOpen, saving]);

  async function togglePin(id: string) {
    const item = items.find((entry) => entry.id === id);
    if (!item) return;
    const pinned = !item.pinned;
    setItems((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, pinned } : entry)),
    );
    await setPinAction(id, pinned);
  }

  function visible(rows: DeskApplication[]): DeskApplication[] {
    let next = rows;
    if (stageFilter !== "all") {
      next = next.filter((item) => item.stage === stageFilter);
    }
    if (cycleFilter === "since") return next.filter((item) => item.fresh);
    if (cycleFilter === "pinned") return next.filter((item) => item.pinned);
    if (cycleFilter.startsWith("cycle:")) {
      const cycle = cycleFilter.slice("cycle:".length);
      return next.filter((item) => item.cycle === cycle);
    }
    return next;
  }

  async function remove(id: string) {
    setItems((current) => current.filter((entry) => entry.id !== id));
    await deleteApplicationAction(id);
  }

  const sheetOpen = open || reviewOpen;
  const nothingPinned =
    showList &&
    items.length > 0 &&
    items.every((item) => !item.pinned) &&
    !sheetOpen &&
    !stayNotice;

  return (
    <div className={sheetOpen ? "home with-sheet" : "home"}>
      <AlertPing pings={desk.pings} />
      {desk.status === "running" ? <SyncRefresh /> : null}
      <div className="list">
        <header className="home-head">
          <h1>Your applications</h1>
          {showList ? (
            <div className="head-side">
              <p className="synced">{desk.synced}</p>
              {!reviewOpen ? (
                <button
                  ref={openButton}
                  type="button"
                  className="whats-new"
                  aria-expanded={open}
                  onClick={() => {
                    setReviewOpen(false);
                    setOpen(true);
                  }}
                >
                  What’s new
                </button>
              ) : null}
            </div>
          ) : null}
        </header>
        {nothingPinned ? <p className="notice">Nothing is pinned.</p> : null}
        {desk.notice && !stayNotice ? (
          <p className="notice pine" role="status">
            {desk.notice}
          </p>
        ) : null}
        {stayNotice ? (
          <p className="notice pine" role="status">
            {stayNotice}
          </p>
        ) : null}
        <SyncStatus status={desk.status} gmailApiUrl={desk.gmailApiUrl} />
        {showList ? (
          <>
            <nav className="filters" aria-label="Stage">
              <button
                type="button"
                aria-current={stageFilter === "all" ? "true" : undefined}
                onClick={() => setStageFilter("all")}
              >
                All stages
                {stageFilter === "all" ? (
                  <span className="tick" aria-hidden="true" />
                ) : null}
              </button>
              {reviewStages.map((stage) => (
                <button
                  key={stage.id}
                  type="button"
                  aria-current={stageFilter === stage.id ? "true" : undefined}
                  onClick={() => setStageFilter(stage.id)}
                >
                  {stage.label}
                  {stageFilter === stage.id ? (
                    <span className="tick" aria-hidden="true" />
                  ) : null}
                </button>
              ))}
            </nav>
            <nav className="filters" aria-label="Cycle">
              {cycleButtons(items).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-current={cycleFilter === item.id ? "true" : undefined}
                  onClick={() => setCycleFilter(item.id)}
                >
                  {item.label}
                  {cycleFilter === item.id ? (
                    <span className="tick" aria-hidden="true" />
                  ) : null}
                </button>
              ))}
            </nav>
            {cycleFilter.startsWith("cycle:") && visible(items).length === 0 ? (
              <p className="notice">Nothing in this cycle.</p>
            ) : null}
            {stageFilter !== "all" && visible(items).length === 0 ? (
              <p className="notice">Nothing in this stage.</p>
            ) : null}
            <ul className="rows">
              {visible(items).map((application) => (
                <ApplicationRow
                  key={application.id}
                  application={application}
                  pinned={application.pinned}
                  onPin={() => void togglePin(application.id)}
                  onDelete={() => void remove(application.id)}
                  onReview={
                    !reviewOpen && application.needsReview
                      ? () => {
                          setOpen(false);
                          setIndex(stageIndex(application.stage));
                          setReviewOpen(true);
                        }
                      : undefined
                  }
                  reviewRef={application.needsReview ? reviewButton : undefined}
                />
              ))}
            </ul>
          </>
        ) : null}
      </div>
      {open ? (
        <WhatsNew changes={changes} since={desk.since} onClose={closeSheet} />
      ) : null}
      {reviewOpen && prompt ? (
        <ReviewSheet
          company={prompt.company}
          excerpt={prompt.excerpt}
          keptLabel={prompt.stageLabel}
          index={index}
          saving={saving}
          onMove={(step) =>
            setIndex((current) => {
              const count = reviewStages.length;
              return (current + step + count) % count;
            })
          }
          onConfirm={() => void writeReview("confirm")}
          onStay={() => void writeReview("stay")}
        />
      ) : null}
      <style>{`
        .home { display: flex; flex-direction: column; gap: 16px; }
        .home.with-sheet {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          align-items: start;
        }
        .list { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
        .home-head {
          display: flex;
          flex-wrap: wrap;
          align-items: baseline;
          justify-content: space-between;
          gap: 8px 24px;
        }
        .head-side {
          display: flex;
          flex-wrap: wrap;
          align-items: baseline;
          gap: 8px 16px;
        }
        .desk .home h1 {
          margin: 0;
          color: var(--espresso);
          font-size: 32px;
          font-weight: 600;
          line-height: 42px;
        }
        .synced, .since, .who, .notice { margin: 0; }
        .synced, .since { color: var(--mute); font-size: 13px; line-height: 17px; }
        .notice { color: var(--espresso); font-size: 16px; line-height: 20px; }
        .notice.pine { color: var(--pine); font-size: 15px; line-height: 20px; }
        .whats-new, .close, .pin {
          border: 0;
          background: transparent;
          color: var(--hearth);
          font: inherit;
          font-weight: 500;
          cursor: pointer;
        }
        .whats-new, .close { font-size: 14px; line-height: 18px; }
        .whats-new { min-height: 24px; padding: 0; }
        .close { min-width: 44px; min-height: 44px; padding: 0 4px; }
        .whats-new:focus-visible, .close:focus-visible, .pin:focus-visible,
        .filters button:focus-visible {
          outline: 2px solid var(--hearth);
          outline-offset: 2px;
        }
        .home .filters {
          display: flex;
          flex-direction: row;
          flex-wrap: wrap;
          gap: 8px 16px;
        }
        .filters button {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 6px;
          min-width: 24px;
          min-height: 35px;
          padding: 8px 0 0;
          border: 0;
          background: transparent;
          color: var(--mute);
          font: inherit;
          font-size: 14px;
          line-height: 18px;
          cursor: pointer;
        }
        .filters button[aria-current="true"] {
          color: var(--espresso);
          font-weight: 600;
        }
        .tick { width: 24px; height: 3px; border-radius: 1px; background: var(--hearth); }
        .rows, .changes {
          display: flex;
          flex-direction: column;
          gap: 16px;
          margin: 0;
          padding: 0;
          list-style: none;
        }
        .changes { gap: 12px; }
        .row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 12px;
          padding: 12px 10px 12px 12px;
          border-radius: 4px;
          background: var(--well);
        }
        .row.fresh { background: var(--travertine); }
        .inlay {
          width: 4px;
          height: 28px;
          border-radius: 1px;
          background: var(--parchment);
          flex: none;
        }
        .row.fresh .inlay { background: var(--hearth); }
        .pin {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 24px;
          height: 24px;
          padding: 0;
          flex: none;
        }
        .pin-mark {
          width: 10px;
          height: 10px;
          border-radius: 1px;
          background: var(--stone);
        }
        .row.fresh .pin-mark { background: var(--well); }
        .pin.on .pin-mark { background: var(--hearth); }
        .identity {
          flex: 1 1 16rem;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .company, .role, .meta, .round-note, .unchanged, .stage-word, .when, .who { margin: 0; }
        .round-note { color: var(--espresso); font-size: 14px; line-height: 18px; }
        .company { color: var(--espresso); font-size: 16px; font-weight: 600; line-height: 21px; }
        .role, .who { color: var(--espresso); font-size: 16px; line-height: 21px; font-weight: 400; }
        .who { font-size: 14px; line-height: 18px; }
        .row.fresh .role { font-weight: 600; }
        .meta, .when { color: var(--mute); font-size: 13px; line-height: 17px; }
        .unchanged { color: var(--hearth); font-size: 13px; line-height: 17px; font-weight: 500; }
        .stage {
          display: flex;
          flex: none;
          flex-direction: column;
          gap: 2px;
          width: 11rem;
        }
        .stage-word {
          color: var(--espresso);
          font-size: 16px;
          font-weight: 500;
          line-height: 21px;
          font-variant-numeric: normal;
        }
        .when { font-variant-numeric: tabular-nums; }
        .source, .review-link {
          display: inline-flex;
          align-items: center;
          min-height: 24px;
          padding: 0;
          border: 0;
          background: transparent;
          color: var(--hearth);
          font: inherit;
          font-size: 14px;
          font-weight: 500;
          line-height: 18px;
          text-decoration: none;
          cursor: pointer;
        }
        .delete {
          display: inline-flex;
          align-items: center;
          min-height: 24px;
          padding: 0;
          border: 0;
          background: transparent;
          color: var(--mute);
          font: inherit;
          font-size: 14px;
          font-weight: 500;
          line-height: 18px;
          cursor: pointer;
        }
        .source:focus-visible, .review-link:focus-visible, .delete:focus-visible {
          outline: 2px solid var(--hearth);
          outline-offset: 2px;
        }
        .quiet { display: flex; flex-direction: column; gap: 16px; max-width: 440px; }
        .kicker { margin: 0; color: var(--mute); font-size: 14px; line-height: 18px; }
        .empty {
          display: flex;
          flex-direction: column;
          gap: 12px;
          padding: 24px 20px;
          border-radius: 4px;
          background: var(--travertine);
        }
        .empty h2 {
          margin: 0;
          color: var(--espresso);
          font-size: 28px;
          font-weight: 600;
          line-height: 36px;
        }
        .empty p { margin: 0; color: var(--mute); font-size: 16px; line-height: 21px; }
        .loading { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; }
        .loading-line { margin: 0; color: var(--mute); font-size: 16px; line-height: 21px; }
        .sync-note { margin: 0; color: var(--espresso); font-size: 15px; line-height: 20px; }
        .sync-note.bad { color: var(--error-ink); }
        .primary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          box-sizing: border-box;
          width: fit-content;
          min-width: 168px;
          height: 48px;
          padding: 0 24px;
          border: 0;
          border-radius: 4px;
          background: var(--hearth);
          color: var(--on-hearth);
          font: inherit;
          font-size: 16px;
          font-weight: 600;
          line-height: 21px;
          text-decoration: none;
          cursor: pointer;
        }
        .quiet .primary { width: 100%; }
        .primary:focus-visible { outline: 2px solid var(--hearth); outline-offset: 2px; }
        .ticks { display: inline-flex; align-items: center; gap: 4px; height: 14px; }
        .ticks span { width: 4px; background: var(--hearth); border-radius: 1px; }
        .ticks span:nth-child(odd) { height: 8px; }
        .ticks span:nth-child(2) { height: 14px; }
        .sheet {
          display: flex;
          flex-direction: column;
          gap: 12px;
          box-sizing: border-box;
          padding: 24px;
          background: var(--stone);
        }
        .sheet-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
        }
        .sheet h2 {
          margin: 0;
          color: var(--espresso);
          font-size: 22px;
          font-weight: 600;
          line-height: 29px;
        }
        .change {
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding: 12px;
          border-radius: 4px;
          background: var(--travertine);
        }
        @media (min-width: 768px) {
          .home.with-sheet { grid-template-columns: minmax(0, 1fr) minmax(16rem, 25rem); }
        }
        @media (prefers-reduced-motion: reduce) {
          .ticks span { height: 8px; }
        }
      `}</style>
    </div>
  );
}
