import { expect, test, type Page } from "@playwright/test";

const FHIR = "http://localhost:4010";

interface Control {
  delay?: number;
  slow?: Record<string, number>;
  fail?: string[];
  hang?: string[];
}

const control = (settings: Control = {}) =>
  fetch(`${FHIR}/__control`, { method: "POST", body: JSON.stringify(settings) });
const fhirRequests = async (): Promise<string[]> => (await fetch(`${FHIR}/__requests`)).json();

const record = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const patient = (page: Page, name: string) => page.locator("aside").getByRole("link", { name });
const selected = (page: Page) => page.locator('aside a[aria-current="true"]');
const loading = (page: Page) => page.getByRole("status", { name: /loading/i });

// These tests switch patients from the directory, which stays open once someone opens it.
test.beforeEach(async ({ page }) => {
  await control();
  await page.addInitScript(() =>
    localStorage.setItem("orthointake-layout", JSON.stringify({ directory: "open" })),
  );
});

for (const { view, path } of [
  { view: "Chart Overview", path: "/" },
  { view: "Patient History", path: "/history" },
  { view: "FHIR Explorer", path: "/fhir-explorer" },
]) {
  test.describe(view, () => {
    test("a left click replaces the old record with a loading state, then the new record", async ({ page }) => {
      await page.goto(path);
      await expect(record(page, "Ada Stone")).toBeVisible();
      await expect(selected(page)).toContainText("Ada Stone");

      await control({ slow: { "p-ben": 1200 } });
      await patient(page, "Ben Rivers").click();

      // While Ben's record is on its way, nothing of Ada's may stay on screen.
      await expect(loading(page)).toBeVisible({ timeout: 600 });
      await expect(record(page, "Ada Stone")).toBeHidden({ timeout: 100 });
      await expect(selected(page)).toContainText("Ben Rivers", { timeout: 100 });
      expect(page.url()).toContain("patient=p-ben");

      await expect(record(page, "Ben Rivers")).toBeVisible();
      await expect(loading(page)).toBeHidden();
    });

    test("the last of several quick clicks wins, even when earlier answers arrive later", async ({ page }) => {
      await page.goto(path);
      await expect(record(page, "Ada Stone")).toBeVisible();

      await control({ slow: { "p-ben": 1400, "p-cam": 900, "p-dee": 100 } });
      for (const name of ["Ben Rivers", "Cam Fields", "Dee Woods"]) await patient(page, name).click();

      await expect(record(page, "Dee Woods")).toBeVisible();
      await page.waitForTimeout(3000); // let the slower, outdated answers arrive
      await expect(record(page, "Dee Woods")).toBeVisible();
      await expect(selected(page)).toContainText("Dee Woods");
    });

    test("back and forward show the matching record", async ({ page }) => {
      await page.goto(`${path}?patient=p-ben`);
      await patient(page, "Cam Fields").click();
      await expect(record(page, "Cam Fields")).toBeVisible();
      await page.goBack();
      await expect(record(page, "Ben Rivers")).toBeVisible();
      await expect(selected(page)).toContainText("Ben Rivers");
      await page.goForward();
      await expect(record(page, "Cam Fields")).toBeVisible();
      await expect(selected(page)).toContainText("Cam Fields");
    });

    test("a failed record shows an error, and another patient can still be opened", async ({ page }) => {
      await page.goto(path);
      await expect(record(page, "Ada Stone")).toBeVisible();

      await control({ fail: ["Patient/p-ben"] });
      await patient(page, "Ben Rivers").click();
      await expect(record(page, "Unable to reach FHIR sandbox")).toBeVisible();
      await expect(page.getByText(/React error|Server Components/)).toBeHidden();

      await patient(page, "Cam Fields").click();
      await expect(record(page, "Cam Fields")).toBeVisible();
    });

    test("'Try again' loads the record once the server recovers", async ({ page }) => {
      await control({ fail: ["Patient/p-ben"] });
      await page.goto(`${path}?patient=p-ben`);
      await expect(record(page, "Unable to reach FHIR sandbox")).toBeVisible();

      await control();
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(record(page, "Ben Rivers")).toBeVisible();
    });

    test("a server that never answers ends in an error, not endless loading", async ({ page }) => {
      await control({ hang: ["Patient/p-ben"] });
      await page.goto(`${path}?patient=p-ben`);
      await expect(record(page, "Unable to reach FHIR sandbox")).toBeVisible({ timeout: 4000 });
    });

    test("an unknown patient is reported as not found", async ({ page }) => {
      await page.goto(`${path}?patient=nobody`);
      await expect(record(page, "Patient not found")).toBeVisible();
      await patient(page, "Ada Stone").click();
      await expect(record(page, "Ada Stone")).toBeVisible();
    });

    test("switching patients does not reload the patient list", async ({ page }) => {
      await page.goto(path);
      await expect(patient(page, "Ben Rivers")).toBeVisible();
      await control();
      await patient(page, "Ben Rivers").click();
      await expect(record(page, "Ben Rivers")).toBeVisible();
      expect((await fhirRequests()).filter((r) => !r.includes("p-ben"))).toEqual([]);
    });

    test("the record still loads when the patient list fails", async ({ page }) => {
      await control({ fail: ["Patient/undefined"] }); // the list request carries no id
      await page.goto(`${path}?patient=p-ben`);
      await expect(record(page, "Ben Rivers")).toBeVisible();
      await expect(page.getByText("Patient list unavailable")).toBeVisible();

      await control();
      await page.locator("aside").getByRole("button", { name: "Try again" }).click();
      await expect(patient(page, "Cam Fields")).toBeVisible();
    });
  });
}

test("moving between views keeps the selected patient", async ({ page }) => {
  await page.goto("/?patient=p-cam");
  await expect(record(page, "Cam Fields")).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "FHIR Explorer" }).click();
  await expect(page).toHaveURL(/fhir-explorer\?patient=p-cam/);
  await expect(record(page, "Cam Fields")).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "Patient History" }).click();
  await expect(page).toHaveURL(/history\?patient=p-cam/);
  await expect(record(page, "Cam Fields")).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "About" }).click();
  await expect(record(page, "About OrthoIntake")).toBeVisible();
  await expect(selected(page)).toBeHidden(); // About is not about a patient
  await page.getByRole("navigation").getByRole("link", { name: "Chart Overview" }).click();
  await expect(page).toHaveURL(/\/\?patient=p-cam/);
  await expect(record(page, "Cam Fields")).toBeVisible();
});

test("the FHIR Explorer keeps the chosen resource type when the patient changes", async ({ page }) => {
  await page.goto("/fhir-explorer");
  await page.getByRole("tab", { name: /^Condition/ }).click();
  const value = page.getByRole("button", { name: /code\.text/ });
  await expect(value).toContainText("Osteoarthritis of knee");
  await patient(page, "Ben Rivers").click();
  await expect(value).toContainText("Prediabetes");
});

test("on a phone, choosing a patient closes the list and shows the record", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Ada Stone, change patient" }).click();
  const list = page.getByRole("dialog", { name: "Choose a patient" });
  await list.getByRole("link", { name: "Ben Rivers" }).click();
  await expect(record(page, "Ben Rivers")).toBeVisible();
  await expect(list).toBeHidden();
});
