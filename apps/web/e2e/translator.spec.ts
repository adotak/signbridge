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

test("dictionary finds a sign in Urdu", async ({ page }) => {
  await page.goto("/en/dictionary");
  await page.getByRole("searchbox").fill("ہسپتال");
  await page.getByTestId("sign-list").getByRole("button").first().click();
  await expect(page.getByTestId("open-sign")).toHaveText("hospital");
  await noViolations(page);
});

for (const path of ["/en/teach", "/en/counter", "/ur", "/ps/dictionary"]) {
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
