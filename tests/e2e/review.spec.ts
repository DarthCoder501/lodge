import { expect, test, type Page } from "@playwright/test";
import { seedMailbox } from "./seed.ts";

const password = "long-enough-1";

async function signIn(page: Page) {
  const email = `review.${Date.now()}.${Math.random().toString(16).slice(2)}@example.com`;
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

test("confirming a review keeps that stage for this account", async ({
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
      stage: "interview-not-done",
      event: "Needs a look",
      needsReview: true,
      excerpt: "We would like a little time to hear about your process.",
      sourceUrl: "https://mail.google.com/mail/u/0/#all/northwind",
    },
  });
  await page.goto("/applications");
  await page.getByRole("button", { name: "Review Northwind" }).click();
  const sheet = page.getByRole("complementary", { name: "Move this stage?" });
  await expect(sheet.getByText("Northwind")).toBeVisible();
  await expect(sheet.getByText("We would like a little time")).toBeVisible();
  const center = sheet.locator(".review-stop.center");
  await expect(center).toHaveText("Interview not done");
  await page.setViewportSize({ width: 800, height: 800 });
  const [centerSize, centerWeight, labelClipped] = await Promise.all([
    center.evaluate((element) => getComputedStyle(element).fontSize),
    center.evaluate((element) => getComputedStyle(element).fontWeight),
    center
      .locator(".stop-label")
      .evaluate((element) => element.scrollWidth > element.clientWidth + 1),
  ]);
  expect(centerSize).toBe("18px");
  expect(centerWeight).toBe("600");
  expect(labelClipped).toBe(false);
  await center.click();
  await expect(page.getByText("Stage confirmed by you")).toBeVisible();
  const stageWord = page.locator(".stage-word").first();
  await expect(stageWord).toHaveText("Interview not done");
  await expect(stageWord).toHaveCSS("font-size", "16px");
  await expect(stageWord).toHaveCSS("font-weight", "500");
  await expect(stageWord).toHaveCSS("font-variant-numeric", "normal");
  await page.goto("/mailboxes");
  await page.goto("/applications");
  await expect(page.locator(".stage-word").first()).toHaveText(
    "Interview not done",
  );
  await expect(
    page.getByRole("button", { name: "Review Northwind" }),
  ).toHaveCount(0);
});

test("not a move clears the prompt and leaves the stage", async ({ page }) => {
  const email = await signIn(page);
  await seedMailbox(email, {
    address: "ada@gmail.com",
    provider: "gmail",
    sync: "finished",
    application: {
      company: "Contoso",
      role: "Engineer",
      stage: "applied",
      event: "Needs a look",
      needsReview: true,
      excerpt: "Thanks for your application.",
      sourceUrl: "https://mail.google.com/mail/u/0/#all/contoso",
    },
  });
  await page.goto("/applications");
  await page.getByRole("button", { name: "Review Contoso" }).click();
  await page.getByRole("button", { name: "Not a move" }).click();
  await expect(
    page.getByText("Not a move. Contoso stays Applied."),
  ).toBeVisible();
  await page.goto("/applications");
  await expect(
    page.getByRole("button", { name: "Review Contoso" }),
  ).toHaveCount(0);
  await expect(page.locator(".stage-word").first()).toHaveText("Applied");
});
