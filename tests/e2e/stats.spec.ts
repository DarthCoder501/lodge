import { expect, test } from "@playwright/test";
import { seedMailbox, seedMilestone } from "./seed.ts";

const password = "long-enough-1";

test("stats show one account's totals and hide them from the other", async ({
  browser,
}) => {
  const stamp = Date.now();
  const emailA = `stats.a.${stamp}@example.com`;
  const emailB = `stats.b.${stamp}@example.com`;
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  try {
    for (const [page, email] of [
      [pageA, emailA],
      [pageB, emailB],
    ] as const) {
      await page.goto("/sign-up");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Create account" }).click();
      await page.goto("/sign-in");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
    }

    await seedMailbox(emailA, {
      address: "ada@gmail.com",
      provider: "gmail",
      sync: "finished",
      application: {
        company: "Northwind",
        role: "Designer",
        stage: "offer",
        event: "Offer received",
        sourceUrl: "https://mail.google.com/mail/u/0/#all/northwind",
        cycle: "Summer 2027",
      },
    });
    await seedMilestone(emailA, "Northwind", {
      messageId: "submitted-a",
      kind: "submitted",
      occurredAt: "2026-08-01T00:00:00Z",
    });
    await seedMilestone(emailA, "Northwind", {
      messageId: "interview-a",
      kind: "interview",
      label: "interview",
      occurredAt: "2026-08-02T00:00:00Z",
    });
    await seedMilestone(emailA, "Northwind", {
      messageId: "onsite-a",
      kind: "onsite",
      label: "onsite",
      occurredAt: "2026-08-03T00:00:00Z",
    });
    await seedMilestone(emailA, "Northwind", {
      messageId: "offer-a",
      kind: "offer",
      occurredAt: "2026-08-04T00:00:00Z",
    });

    await pageA.goto("/stats");
    await expect(pageA.getByRole("heading", { name: "Stats" })).toBeVisible();
    await expect(
      pageA.getByRole("link", { name: "Stats", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    const everything = pageA.getByRole("region", { name: "Everything" });
    await expect(everything.getByText("Submitted")).toBeVisible();
    await expect(everything.getByText("Official offer")).toBeVisible();
    await expect(everything.locator("dd").nth(0)).toHaveText("1");
    await expect(everything.locator("dd").last()).toHaveText("1");
    await expect(pageA.getByRole("region", { name: "Summer 2027" })).toBeVisible();
    await expect(pageA.getByText("Northwind")).toHaveCount(0);

    await pageA.goto("/applications");
    await expect(pageA.getByText("Onsite, round 2")).toBeVisible();

    await pageB.goto("/stats");
    await expect(pageB.getByText("No applications yet.")).toBeVisible();
    await expect(pageB.getByText("Northwind")).toHaveCount(0);
    await expect(pageB.getByText("Official offer")).toHaveCount(0);

    await pageA.setViewportSize({ width: 375, height: 800 });
    await pageA.goto("/stats");
    expect(
      await pageA.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth + 1,
      ),
    ).toBe(false);
    const statsLink = pageA.getByRole("link", { name: "Stats", exact: true });
    const box = await statsLink.boundingBox();
    expect(box).not.toBeNull();
    expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
