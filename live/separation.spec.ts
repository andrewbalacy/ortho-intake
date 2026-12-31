import { expect, test, type Page } from "@playwright/test";

// On the deployed site the sandbox is a real external server, so its patients are read from
// the page and not known in advance.
const patients = async (page: Page, path: string) => {
  await page.addInitScript(() => localStorage.setItem("orthointake-layout", JSON.stringify({ directory: "open" })));
  await page.goto(path);
  const links = page.locator("#directory .directory-list a");
  await expect(links.first()).toBeVisible({ timeout: 45_000 });
  return links;
};
const names = async (page: Page, path: string) => (await (await patients(page, path)).locator(".directory-name").allInnerTexts()).map((n) => n.trim());

test("the sandbox and the simulation share no patients, in either direction", async ({ page }) => {
  const sandbox = await names(page, "/");
  const simulated = await names(page, "/simulation");
  expect(sandbox.length).toBeGreaterThan(0);
  expect(simulated).toHaveLength(24);
  expect(simulated).toContain("Eleanor Bennett");
  expect(sandbox.filter((n) => simulated.includes(n))).toEqual([]);
});

test("sandbox pages show nothing simulated, and have no visit or front desk", async ({ page }) => {
  const simulated = await names(page, "/simulation");
  for (const path of ["/", "/history", "/fhir-explorer"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 45_000 });
    const html = await page.content();
    for (const text of [...simulated, "Simulated patient", "sim-k", "From the front desk", "Verify and begin rooming"])
      expect(html, `${path}: ${text}`).not.toContain(text);
  }
  for (const path of ["/visit", "/front-desk"]) expect((await page.goto(path))!.status(), path).toBe(404);
});

test("neither source opens the other's patients", async ({ page }) => {
  const id = new URL((await (await patients(page, "/")).first().getAttribute("href"))!, "https://x").searchParams.get("patient")!;
  await page.goto("/?patient=sim-k4");
  await expect(page.locator("body")).not.toContainText("Eleanor Bennett");
  for (const view of ["", "/visit", "/front-desk"]) {
    await page.goto(`/simulation${view}?patient=${id}`);
    await expect(page.getByText("The simulation has no patient with this ID.")).toBeVisible();
  }
});

for (const [source, path] of [["sandbox", "/"], ["simulation", "/simulation"]])
  test(`switching patients replaces the whole record: ${source}`, async ({ page }) => {
    const links = await patients(page, path);
    const heading = page.getByRole("heading", { level: 1 });
    for (const i of [1, 2]) {
      const name = (await links.nth(i).locator(".directory-name").innerText()).trim();
      await links.nth(i).click();
      await expect(heading).toContainText(name, { timeout: 45_000 });
      await expect(links.nth(i)).toHaveAttribute("aria-current", "true");
    }
  });
