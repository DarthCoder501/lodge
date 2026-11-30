import { expect, test, type Page } from "@playwright/test";
import { seedMailbox } from "./seed.ts";

const password = "long-enough-1";

async function signIn(page: Page, email: string) {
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
}

async function verify(page: Page, email: string) {
  const response = await page.request.get(
    `/verify/outbox?email=${encodeURIComponent(email)}`,
  );
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { link: string };
  await page.goto(body.link);
  await expect(
    page.getByRole("heading", { name: "Your email is verified" }),
  ).toBeVisible();
}

test("an unverified account cannot connect, and a verified one starts empty", async ({
  page,
}) => {
  const email = `boxes.${Date.now()}@example.com`;
  await signIn(page, email);
  await page.goto("/mailboxes");
  await expect(page.locator("main").getByRole("alert")).toHaveText(
    "Verify your email before a mailbox can connect.",
  );
  await expect(
    page.getByRole("button", { name: "Connect Gmail" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Connect Outlook" }),
  ).toBeDisabled();
  const send = page.getByRole("button", { name: "Send a new link" });
  const sendBox = await send.boundingBox();
  expect(sendBox).not.toBeNull();
  expect(Math.min(sendBox!.width, sendBox!.height)).toBeGreaterThanOrEqual(44);

  await verify(page, email);
  await page.goto("/mailboxes");
  await expect(
    page.getByRole("heading", { name: "No mailbox yet" }),
  ).toBeVisible();
  await expect(page.getByText("maya.chen@gmail.com")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Connect Gmail" }),
  ).toHaveAttribute("href", "/sign-in/google?intent=connect");
  await expect(
    page.getByRole("link", { name: "Connect Outlook" }),
  ).toHaveAttribute("href", "/sign-in/microsoft?intent=connect");
  const [emptyTitle, gmailHeight, emptyBackground, deskBackground] =
    await Promise.all([
      page
        .locator(".empty h2")
        .evaluate((element) => getComputedStyle(element).fontSize),
      page
        .getByRole("link", { name: "Connect Gmail" })
        .evaluate((element) => getComputedStyle(element).height),
      page
        .locator(".empty")
        .evaluate((element) => getComputedStyle(element).backgroundColor),
      page
        .locator("main.desk")
        .evaluate((element) => getComputedStyle(element).backgroundColor),
    ]);
  expect(emptyTitle).toBe("22px");
  expect(gmailHeight).toBe("48px");
  expect(emptyBackground).not.toBe(deskBackground);

  await page.setViewportSize({ width: 375, height: 800 });
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1,
    ),
  ).toBe(false);
});

test("disconnect stops one inbox and leaves the other", async ({ page }) => {
  const email = `disconnect.${Date.now()}@example.com`;
  await signIn(page, email);
  await verify(page, email);
  await seedMailbox(email, {
    address: "ada@gmail.com",
    provider: "gmail",
    sync: "finished",
    application: {
      company: "Northwind",
      role: "Designer",
      stage: "applied",
      event: "Application received",
      sourceUrl: "https://mail.google.com/mail/u/0/#all/northwind",
    },
  });
  await seedMailbox(email, {
    address: "ada@school.edu",
    provider: "outlook",
    sync: "finished",
  });
  await page.goto("/mailboxes");
  await expect(page.locator(".address")).toHaveText([
    "ada@gmail.com",
    "ada@school.edu",
  ]);
  const addressSize = await page
    .locator(".address")
    .first()
    .evaluate((element) => getComputedStyle(element).fontSize);
  expect(addressSize).toBe("16px");
  await page.getByRole("button", { name: "Disconnect ada@gmail.com" }).click();
  const sheet = page.getByRole("complementary", {
    name: "Disconnect this mailbox?",
  });
  await expect(sheet.getByText("ada@gmail.com")).toBeVisible();
  const dropBox = await sheet
    .getByRole("button", { name: "Disconnect mailbox" })
    .boundingBox();
  const cancelBox = await sheet
    .getByRole("button", { name: "Cancel" })
    .boundingBox();
  expect(dropBox).not.toBeNull();
  expect(cancelBox).not.toBeNull();
  expect(Math.min(dropBox!.width, dropBox!.height)).toBeGreaterThanOrEqual(44);
  expect(Math.min(cancelBox!.width, cancelBox!.height)).toBeGreaterThanOrEqual(
    24,
  );
  expect(dropBox!.y + dropBox!.height).toBeLessThan(cancelBox!.y);
  const openColumn = await page
    .locator(".mail.with-sheet .col")
    .evaluate((element) => element.getBoundingClientRect().width);
  expect(openColumn).toBeGreaterThan(440);
  await expect(
    sheet.getByText("Sync stops. Applications stay. Outlook stays connected."),
  ).toBeVisible();
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".address")).toHaveCount(2);

  await page.getByRole("button", { name: "Disconnect ada@gmail.com" }).click();
  await page.getByRole("button", { name: "Disconnect mailbox" }).click();
  await expect(page.locator(".address")).toHaveText(["ada@school.edu"]);
  await expect(page.getByRole("status")).toHaveText(
    "Gmail stopped syncing. Applications stay. Outlook is still connected.",
  );
  await page.goto("/applications");
  await expect(page.getByText("Northwind")).toBeVisible();
  await page.goto("/mailboxes");
  await expect(page.locator(".address")).toHaveText(["ada@school.edu"]);
});
