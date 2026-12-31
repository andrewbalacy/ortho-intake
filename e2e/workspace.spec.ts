import { expect, test, type Page } from "@playwright/test";

const FHIR = "http://localhost:4010";
const control = (settings: object = {}) =>
  fetch(`${FHIR}/__control`, { method: "POST", body: JSON.stringify(settings) });

const panel = (page: Page) => page.getByRole("complementary", { name: /details/i });
const sheet = (page: Page) => page.getByRole("dialog", { name: /^Details for/ });

test.beforeEach(() => control());

const finding = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: /^Osteoarthritis of knee/ });
const visit = (page: Page) => page.getByRole("main").getByRole("button", { name: /Visit for Ada/ });
const title = (page: Page) => panel(page).getByRole("heading", { level: 2 });

test.describe("details on a desktop", () => {
  test("open on demand and follow the selection", async ({ page }) => {
    await page.goto("/");
    await expect(finding(page)).toBeVisible();
    await expect(panel(page)).toBeHidden();

    await visit(page).click();
    await expect(title(page)).toHaveText("Visit for Ada");
    await expect(panel(page)).toContainText("Ada Stone");

    // A linked record can be opened from the panel, and left again.
    await panel(page).getByRole("button", { name: "Osteoarthritis of knee" }).click();
    await expect(title(page)).toHaveText("Osteoarthritis of knee");
    await panel(page).getByRole("button", { name: "Back" }).click();
    await expect(title(page)).toHaveText("Visit for Ada");
  });

  test("close with the button or Escape, and return focus to what opened them", async ({ page }) => {
    await page.goto("/");
    await finding(page).click();
    await panel(page).getByRole("button", { name: "Close details" }).click();
    await expect(panel(page)).toBeHidden();
    await expect(finding(page)).toBeFocused();

    await finding(page).press("Enter");
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(finding(page)).toBeFocused();
  });

  test("never outlive a change of patient", async ({ page }) => {
    await page.goto("/");
    await finding(page).click();
    await page.keyboard.press("/");
    await page.locator("aside").getByRole("link", { name: "Ben Rivers" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Ben Rivers" })).toBeVisible();
    await expect(panel(page)).toBeHidden();
  });

  test("trace a value to its line in the source record", async ({ page }) => {
    await page.goto("/");
    await finding(page).click();
    await panel(page).getByText("Where each value came from").click();
    await panel(page).getByRole("button", { name: /^Onset/ }).click();
    await expect(panel(page).locator(".is-hit")).toHaveText('"onsetDateTime": "2019-02-03",');
  });

  test("lead to the same record in the FHIR Explorer", async ({ page }) => {
    await page.goto("/");
    await visit(page).click();
    await panel(page).getByRole("link", { name: "Open in FHIR Explorer" }).click();
    await expect(page).toHaveURL(/fhir-explorer\?patient=p-ada/);
    await expect(page.getByRole("tab", { selected: true })).toHaveText(/^Encounter/);
    await expect(page.getByRole("region", { name: "Source JSON for Encounter" })).toContainText("e-p-ada");
  });
});

test("supporting context opens one drawer at a time, with its counts always in view", async ({ page }) => {
  await page.goto("/?patient=p-ben");
  const drawer = (name: RegExp) => page.getByRole("main").getByRole("button", { name });
  // The stub's conditions have no clinical status, so they are never counted as active.
  await expect(drawer(/^Other active conditions 0$/)).toBeVisible();
  await expect(drawer(/^No recorded status 1$/)).toHaveAttribute("aria-expanded", "false");
  await drawer(/^No recorded status/).click();
  await expect(page.getByRole("button", { name: /^Prediabetes/ })).toBeVisible();
  await drawer(/^Data status/).click();
  await expect(page.getByRole("button", { name: /^Prediabetes/ })).toBeHidden();
  await expect(page.getByRole("region", { name: "Data status" })).toContainText(/Condition\s*1 retrieved/);
});

test("layout choices are kept without any patient data", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Collapse navigation" }).click();
  await page.getByRole("button", { name: "Patients", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Expand navigation" })).toBeVisible();
  await expect(page.locator("#directory")).toBeVisible();
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({
    "orthointake-layout": JSON.stringify({ nav: "collapsed", directory: "open" }),
  });

  // About is not about a patient, so the directory gives up its place there.
  await page.getByRole("link", { name: "About" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /About/ })).toBeVisible();
  await expect(page.locator("#directory")).toBeHidden();
});

test("the workspace fills large windows, whichever panels are open", async ({ page }) => {
  // The space left empty on each side of the workspace, and whether the page scrolls sideways.
  const room = () =>
    page.evaluate(() => {
      const edges = (selector: string) =>
        [...document.querySelectorAll<HTMLElement>(selector)]
          .filter((e) => e.offsetWidth > 0)
          .map((e) => e.getBoundingClientRect());
      const content = edges(".overview")[0];
      const left = Math.max(...edges(".sidebar, .directory-panel").map((e) => e.right));
      const right = Math.min(innerWidth, ...edges(".inspector").map((e) => e.left));
      return {
        largest: Math.max(content.left - left, right - content.right),
        sideways: document.documentElement.scrollWidth > innerWidth,
      };
    });
  const fills = async () => {
    const { largest, sideways } = await room();
    expect(largest).toBeLessThanOrEqual(48);
    expect(sideways).toBe(false);
  };

  for (const [width, height] of [
    [1280, 800],
    [1920, 1080],
    [2560, 1440],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(finding(page)).toBeVisible();
    const directory = page.locator("#directory");
    if (await directory.isVisible())
      await page.getByRole("button", { name: "Patients", exact: true }).click();
    await expect(directory).toBeHidden();
    await fills();
    await finding(page).click();
    await expect(panel(page)).toBeVisible();
    await fills();
    await page.getByRole("button", { name: "Patients", exact: true }).click();
    await expect(directory).toBeVisible();
    await fills();
    await page.getByRole("button", { name: "Collapse navigation" }).click();
    await fills();
  }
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
  const year = page.getByRole("region", { name: "Year details" });
  await expect(slider).toHaveAttribute("aria-valuetext", "2024, 1 encounter");
  await expect(year).toContainText("Visit for Ada");

  await slider.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext", "2023, no retrieved records");
  await expect(year).toContainText("That does not mean no care took place.");
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", "2019, 1 condition onset");

  const box = (await slider.boundingBox())!;
  await page.mouse.click(box.x + box.width - 5, box.y + 20);
  await expect(slider).toHaveAttribute("aria-valuenow", "2024");

  await year.getByRole("button", { name: "Year details" }).click();
  await expect(year.getByText("Visit for Ada")).toBeHidden();
});

test("on a phone the timeline runs down the screen with the same records", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/history");
  await expect(page.getByRole("slider", { name: "Year" })).toBeHidden();
  await expect(page.getByRole("heading", { level: 3 })).toHaveText([/^2024/, /^2019/]);
  await expect(page.getByRole("button", { name: /^Not active 0/ })).toBeDisabled();
  await page.getByRole("button", { name: /^Osteoarthritis of knee/ }).click();
  await expect(sheet(page)).toContainText("Feb 3, 2019");
});

test("one failed request leaves the rest of the record usable", async ({ page }) => {
  await control({ fail: ["Encounter/p-ada"] });
  await page.goto("/");
  await expect(page.getByRole("main").getByText("Encounters unavailable", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Osteoarthritis of knee/ }).first()).toBeVisible();

  await control();
  await page.getByRole("main").getByRole("button", { name: "Try again" }).click();
  await expect(visit(page)).toBeVisible();
});

test("the chosen mode is kept, and applied before anything is painted", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const mode = () => page.evaluate(() => document.documentElement.dataset.mode);
  expect(await mode()).toBe("light"); // the system setting, until someone chooses
  await page.getByRole("button", { name: /switch between light and dark/ }).click();
  expect(await mode()).toBe("dark");

  // "commit" is before the app's own scripts can have run.
  await page.reload({ waitUntil: "commit" });
  await page.waitForSelector("body", { state: "attached" });
  expect(await mode()).toBe("dark");
});

test("identity, allergy status and the synthetic-data label stay on screen while scrolling", async ({ page }) => {
  for (const [width, label] of [
    [390, "Synthetic data. Not for clinical use."],
    [1440, "Synthetic data"],
  ] as const) {
    await page.setViewportSize({ width, height: 560 });
    await page.goto("/history");
    await expect(page.getByRole("heading", { level: 1, name: "Ada Stone" })).toBeVisible();
    const strip = page.locator(".patient-strip");
    await expect(strip.getByText("Ada Stone")).toBeHidden(); // the full header is still there
    await page.mouse.move(width - 40, 300);
    await page.mouse.wheel(0, 400);
    await expect(strip.getByText("Ada Stone")).toBeInViewport();
    await expect(strip.getByText("Allergy status unknown")).toBeInViewport();
    await expect(page.getByText(label, { exact: true }).filter({ visible: true }).first()).toBeInViewport();
  }
});
