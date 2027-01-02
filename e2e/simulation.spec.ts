import { readdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const FHIR = "http://localhost:4010";
const control = (settings: object = {}) =>
  fetch(`${FHIR}/__control`, { method: "POST", body: JSON.stringify(settings) });
const fhirRequests = async (): Promise<string[]> => (await fetch(`${FHIR}/__requests`)).json();

const record = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const directory = (page: Page) => page.locator("#directory");
const source = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Patient source" }).getByRole("link", { name });

const VIEWS = [
  { view: "Today’s Visit", path: "/visit" },
  { view: "Chart Overview", path: "" },
  { view: "Patient History", path: "/history" },
  { view: "FHIR Explorer", path: "/fhir-explorer" },
];
const sandbox = (path: string) => path.replace("/visit", "") || "/"; // it has no visits
const NAMES = ["Eleanor Bennett", "Priya Raman", "Marcus Delgado"];
const SANDBOX_NAMES = ["Ada Stone", "Ben Rivers", "Cam Fields", "Dee Woods"];

test.beforeEach(async ({ page }) => {
  await control();
  await page.addInitScript(() =>
    localStorage.setItem("orthointake-layout", JSON.stringify({ directory: "open" })),
  );
});

for (const { view, path } of VIEWS) {
  test.describe(`simulated ${view}`, () => {
    test("opens every patient with the sandbox down, and never contacts it", async ({ page }) => {
      await control({ fail: ["Patient", "Condition", "Encounter", "AllergyIntolerance"] });
      await page.goto(`/simulation${path}`);
      await expect(record(page, "Eleanor Bennett")).toBeVisible();
      await expect(directory(page).locator(".directory-name")).toHaveCount(24);
      for (const name of [...NAMES, "Walter Lindqvist"].reverse()) {
        await directory(page).getByRole("link", { name }).click();
        await expect(record(page, name)).toBeVisible();
        await expect(directory(page).locator('.directory a[aria-current="true"]')).toContainText(name);
      }
      await page.waitForLoadState("networkidle"); // links on screen may load pages ahead
      expect(await fhirRequests()).toEqual([]);
    });

    test("says that the patient is simulated, and stays in the simulation", async ({ page }) => {
      await page.goto(`/simulation${path}?patient=sim-k2`);
      await expect(record(page, "Priya Raman")).toBeVisible();
      await expect(page).toHaveTitle("Simulation | OrthoIntake");
      await expect(page.getByLabel("Selected patient").getByText("Simulated patient")).toBeVisible();
      await expect(page.getByText(/Ages are as of Dec 30, 2026/)).toBeVisible();
      await expect(source(page, "Simulation")).toHaveAttribute("aria-current", "location");
      await expect(page.locator("body")).not.toContainText("SMART Health IT");
      const paths = await page
        .locator("a[href]:not([aria-label], .source-switch a)")
        .evaluateAll((links) => links.map((a) => a.getAttribute("href")!));
      expect(paths.length).toBeGreaterThan(2);
      for (const href of paths) expect(href).toMatch(/^\/simulation/);
      await expect(page.locator("a.logo").first()).toHaveAttribute("href", "/simulation/visit?patient=sim-k2");
      for (const link of await page.getByRole("navigation", { name: "Workspace" }).first().getByRole("link").all())
        expect(await link.getAttribute("href")).toMatch(/^\/simulation.*patient=sim-k2$/);
    });

    test("does not know sandbox patients, and the sandbox does not know its own", async ({ page }) => {
      await page.goto(`/simulation${path}?patient=p-ada`);
      await expect(record(page, "Patient not found")).toBeVisible();
      await expect(page.getByText("The simulation has no patient with this ID.")).toBeVisible();
      expect(await fhirRequests()).toEqual([]);

      await page.goto(`${sandbox(path)}?patient=sim-k4`);
      await expect(record(page, "Patient not found")).toBeVisible();
      await expect(page.getByText("The FHIR sandbox has no patient with this ID.")).toBeVisible();
      expect((await fhirRequests()).filter((r) => r.includes("sim-"))).toEqual([]);
    });

    test("switching sources keeps the view and replaces everyone", async ({ page }) => {
      await page.goto(sandbox(path));
      await expect(record(page, "Ada Stone")).toBeVisible();
      await expect(directory(page)).toContainText("Ben Rivers");
      await source(page, "Simulation").click();
      await expect(record(page, "Eleanor Bennett")).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/simulation${path || "/visit"}$`)); // a visit comes first
      for (const name of SANDBOX_NAMES) await expect(page.locator("body")).not.toContainText(name);

      await source(page, "Live sandbox").click();
      await expect(record(page, "Ada Stone")).toBeVisible();
      await expect(directory(page)).toContainText("Ben Rivers");
      for (const name of NAMES) await expect(page.locator("body")).not.toContainText(name);

      await page.goBack();
      await expect(record(page, "Eleanor Bennett")).toBeVisible();
      await expect(directory(page)).not.toContainText("Ben Rivers");
      await page.reload();
      await expect(record(page, "Eleanor Bennett")).toBeVisible();
    });
  });
}

test("the sandbox pages never mention simulated patients", async ({ page }) => {
  for (const path of ["/", "/history", "/fhir-explorer", "/about"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const html = await page.content();
    for (const text of [...NAMES, "Simulated patient", "sim-k"]) expect(html).not.toContain(text);
  }
});

test("nothing the patient said during rooming reaches the browser", async ({ page }) => {
  test.setTimeout(120_000); // opens every chart
  const received: Array<Promise<string>> = [];
  page.on("response", (r) => {
    if (/html|javascript|json|x-component/.test(r.headers()["content-type"] ?? ""))
      received.push(r.text().catch(() => ""));
  });
  const DATA = "data/simulation/v1";
  const files = readdirSync(`${DATA}/visits`);
  const charts = files.map((f) => readFileSync(`${DATA}/charts/${f}`, "utf8")).join("\n");
  // The intake's own wording is the same for everyone.
  const wording = ["questions", "regions", "desk", "body/drawings"].map((f) => readFileSync(`lib/intake/${f}.ts`, "utf8")).join("\n");
  // Every phrase long enough to be recognized, unless a chart says the same.
  const phrases = (node: unknown): string[] =>
    typeof node === "string" ? [node] : Object.values(node ?? {}).flatMap(phrases);
  // Except what the front desk wrote, which is shown as theirs.
  const said = files
    .flatMap((f) => {
      const { registration, ...rest } = JSON.parse(readFileSync(`${DATA}/visits/${f}`, "utf8"));
      return phrases(rest).filter((text) => !registration.reason.includes(text));
    })
    .filter((text) => text.length >= 15 && !charts.includes(text) && !wording.includes(text));
  expect(said.length).toBeGreaterThan(100);

  const views = [
    ...files.map((f) => `?patient=sim-${f.replace(".json", "")}`),
    ...VIEWS.map(({ path }) => `${path}?patient=sim-k4`),
    "/front-desk?patient=sim-k4",
  ];
  for (const view of views) {
    await page.goto(`/simulation${view}`);
    await expect(page.getByLabel("Selected patient")).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
  const all = (await Promise.all(received)).join("\n");
  expect(all).toContain("Osteoarthritis of left knee"); // the chart does arrive
  expect([...said, "sim-visit", "setByOwner", "staffReview"].filter((text) => all.includes(text))).toEqual([]);
});

test("missing records in an empty chart are not shown as negatives", async ({ page }) => {
  await page.goto("/simulation?patient=sim-k1");
  await expect(page.getByLabel("Selected patient")).toContainText("Allergy status unknown");
  await expect(page.locator("body")).not.toContainText("No known allergies");
  await expect(page.getByRole("main")).toContainText("No orthopedic terms found");
  await page.goto("/simulation/fhir-explorer?patient=sim-k1");
  await page.getByRole("tab", { name: /^Encounter/ }).click();
  await expect(page.getByText("The simulated chart holds no Encounter records.")).toBeVisible();
});

test("the inspector names the simulation as the source", async ({ page }) => {
  await page.goto("/simulation");
  await page.getByRole("main").getByRole("button", { name: /^Osteoarthritis of left knee/ }).click();
  const details = page.getByRole("complementary", { name: /details/i });
  await details.locator("summary", { hasText: "Retrieval" }).click();
  await expect(details).toContainText("Simulation file, not a live server");
  await page.goto("/simulation/fhir-explorer");
  await expect(page.getByText(/calculated as of Dec 30, 2026/)).toBeVisible();
});

test("About the simulation leads back to the general page", async ({ page }) => {
  await page.goto("/simulation/about");
  await expect(record(page, "About the simulation")).toBeVisible();
  await page.getByRole("link", { name: "About OrthoIntake", exact: true }).click();
  await expect(record(page, "About OrthoIntake")).toBeVisible();
});

test("the source can be switched by keyboard", async ({ page }) => {
  await page.goto("/");
  await expect(record(page, "Ada Stone")).toBeVisible();
  await source(page, "Simulation").focus();
  await page.keyboard.press("Enter");
  await expect(record(page, "Eleanor Bennett")).toBeVisible();
});

test("on a phone, the patient list switches sources and the notice stays in view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Ada Stone, change patient" }).click();
  await source(page, "Simulation").click();
  await expect(record(page, "Eleanor Bennett")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("Simulated patient. Not for clinical use.")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test("each of the 24 charts opens in every view, without errors", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/simulation");
  const links = directory(page).locator(".directory a");
  const patients = await links.evaluateAll((all) =>
    all.map((a) => ({
      href: a.getAttribute("href")!,
      name: a.querySelector(".directory-name")!.textContent!.trim(),
    })),
  );
  expect(patients).toHaveLength(24);
  for (const { path } of VIEWS)
    for (const { href, name } of patients) {
      await page.goto(`/simulation${path}?${href.split("?")[1]}`);
      await expect(record(page, name)).toBeVisible();
      await expect(page.getByLabel("Selected patient").getByText("Simulated patient")).toBeVisible();
    }
  expect(errors).toEqual([]);
  expect(await fhirRequests()).toEqual([]);
});
