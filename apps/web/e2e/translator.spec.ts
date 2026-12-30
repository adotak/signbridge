import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// The API is not running in this suite, so these also cover the in-browser fallback.
async function noViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
}

test("signs a sentence word by word", async ({ page }) => {
  await page.goto("/en");
  await page.getByLabel("What do you want to say?").fill("my doctor");
  await page.getByRole("button", { name: "Sign it" }).click();
  await expect(page.getByTestId("sign-tokens").getByRole("button")).toHaveText(["my", "doctor"]);
  await expect(page.getByTestId("current-word")).toHaveText("doctor");
  await noViolations(page);
});

test("a realistic signer is drawn with at least 720 lines", async ({ page }) => {
  const model = page.waitForResponse((r) => r.url().endsWith("/avatars/bilal.glb"));
  await page.goto("/en");
  expect((await model).status()).toBe(200);
  await expect(page.getByText("Loading the avatar…")).toHaveCount(0);
  const lines = () =>
    page.getByTestId("sign-stage").evaluate((c) => (c as HTMLCanvasElement).height);
  expect(await lines()).toBeGreaterThanOrEqual(720);

  // The choice of signer is remembered.
  await page.getByText("Avatar", { exact: true }).click();
  const other = page.waitForResponse((r) => r.url().endsWith("/avatars/ayesha.glb"));
  await page.getByRole("radio", { name: "Ayesha" }).check({ force: true });
  await other;
  await noViolations(page);
  const again = page.waitForResponse((r) => r.url().endsWith("/avatars/ayesha.glb"));
  await page.reload();
  await again;
});

test("nothing is recorded without consent", async ({ page }) => {
  await page.goto("/en/collect");
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "first two boxes" })).toBeVisible();
  await expect(page.getByLabel(/You may share the video/)).toBeDisabled();
  await page.getByLabel(/I am 18 or older/).check();
  await page.getByLabel(/You may record and store the positions/).check();
  await page.getByLabel("Code from the form").fill("Ahmad");
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByText("Use a code like P01, not a name.")).toBeVisible();
  await page.getByLabel("Code from the form").fill("p07");
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByTestId("collect-word")).toContainText("hello");
  await noViolations(page);

  // The session survives a reload, and can be wiped from the device.
  await page.reload();
  await page.getByRole("button", { name: "Finish and clear this device" }).click();
  await page.getByRole("button", { name: "Delete them" }).click();
  await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();
});

test("still signs without internet after the first visit", async ({ page, context }) => {
  await page.goto("/en");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now everything passes through the service worker
  await page.getByLabel("What do you want to say?").fill("hospital");
  await page.getByRole("button", { name: "Sign it" }).click();
  await expect(page.getByTestId("current-word")).toHaveText("hospital");
  await context.setOffline(true);
  await page.reload();
  await page.getByLabel("What do you want to say?").fill("doctor");
  await page.getByRole("button", { name: "Sign it" }).click();
  await expect(page.getByTestId("current-word")).toHaveText("doctor");
});

test("dictionary finds a sign in Urdu", async ({ page }) => {
  await page.goto("/en/dictionary");
  await page.getByRole("searchbox").fill("ہسپتال");
  await page.getByTestId("sign-list").getByRole("button").first().click();
  await expect(page.getByTestId("open-sign")).toHaveText("hospital");
  await noViolations(page);
});

for (const path of [
  "/en/teach",
  "/en/counter",
  "/ur",
  "/ps/dictionary",
  "/en/collect",
  "/ur/collect",
]) {
  test(`${path} is accessible and fits a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await noViolations(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("the page may only connect to SignBridge and the model download", async ({ page }) => {
  const res = await page.goto("/en");
  const policy = res?.headers()["content-security-policy"] ?? "";
  expect(policy).toContain("connect-src 'self'");
  expect(policy).not.toContain("*");
  expect(policy).not.toContain("odml.pa.googleapis.com");
});
