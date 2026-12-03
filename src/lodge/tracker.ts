import type { ApplicationStage } from "./stages.ts";

export type TrackerInput = {
  company: string;
  role: string;
  status: string;
  appliedOn: string;
  subject: string;
  notes: string;
};

export type StoredTrackerRow = {
  id: string;
  company: string;
  role: string;
  excerpt: string;
};

export type TrackerPlan = {
  insert: { row: TrackerInput; stage: ApplicationStage; at: string }[];
  retag: { id: string; cycle: string }[];
};

const stems: Record<string, string> = {
  elcompanies: "estee lauder",
  getgarner: "garner health",
  bah: "booz allen hamilton",
  noa: "nintendo",
  renre: "renaissancere",
  people: "bny",
  oraclecloud: "verisk",
  fmr: "fidelity",
  altmansolon: "altman solon",
  wavelifesci: "wave life sciences",
  westmonroe: "west monroe",
  wexinc: "wex",
  fticonsulting: "fti consulting",
  elevancehealth: "elevance health",
  hometapjobs: "hometap",
  bcg: "boston consulting group",
};

function norm(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function compact(value: string): string {
  return norm(value).replace(/ /g, "");
}

function expand(company: string): string {
  const compactName = compact(company);
  if (stems[compactName]) return stems[compactName];
  const normalized = norm(company);
  for (const name of new Set(Object.values(stems))) {
    if (normalized.includes(name)) return name;
  }
  return normalized;
}

function words(value: string): string[] {
  const stop = new Set([
    "the",
    "inc",
    "usa",
    "group",
    "company",
    "companies",
    "and",
    "for",
    "llc",
    "intern",
    "internship",
    "summer",
    "fall",
    "spring",
  ]);
  return norm(value)
    .split(" ")
    .filter((word) => word.length > 2 && !stop.has(word));
}

function sameWord(left: string, right: string): boolean {
  if (left === right) return true;
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  return shorter.length >= 5 && longer.startsWith(shorter);
}

export function companiesMatch(
  trackerCompany: string,
  storedCompany: string,
  excerpt = "",
): boolean {
  const left = expand(trackerCompany);
  const right = expand(storedCompany);
  if (left === right) return true;
  const leftTokens = words(left);
  const rightTokens = words(right);
  const fewer = leftTokens.length <= rightTokens.length ? leftTokens : rightTokens;
  const more = leftTokens.length <= rightTokens.length ? rightTokens : leftTokens;
  if (
    fewer.length === 1 &&
    (fewer[0]?.length ?? 0) >= 3 &&
    more.includes(fewer[0] ?? "")
  ) {
    return true;
  }
  const tokens = leftTokens.filter((word) => word.length >= 4);
  const blob = `${right} ${norm(excerpt)}`;
  const hits = tokens.filter((token) => blob.includes(token));
  if (tokens.length <= 1) {
    const token = tokens[0];
    return token !== undefined && (right === token || right.startsWith(`${token} `));
  }
  return hits.length >= 2;
}

function genericRole(role: string): boolean {
  const tokens = words(role);
  return tokens.length <= 1 && /intern/i.test(role);
}

function rolesMatch(trackerRole: string, storedRole: string): boolean {
  if (genericRole(storedRole) || genericRole(trackerRole)) return true;
  const weak = new Set(["job", "role", "program", "early", "career", "careers"]);
  const strong = (role: string) =>
    words(role).filter((word) => word.length >= 5 && !weak.has(word));
  const stored = strong(storedRole);
  return strong(trackerRole).some((word) =>
    stored.some((other) => sameWord(word, other)),
  );
}

function blobOf(row: TrackerInput): string {
  return `${row.role} ${row.subject} ${row.notes}`;
}

export function skipReason(row: TrackerInput): string | null {
  const status = row.status.trim();
  const blob = blobOf(row);
  if (status === "Draft / Incomplete") return "draft, not submitted";
  if (status === "Site Visit") return "site visit, not an application";
  if (status === "Withdrawn") return "withdrawn";
  if (status === "Action Required") return "still needs a step before it counts";
  if (/tutor/i.test(blob) || /st\.?\s*john/i.test(row.company)) {
    return "not a summer application";
  }
  if (/post-internship|full-time next/i.test(blob)) return "not a summer application";
  return null;
}

export function trackerStage(status: string): ApplicationStage | null {
  if (status === "Applied") return "applied";
  if (status === "Rejected") return "rejected";
  if (status === "Assessment") return "oa-not-done";
  if (status === "Interview") return "interview-not-done";
  if (status === "Offer" || status === "Offer Accepted") return "offer";
  return null;
}

export function trackerCycle(row: TrackerInput): string | null {
  if (skipReason(row)) return null;
  const blob = blobOf(row);
  if (/spring\s+2027/i.test(blob) && !/summer\s+2027/i.test(blob)) {
    return "Winter/Spring 2027";
  }
  if (/fall\s+2026|2027\s+fall|fall data intern/i.test(blob)) return "Fall 2026";
  return "Summer 2027";
}

export function trackerWhen(appliedOn: string): string {
  const match = appliedOn.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match?.[1] || !match[2] || !match[3]) return "2026-08-04T16:00:00.000Z";
  const month = match[1].padStart(2, "0");
  const day = match[2].padStart(2, "0");
  return `${match[3]}-${month}-${day}T16:00:00.000Z`;
}

export function planTracker(
  rows: TrackerInput[],
  stored: StoredTrackerRow[],
): TrackerPlan {
  const used = new Set<string>();
  const insert: TrackerPlan["insert"] = [];
  const retag: TrackerPlan["retag"] = [];
  const ordered = [...rows].sort((a, b) => {
    const left = genericRole(a.role) ? 1 : 0;
    const right = genericRole(b.role) ? 1 : 0;
    return left - right;
  });
  for (const row of ordered) {
    const cycle = trackerCycle(row);
    const stage = trackerStage(row.status);
    if (!cycle || !stage) continue;
    const hit = stored.find(
      (item) =>
        !used.has(item.id) &&
        companiesMatch(row.company, item.company, item.excerpt) &&
        rolesMatch(row.role, item.role),
    );
    if (hit) {
      used.add(hit.id);
      if (cycle !== "Summer 2027") retag.push({ id: hit.id, cycle });
      continue;
    }
    if (cycle === "Summer 2027") {
      insert.push({ row, stage, at: trackerWhen(row.appliedOn) });
    }
  }
  return { insert, retag };
}

export function aliasDuplicate(
  company: string,
  others: { company: string }[],
): boolean {
  const compactName = compact(company);
  if (!stems[compactName]) return false;
  const name = stems[compactName];
  return others.some(
    (other) => compact(other.company) !== compactName && expand(other.company) === name,
  );
}

export function dropReason(excerpt: string): string | null {
  if (/security code/i.test(excerpt)) return "security code, not an application";
  if (/program committee/i.test(excerpt)) return "paper review, not an application";
  if (/applying to our event/i.test(excerpt)) return "event RSVP, not an application";
  if (/completing [A-Z][A-Za-z'&. ]+'s online assessment/.test(excerpt)) {
    return "assessment already belongs to another application";
  }
  return null;
}
