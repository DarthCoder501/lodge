import { expect, test, type Page } from "@playwright/test";
import { seedMailbox } from "./seed.ts";

const password = "long-enough-1";

async function signIn(page: Page) {
  const email = `applications.${Date.now()}@example.com`;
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

test("an account with no mailbox sees an empty desk", async ({ page }) => {
  await signIn(page);
  await page.goto("/applications");
  await expect(
    page.getByRole("heading", { name: "Your applications" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "A quiet start" }),
  ).toBeVisible();
  await expect(page.getByText("Fable")).toHaveCount(0);
  await expect(page.getByText("Notion")).toHaveCount(0);
  await expect(page.getByText("maya.chen@gmail.com")).toHaveCount(0);
  const action = page.getByRole("link", { name: "Go to mailboxes" });
  const box = await action.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);

  await page.setViewportSize({ width: 375, height: 800 });
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1,
    ),
  ).toBe(false);
});

test("a saved application can be pinned and opened from its source", async ({
  page,
}) => {
  const email = await signIn(page);
  await seedMailbox(email, {
    address: "ada@gmail.com",
    provider: "gmail",
    sync: "finished",
    application: {
      company: "Northwind",
      role: "Designer",
      stage: "offer",
      event: "Offer received",
      sourceUrl: "https://mail.google.com/mail/u/0/#all/northwind",
    },
  });
  await page.goto("/applications");
  await expect(
    page.getByText("Northwind · Offer received · Gmail · ada@gmail.com"),
  ).toBeVisible();
  await expect(page.getByText("Nothing is pinned.")).toBeVisible();
  const source = page.getByRole("link", { name: "Source for Northwind" });
  await expect(source).toHaveAttribute(
    "href",
    "https://mail.google.com/mail/u/0/#all/northwind",
  );
  await page.getByRole("button", { name: "Pin Northwind" }).click();
  await page.goto("/mailboxes");
  await page.goto("/applications");
  await expect(
    page.getByRole("button", { name: "Unpin Northwind" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "What’s new" }).click();
  await expect(
    page.getByRole("heading", { name: "What changed" }),
  ).toBeVisible();
});

test("a cycle filter shows that season and hides the rest", async ({
  page,
}) => {
  const email = await signIn(page);
  await seedMailbox(email, {
    address: "ada@gmail.com",
    provider: "gmail",
    sync: "finished",
    application: {
      company: "Northwind",
      role: "Designer",
      stage: "offer",
      event: "Offer received",
      sourceUrl: "https://mail.google.com/mail/u/0/#all/northwind",
    },
  });
  await seedMailbox(email, {
    address: "ada@gmail.com",
    provider: "gmail",
    sync: "finished",
    application: {
      company: "IBM",
      role: "Intern Data Scientist",
      stage: "offer",
      event: "Offer received",
      sourceUrl: "https://mail.google.com/mail/u/0/#all/ibm",
      cycle: "Summer 2027",
    },
  });
  await page.goto("/applications");
  const cycle = page.getByRole("button", { name: "Summer 2027" });
  await expect(cycle).toBeVisible();
  const box = await cycle.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(24);
  await cycle.click();
  await expect(page.getByText("Intern Data Scientist")).toBeVisible();
  await expect(page.getByText("Designer")).toHaveCount(0);
  await page.getByRole("button", { name: "All" }).click();
  await expect(page.getByText("Designer")).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1,
    ),
  ).toBe(false);
});
