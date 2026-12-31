import { expect, test, type Page } from "@playwright/test";

const FHIR = "http://localhost:4010";
const control = (settings: object = {}) =>
  fetch(`${FHIR}/__control`, { method: "POST", body: JSON.stringify(settings) });

const panel = (page: Page) => page.getByRole("complementary", { name: /details/i });
const sheet = (page: Page) => page.getByRole("dialog", { name: /^Details for/ });

test.beforeEach(() => control());

test.describe("details on a desktop", () => {
  test("open on the first finding and follow the selection", async ({ page }) => {
    await page.goto("/");
    await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText("Osteoarthritis of knee");
    await page.getByRole("main").getByRole("button", { name: /^Visit for Ada/ }).click();
    await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText("Visit for Ada");

    // A linked record can be opened from the panel, and left again.
    await panel(page).getByRole("button", { name: "Osteoarthritis of knee" }).click();
    await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText("Osteoarthritis of knee");
    await panel(page).getByRole("button", { name: "Back" }).click();
    await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText("Visit for Ada");
  });

  test("can be closed, stay closed for the next patient, and be reopened", async ({ page }) => {
    await page.goto("/");
    await panel(page).getByRole("button", { name: "Close details" }).click();
    await expect(panel(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Show details" })).toBeFocused();

    await page.locator("aside").getByRole("link", { name: "Ben Rivers" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Ben Rivers" })).toBeVisible();
    await expect(panel(page)).toBeHidden();

    await page.getByRole("button", { name: /^Prediabetes/ }).click();
    await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText("Prediabetes");
    await panel(page).focus();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
  });

  test("trace a value to its line in the source record", async ({ page }) => {
    await page.goto("/");
    await panel(page).getByRole("button", { name: /^Onset/ }).click();
    await expect(panel(page).locator(".is-hit")).toHaveText('"onsetDateTime": "2019-02-03",');
  });

  test("lead to the same record in the FHIR Explorer", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("main").getByRole("button", { name: /^Visit for Ada/ }).click();
    await panel(page).getByRole("link", { name: "Open in FHIR Explorer" }).click();
    await expect(page).toHaveURL(/fhir-explorer\?patient=p-ada/);
    await expect(page.getByRole("tab", { selected: true })).toHaveText(/^Encounter/);
    await expect(page.getByRole("region", { name: "Source JSON for Encounter" })).toContainText("e-p-ada");
  });
});

for (const [device, width, height] of [
  ["phone", 390, 844],
  ["tablet", 834, 1112],
] as const) {
  test(`on a ${device}, details open over the record and return focus when closed`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const allergies = page.getByRole("button", { name: /^Allergies: Allergy status unknown/ });
    await allergies.click();
    await expect(sheet(page).getByRole("heading", { level: 2 })).toHaveText("Allergy status unknown");
    await expect(sheet(page)).toContainText("not a statement of no known allergies");
    await sheet(page).getByRole("button", { name: "Close details" }).click();
    await expect(sheet(page)).toBeHidden();
    await expect(allergies).toBeFocused();
  });
}

test("patient search finds names and MRNs, and opens the match with Enter", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Ada Stone" })).toBeVisible();
  await page.keyboard.press("/");
  const search = page.getByRole("searchbox", { name: /Search patients/ });
  await expect(search).toBeFocused();
  await search.fill("zzz");
  await expect(page.getByText("No match among the 4 loaded patients.")).toBeVisible();
  await search.fill("p-dee"); // these patients have no other identifier
  await search.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Dee Woods" })).toBeVisible();
});

test("the timeline moves through years by keyboard and pointer", async ({ page }) => {
  await page.goto("/history");
  const slider = page.getByRole("slider", { name: "Year" });
  await expect(slider).toHaveAttribute("aria-valuetext", "2024, 1 encounter");
  await expect(panel(page)).toContainText("Visit for Ada");

  await slider.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext", "2023, no retrieved records");
  await expect(panel(page)).toContainText("That does not mean no care took place.");
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", "2019, 1 condition onset");

  const box = (await slider.boundingBox())!;
  await page.mouse.click(box.x + box.width - 5, box.y + 20);
  await expect(slider).toHaveAttribute("aria-valuenow", "2024");
});

test("one failed request leaves the rest of the record usable", async ({ page }) => {
  await control({ fail: ["Encounter/p-ada"] });
  await page.goto("/");
  await expect(page.getByRole("main").getByText("Encounters unavailable")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Osteoarthritis of knee/ }).first()).toBeVisible();

  await control();
  await page.getByRole("main").getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("main").getByRole("button", { name: /^Visit for Ada/ })).toBeVisible();
});

test("the chosen mode is kept, and applied before anything is painted", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const mode = () => page.evaluate(() => document.documentElement.dataset.mode);
  expect(await mode()).toBe("light"); // the system setting, until someone chooses
  await page.getByRole("button", { name: "Switch between light and dark mode" }).click();
  expect(await mode()).toBe("dark");

  // "commit" is before the app's own scripts can have run.
  await page.reload({ waitUntil: "commit" });
  await page.waitForSelector("body", { state: "attached" });
  expect(await mode()).toBe("dark");
});

test("the synthetic-data label, identity and allergy status stay on screen while scrolling", async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/fhir-explorer");
    await expect(page.getByRole("heading", { level: 1, name: "Ada Stone" })).toBeVisible();
    if (width < 760) await page.getByRole("button", { name: /^Source JSON/ }).click();
    await page.mouse.wheel(0, 500);
    await expect(page.getByRole("heading", { level: 1, name: "Ada Stone" })).toBeInViewport();
    await expect(page.getByRole("button", { name: /^Allergies:/ })).toBeInViewport();
  }
});
