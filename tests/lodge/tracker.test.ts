import assert from "node:assert/strict";
import test from "node:test";
import {
  aliasDuplicate,
  companiesMatch,
  dropReason,
  planTracker,
  skipReason,
  trackerCycle,
  trackerStage,
  type TrackerInput,
} from "../../src/lodge/tracker.ts";

function row(partial: Partial<TrackerInput> & Pick<TrackerInput, "company" | "status">): TrackerInput {
  return {
    role: partial.role ?? "Software Engineer Intern",
    appliedOn: partial.appliedOn ?? "09/01/2026",
    subject: partial.subject ?? "Thank you for applying",
    notes: partial.notes ?? "Application under review",
    company: partial.company,
    status: partial.status,
  };
}

test("summer applications count and other tracker rows do not", () => {
  assert.equal(trackerCycle(row({ company: "Adobe", status: "Applied" })), "Summer 2027");
  assert.equal(trackerStage("Rejected"), "rejected");
  assert.equal(trackerStage("Assessment"), "oa-not-done");
  assert.equal(trackerStage("Offer Accepted"), "offer");
  assert.equal(
    skipReason(row({ company: "Bloomberg", status: "Site Visit", role: "Office / Site Visit" })),
    "site visit, not an application",
  );
  assert.equal(
    skipReason(row({ company: "Siemens", status: "Draft / Incomplete", role: "Spring 2027 internship" })),
    "draft, not submitted",
  );
  assert.equal(
    trackerCycle(row({ company: "Hometap", status: "Rejected", role: "Full Stack Engineering Co-op - Spring 2027" })),
    "Winter/Spring 2027",
  );
  assert.equal(
    trackerCycle(row({ company: "TikTok", status: "Applied", role: "Software Engineer Intern - 2027 Fall" })),
    "Fall 2026",
  );
  assert.equal(skipReason(row({ company: "UBS", status: "Withdrawn" })), "withdrawn");
  assert.equal(
    skipReason(row({ company: "St. John's University (CCPS)", status: "Applied", role: "CCPS Tutor" })),
    "not a summer application",
  );
});

test("a stored domain name matches the tracker company and a second role stays new", () => {
  assert.equal(companiesMatch("The Estée Lauder Companies", "Elcompanies"), true);
  assert.equal(companiesMatch("Booz Allen Hamilton", "BAH"), true);
  assert.equal(companiesMatch("Nintendo", "NOA"), true);
  assert.equal(companiesMatch("RenaissanceRe", "Renre"), true);
  assert.equal(companiesMatch("BDO USA", "BDO"), true);
  assert.equal(companiesMatch("Cox Automotive - USA", "Cox"), true);
  assert.equal(companiesMatch("NBA", "Coinbase"), false);
  assert.equal(companiesMatch("CVS Health", "Elevancehealth"), false);
  const plan = planTracker(
    [
      row({ company: "Gecko Robotics", status: "Applied", role: "Full Stack Software Engineering Intern" }),
      row({ company: "Gecko Robotics", status: "Applied", role: "AI/Machine Learning Engineering Intern" }),
      row({ company: "Adobe", status: "Applied", role: "Software Engineer Intern" }),
    ],
    [
      { id: "1", company: "Adobe", role: "Internship", excerpt: "Thank you for applying" },
    ],
  );
  assert.deepEqual(
    plan.insert.map((item) => item.row.role),
    ["Full Stack Software Engineering Intern", "AI/Machine Learning Engineering Intern"],
  );
  assert.equal(plan.retag.length, 0);
});

test("a spring row already stored leaves the summer cycle", () => {
  const plan = planTracker(
    [
      row({
        company: "Parsons",
        status: "Rejected",
        role: "Software Developer Intern - Fall 2026/Spring 2027",
      }),
    ],
    [
      {
        id: "9",
        company: "Parsons",
        role: "R185565 Software Developer Intern - Fall 2026/Spring 2027",
        excerpt: "Requisition cancelled",
      },
    ],
  );
  assert.deepEqual(plan.insert, []);
  assert.deepEqual(plan.retag, [{ id: "9", cycle: "Winter/Spring 2027" }]);
  const metlife = planTracker(
    [
      row({ company: "MetLife", status: "Applied", role: "METx Global Technology Intern - Job ID: 20701" }),
      row({ company: "MetLife", status: "Rejected", role: "Internal Audit Intern - AI & Workflow Design - Job ID: 19381" }),
    ],
    [
      { id: "m", company: "MetLife", role: "Internal Audit Intern - AI & Workflow Design - Job ID: 19381", excerpt: "" },
    ],
  );
  assert.deepEqual(metlife.insert.map((item) => item.row.status), ["Applied"]);
});

test("a short duplicate is dropped and a security code is not an application", () => {
  assert.equal(
    aliasDuplicate("Fmr", [{ company: "Fidelity" }, { company: "Fmr" }]),
    true,
  );
  assert.equal(aliasDuplicate("Fidelity", [{ company: "Fmr" }]), false);
  assert.equal(
    dropReason("Copy and paste this code into the security code field"),
    "security code, not an application",
  );
});
