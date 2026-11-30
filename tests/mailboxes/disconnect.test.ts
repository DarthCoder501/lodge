import assert from "node:assert/strict";
import test from "node:test";
import { disconnectLines } from "../../src/lodge/copy.ts";

test("disconnect copy names the mailbox that stays", () => {
  assert.equal(
    disconnectLines("Gmail", ["Outlook"]).sheet,
    "Sync stops. Applications stay. Outlook stays connected.",
  );
  assert.equal(
    disconnectLines("Gmail", ["Outlook"]).done,
    "Gmail stopped syncing. Applications stay. Outlook is still connected.",
  );
  assert.equal(
    disconnectLines("Outlook", []).sheet,
    "Sync stops. Applications stay.",
  );
  assert.equal(
    disconnectLines("Outlook", []).done,
    "Outlook stopped syncing. Applications stay.",
  );
});
