import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("hello avatar page renders, is RTL-capable and passes axe", async ({ page }) => {
  await page.goto("/en/hello-avatar");
  await expect(page.getByRole("heading", { level: 1, name: "Hello avatar" })).toBeVisible();
  await expect(
    page.getByTestId("avatar-canvas").or(page.locator("main").getByRole("alert")),
  ).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);

  await page.goto("/ur/hello-avatar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ur");
});
