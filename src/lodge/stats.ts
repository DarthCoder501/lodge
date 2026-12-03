export type MilestoneKind =
  | "submitted"
  | "oa"
  | "interview"
  | "onsite"
  | "superday"
  | "final"
  | "offer"
  | "rejected";

export type NoteLabel = "interview" | "onsite" | "superday" | "final";

export type MilestoneSignal = {
  kind: MilestoneKind;
  statedRound: number | null;
  label: NoteLabel | null;
  repeatExisting: boolean;
  occurredAt: string;
  messageId: string;
};

export type SequencedMilestone = MilestoneSignal & { round: number | null };

export type StatsTotals = {
  submitted: number;
  oa: number;
  rounds: { round: number; count: number }[];
  onsite: number;
  superday: number;
  final: number;
  offer: number;
};

export type StatsSnapshot = {
  overall: StatsTotals;
  cycles: { cycle: string; totals: StatsTotals }[];
};

const verbalOffer =
  /schedule (?:a |an )?(?:call|time).{0,80}offer|discuss your offer|verbal offer/i;
const officialOffer =
  /job offer|offer letter|offer of employment|congratulations on your offer|pleased to (?:offer|extend)/i;
const rejection =
  /not moving forward|we regret|regret to inform|not selected|unsuccessful|other candidates|not be proceeding|will not be proceeding|decided not to proceed|position has been filled/i;
const assessment = /online assessment|coding challenge|hackerrank|codility/i;
const submitted =
  /application (has been )?received|thank you for applying|we received your application|thanks for applying/i;

export function milestoneForMail(
  text: string,
  occurredAt: string,
  messageId: string,
  stage: string,
): MilestoneSignal | null {
  if (verbalOffer.test(text) && !officialOffer.test(text)) return null;
  return (
    signalFromText(text, occurredAt, messageId) ??
    stageMilestone(stage, occurredAt, messageId)
  );
}

function stageMilestone(
  stage: string,
  occurredAt: string,
  messageId: string,
): MilestoneSignal | null {
  const mapped = milestoneForConfirmedStage(stage);
  if (!mapped) return null;
  return { ...mapped, occurredAt, messageId };
}

export function signalFromText(
  text: string,
  occurredAt: string,
  messageId: string,
): MilestoneSignal | null {
  if (verbalOffer.test(text) && !officialOffer.test(text)) return null;
  const stated = text.match(/\bround\s+(\d+)\b/i);
  const statedRound = stated?.[1] ? Number(stated[1]) : null;
  const base = { statedRound, occurredAt, messageId, repeatExisting: false };
  if (rejection.test(text)) {
    return { ...base, kind: "rejected", label: null };
  }
  if (officialOffer.test(text)) {
    return { ...base, kind: "offer", label: null };
  }
  if (assessment.test(text)) {
    return { ...base, kind: "oa", label: null };
  }
  const onsite = /\bonsite\b/i.test(text);
  const superday = /\bsuper\s*day\b/i.test(text);
  const final = /\bfinal(?:\s+round|\s+interview)?\b/i.test(text);
  const interview =
    /\binterview\b|\bphone screen\b|\bround\s+\d+\b/i.test(text);
  const completed = /completed your interview|interview complete/i.test(text);
  if (onsite || superday || final || interview || completed) {
    const label: NoteLabel = onsite
      ? "onsite"
      : superday
        ? "superday"
        : final
          ? "final"
          : "interview";
    const kind: MilestoneKind = final
      ? "final"
      : onsite
        ? "onsite"
        : superday
          ? "superday"
          : "interview";
    return {
      ...base,
      kind,
      label,
      repeatExisting: completed && !onsite && !superday && !final && statedRound === null,
    };
  }
  if (submitted.test(text)) {
    return { ...base, kind: "submitted", label: null };
  }
  return null;
}

function isSameInterview(
  previous: { kind: MilestoneKind; round: number },
  next: MilestoneSignal,
): boolean {
  if (next.statedRound !== null && next.statedRound > previous.round) return false;
  return next.kind === previous.kind;
}

export function sequenceMilestones(
  signals: MilestoneSignal[],
): SequencedMilestone[] {
  const ordered = [...signals].sort((a, b) =>
    a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0,
  );
  const steps: SequencedMilestone[] = [];
  let last: { kind: MilestoneKind; round: number; label: NoteLabel } | null =
    null;
  for (const signal of ordered) {
    if (
      signal.kind === "submitted" ||
      signal.kind === "oa" ||
      signal.kind === "offer" ||
      signal.kind === "rejected"
    ) {
      steps.push({ ...signal, round: null });
      continue;
    }
    if (signal.repeatExisting && last) {
      steps.push({
        ...signal,
        kind: last.kind,
        label: last.label,
        round: last.round,
      });
      continue;
    }
    if (last && isSameInterview(last, signal)) {
      steps.push({ ...signal, kind: last.kind, label: last.label, round: last.round });
      continue;
    }
    const round: number = signal.statedRound ?? (last ? last.round + 1 : 1);
    const label = signal.label ?? "interview";
    last = { kind: signal.kind, round, label };
    steps.push({ ...signal, label, round });
  }
  return steps;
}

