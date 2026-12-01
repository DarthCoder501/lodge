import { expect, test, type Page } from "@playwright/test";
import { seedMailbox } from "./seed.ts";

const password = "long-enough-1";

async function signIn(page: Page) {
  const email = `sync.${Date.now()}.${Math.random().toString(16).slice(2)}@example.com`;
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toBeVisible();

  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("status")).toBeVisible();
  return email;
}

test("empty, quiet, syncing, and failed desks follow the mailbox", async ({
  page,
}) => {
  const email = await signIn(page);
  await page.goto("/applications");
  await expect(page.getByText("No mailbox connected")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "A quiet start" }),
  ).toBeVisible();

  await seedMailbox(email, {
    address: "ada@gmail.com",
    provider: "gmail",
    sync: "finished",
  });
  await page.goto("/applications");
  await expect(
    page.getByRole("heading", { name: "Nothing recognized yet" }),
  ).toBeVisible();

  await seedMailbox(email, {
    address: "ada.school@outlook.com",
    provider: "outlook",
    sync: "failed",
  });
  await page.goto("/applications");
  await expect(
    page.getByText("Sync couldn’t finish. Saved applications are unchanged."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry sync" })).toBeVisible();

  const enableUrl =
    "https://console.developers.google.com/apis/api/gmail.googleapis.com/overview?project=248305072341";
  await seedMailbox(email, {
    address: "ada.api@gmail.com",
    provider: "gmail",
    sync: "failed",
    failure: enableUrl,
  });
  await page.goto("/applications");
  await expect(
    page.getByText(
      "The Gmail API is off for this Google Cloud project. Turn it on, wait a minute, then retry.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Turn on the Gmail API" }),
  ).toHaveAttribute("href", enableUrl);
  await expect(page.getByRole("button", { name: "Retry sync" })).toBeVisible();

  await seedMailbox(email, {
    address: "ada.other@gmail.com",
    provider: "gmail",
    sync: "running",
  });
  await page.goto("/applications");
  await expect(
    page.getByText("Syncing mailboxes. You can keep working."),
  ).toBeVisible();
});
