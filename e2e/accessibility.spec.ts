import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Automated rules find some barriers, not all of them. A screen reader has not been tried.
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

const PAGES = [
  "/", "/history", "/fhir-explorer", "/about",
  "/simulation", "/simulation/history", "/simulation/fhir-explorer", "/simulation/about",
  "/simulation/visit", "/simulation/visit?patient=sim-s4", "/simulation/front-desk",
  "/simulation?patient=sim-k1", // nothing on file
  "/simulation?patient=sim-w2", // allergy records that conflict
  "/simulation?patient=sim-l3", // a long list of conditions
  "/simulation?patient=sim-none", // not found
];
const SCREENS = {
  desktop: { width: 1440, height: 900 },
  // Tall, so that no control is measured while it is scrolled halfway under the bottom bar.
  phone: { width: 390, height: 2400 },
};

async function problems(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

test.beforeEach(async () => {
  await fetch("http://localhost:4010/__control", { method: "POST", body: "{}" });
});

for (const [screen, viewport] of Object.entries(SCREENS))
  for (const colorScheme of ["light", "dark"] as const)
    test.describe(`${screen}, ${colorScheme}`, () => {
      test.use({ viewport, colorScheme, reducedMotion: "reduce" } as object);

      for (const path of PAGES)
        test(`${path} passes the automated accessibility rules`, async ({ page }) => {
          await page.goto(path);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          expect(await problems(page)).toEqual([]);
        });

      test("an open details panel passes them too", async ({ page }) => {
        await page.goto("/simulation");
        await page.getByRole("button", { name: /^Osteoarthritis of left knee/ }).click();
        await expect(page.getByRole("button", { name: /close/i }).first()).toBeVisible();
        expect(await problems(page)).toEqual([]);
      });
    });