export function roundNote(steps: SequencedMilestone[]): string | null {
  const interviews = steps.filter((step) => step.round !== null);
  const last = interviews[interviews.length - 1];
  if (!last || last.round === null) return null;
  const name =
    last.label === "onsite"
      ? "Onsite"
      : last.label === "superday"
        ? "Superday"
        : last.label === "final"
          ? "Final"
          : "Round";
  if (name === "Round") return `Round ${last.round}`;
  return `${name}, round ${last.round}`;
}

function emptyTotals(): StatsTotals {
  return {
    submitted: 0,
    oa: 0,
    rounds: [],
    onsite: 0,
    superday: 0,
    final: 0,
    offer: 0,
  };
}

function totalsFor(groups: SequencedMilestone[][]): StatsTotals {
  const totals = emptyTotals();
  const roundCounts = new Map<number, number>();
  let maxRound = 0;
  for (const steps of groups) {
    if (steps.length === 0) continue;
    totals.submitted += 1;
    if (steps.some((step) => step.kind === "oa")) totals.oa += 1;
    if (steps.some((step) => step.kind === "onsite" || step.label === "onsite")) {
      totals.onsite += 1;
    }
    if (
      steps.some((step) => step.kind === "superday" || step.label === "superday")
    ) {
      totals.superday += 1;
    }
    const offer = steps.find((step) => step.kind === "offer");
    const interviews = steps.filter((step) => step.round !== null);
    const beforeOffer = offer
      ? interviews.filter((step) => step.occurredAt <= offer.occurredAt)
      : [];
    if (steps.some((step) => step.kind === "final") || (offer && beforeOffer.length > 0)) {
      totals.final += 1;
    }
    if (offer) totals.offer += 1;
    const reached = interviews.reduce((max, step) => Math.max(max, step.round ?? 0), 0);
    if (reached > maxRound) maxRound = reached;
    for (let round = 1; round <= reached; round += 1) {
      roundCounts.set(round, (roundCounts.get(round) ?? 0) + 1);
    }
  }
  for (let round = 1; round <= maxRound; round += 1) {
    totals.rounds.push({ round, count: roundCounts.get(round) ?? 0 });
  }
  return totals;
}

function cycleOrder(label: string): [number, number] {
  const match = label.match(/^(Fall|Summer|Winter\/Spring) (\d{4})$/);
  if (!match?.[1] || !match[2]) return [0, 99];
  const season = match[1] === "Fall" ? 0 : match[1] === "Summer" ? 1 : 2;
  return [-Number(match[2]), season];
}

export function snapshotFromSignals(
  applications: {
    cycle: string | null;
    dismissed?: boolean;
    signals: MilestoneSignal[];
  }[],
): StatsSnapshot {
  const kept = applications.filter((application) => !application.dismissed);
  const sequenced = kept.map((application) => ({
    cycle: application.cycle,
    steps: sequenceMilestones(application.signals),
  }));
  const cycles = new Map<string, SequencedMilestone[][]>();
  for (const application of sequenced) {
    if (!application.cycle) continue;
    const group = cycles.get(application.cycle) ?? [];
    group.push(application.steps);
    cycles.set(application.cycle, group);
  }
  return {
    overall: totalsFor(sequenced.map((application) => application.steps)),
    cycles: [...cycles.entries()]
      .sort((a, b) => {
        const left = cycleOrder(a[0]);
        const right = cycleOrder(b[0]);
        return left[0] - right[0] || left[1] - right[1];
      })
      .map(([cycle, groups]) => ({ cycle, totals: totalsFor(groups) })),
  };
}

export function snapshotFromMessages(
  applications: {
    cycle: string | null;
    dismissed?: boolean;
    messages: { text: string; at: string; id: string }[];
  }[],
): StatsSnapshot {
  return snapshotFromSignals(
    applications.map((application) => ({
      cycle: application.cycle,
      dismissed: application.dismissed,
      signals: application.messages.flatMap((message) => {
        const signal = signalFromText(message.text, message.at, message.id);
        return signal ? [signal] : [];
      }),
    })),
  );
}

export function milestoneForConfirmedStage(
  stage: string,
): Pick<MilestoneSignal, "kind" | "label" | "repeatExisting" | "statedRound"> | null {
  if (stage === "applied") {
    return { kind: "submitted", label: null, repeatExisting: false, statedRound: null };
  }
  if (stage === "oa-not-done") {
    return { kind: "oa", label: null, repeatExisting: false, statedRound: null };
  }
  if (stage === "interview-not-done" || stage === "in-progress") {
    return {
      kind: "interview",
      label: "interview",
      repeatExisting: false,
      statedRound: null,
    };
  }
  if (stage === "offer") {
    return { kind: "offer", label: null, repeatExisting: false, statedRound: null };
  }
  if (stage === "rejected") {
    return { kind: "rejected", label: null, repeatExisting: false, statedRound: null };
  }
  return null;
}
