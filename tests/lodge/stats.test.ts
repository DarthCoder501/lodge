import assert from "node:assert/strict";
import test from "node:test";
import {
  milestoneForMail,
  roundNote,
  sequenceMilestones,
  signalFromText,
  snapshotFromMessages,
} from "../../src/lodge/stats.ts";

function app(
  cycle: string | null,
  messages: { text: string; at: string; id: string }[],
  dismissed = false,
) {
  return { cycle, dismissed, messages };
}

test("a rejection after an OA still counts as submitted and OA", () => {
  const stats = snapshotFromMessages([
    app(null, [
      { id: "oa", at: "2026-08-01T00:00:00Z", text: "Please take this online assessment" },
      { id: "no", at: "2026-09-01T00:00:00Z", text: "We regret to inform you that you were not selected" },
    ]),
  ]);
  assert.equal(stats.overall.submitted, 1);
  assert.equal(stats.overall.oa, 1);
  assert.equal(stats.overall.offer, 0);
  assert.equal(stats.overall.final, 0);
  assert.deepEqual(stats.overall.rounds, []);
});

test("round 3 counts in round 1 and round 2", () => {
  const stats = snapshotFromMessages([
    app("Summer 2027", [
      { id: "r3", at: "2026-08-02T00:00:00Z", text: "You are invited to round 3" },
    ]),
  ]);
  assert.deepEqual(stats.overall.rounds, [
    { round: 1, count: 1 },
    { round: 2, count: 1 },
    { round: 3, count: 1 },
  ]);
});

test("the first interview is round 1 and a repeat does not add a round", () => {
  const messages = [
    { id: "a", at: "2026-08-01T00:00:00Z", text: "Interview invitation for tomorrow" },
    { id: "b", at: "2026-08-02T00:00:00Z", text: "Interview confirmation for the same conversation" },
  ];
  const stats = snapshotFromMessages([app(null, messages)]);
  assert.deepEqual(stats.overall.rounds, [{ round: 1, count: 1 }]);
  const steps = sequenceMilestones(
    messages.flatMap((message) => {
      const signal = signalFromText(message.text, message.at, message.id);
      return signal ? [signal] : [];
    }),
  );
  assert.equal(roundNote(steps), "Round 1");
});

test("an onsite after a generic interview is the next round", () => {
  const messages = [
    { id: "a", at: "2026-08-01T00:00:00Z", text: "Phone screen invitation" },
    { id: "b", at: "2026-08-03T00:00:00Z", text: "Your onsite interview is confirmed" },
  ];
  const steps = sequenceMilestones(
    messages.flatMap((message) => {
      const signal = signalFromText(message.text, message.at, message.id);
      return signal ? [signal] : [];
    }),
  );
  assert.equal(roundNote(steps), "Onsite, round 2");
  const stats = snapshotFromMessages([app("Fall 2026", messages)]);
  assert.equal(stats.overall.onsite, 1);
  assert.deepEqual(stats.overall.rounds, [
    { round: 1, count: 1 },
    { round: 2, count: 1 },
  ]);
});

test("an onsite before an official offer counts as final", () => {
  const stats = snapshotFromMessages([
    app("Summer 2027", [
      { id: "on", at: "2026-08-01T00:00:00Z", text: "Please join us for the onsite" },
      { id: "yes", at: "2026-08-10T00:00:00Z", text: "We are pleased to offer you the role" },
    ]),
  ]);
  assert.equal(stats.overall.onsite, 1);
  assert.equal(stats.overall.final, 1);
  assert.equal(stats.overall.offer, 1);
});

test("an onsite before a rejection is not final", () => {
  const stats = snapshotFromMessages([
    app(null, [
      { id: "on", at: "2026-08-01T00:00:00Z", text: "Onsite interview next week" },
      { id: "no", at: "2026-08-10T00:00:00Z", text: "We will not be moving forward" },
    ]),
  ]);
  assert.equal(stats.overall.onsite, 1);
  assert.equal(stats.overall.final, 0);
  assert.equal(stats.overall.offer, 0);
});

test("an email that says final counts before any offer", () => {
  const stats = snapshotFromMessages([
    app(null, [{ id: "f", at: "2026-08-01T00:00:00Z", text: "This is your final interview" }]),
  ]);
  assert.equal(stats.overall.final, 1);
  assert.equal(stats.overall.offer, 0);
});

test("a stored stage fills a milestone when the text does not name one", () => {
  const offer = milestoneForMail(
    "Offer received",
    "2026-08-01T00:00:00Z",
    "offer-1",
    "offer",
  );
  assert.equal(offer?.kind, "offer");
  const verbal = milestoneForMail(
    "Schedule a call to discuss your offer",
    "2026-08-01T00:00:00Z",
    "talk-1",
    "offer",
  );
  assert.equal(verbal, null);
});

test("scheduling a verbal offer is not an offer and not a round", () => {
  const stats = snapshotFromMessages([
    app(null, [
      {
        id: "talk",
        at: "2026-08-01T00:00:00Z",
        text: "Schedule a call to discuss your offer",
      },
    ]),
  ]);
  assert.equal(stats.overall.submitted, 0);
  assert.equal(stats.overall.offer, 0);
  assert.deepEqual(stats.overall.rounds, []);
});

test("a blank cycle stays overall and named cycles sort newest year first", () => {
  const stats = snapshotFromMessages([
    app(null, [{ id: "a", at: "2026-01-01T00:00:00Z", text: "Thank you for applying" }]),
    app("Summer 2026", [
      { id: "b", at: "2026-02-01T00:00:00Z", text: "Thank you for applying" },
    ]),
    app("Fall 2027", [
      { id: "c", at: "2026-03-01T00:00:00Z", text: "Thank you for applying" },
    ]),
    app("Winter/Spring 2027", [
      { id: "d", at: "2026-04-01T00:00:00Z", text: "Thank you for applying" },
    ]),
    app("Summer 2027", [
      { id: "e", at: "2026-05-01T00:00:00Z", text: "Thank you for applying" },
    ]),
  ]);
  assert.equal(stats.overall.submitted, 5);
  assert.deepEqual(
    stats.cycles.map((cycle) => cycle.cycle),
    ["Fall 2027", "Summer 2027", "Winter/Spring 2027", "Summer 2026"],
  );
  assert.equal(stats.cycles[0]?.totals.submitted, 1);
});

test("a dismissed application is absent", () => {
  const stats = snapshotFromMessages([
    app("Summer 2027", [{ id: "a", at: "2026-01-01T00:00:00Z", text: "Thank you for applying" }], true),
  ]);
  assert.equal(stats.overall.submitted, 0);
  assert.deepEqual(stats.cycles, []);
});
