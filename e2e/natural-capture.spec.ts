import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const review = (page: Page) => page.locator("#visit-review");
const sheet = (page: Page) => page.getByRole("dialog", { name: "Describe the visit" });
const field = (page: Page) => sheet(page).getByRole("textbox");
const add = (page: Page) => sheet(page).getByRole("button", { name: /^Add/ });
const press = (page: Page, name: string, exact = true) => sheet(page).getByRole("button", { name, exact }).click();
const saved = (page: Page, id: string) => page.evaluate((key) => JSON.parse(sessionStorage.getItem(key) ?? "null"), `orthointake-visit:${id}`);
const ANDREW =
  "Left knee pain after slipping on ice yesterday, medial pain, swelling, difficulty bearing weight, denies numbness or tingling, tried ice and Tylenol with minimal relief.";
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" } as object;

test.beforeEach(async () => {
  await fetch("http://localhost:4010/__control", { method: "POST", body: "{}" });
});

async function describe(page: Page, text?: string, id = "sim-k4") {
  if (!page.url().includes(`patient=${id}`)) await page.goto(`/simulation/visit?patient=${id}`);
  await page.getByRole("button", { name: /Describe it in sentences|Continue your description/ }).click();
  if (text !== undefined) await field(page).fill(text);
}

test("the example becomes an HPI with one press, and the words are kept", async ({ page }) => {
  await describe(page);
  await press(page, "Use an example");
  await expect(field(page)).toHaveValue(ANDREW);
  // Reading is not recording.
  expect((await saved(page, "sim-k4"))?.concerns ?? []).toEqual([]);
  await add(page).click();
  await expect(sheet(page)).toBeHidden();
  const hpi = review(page).locator(".hpi");
  await expect(hpi).toContainText("left knee");
  await expect(hpi).toContainText("Dec 29, 2026");
  await expect(hpi).toContainText("Denies numbness or tingling in the left leg");
  await expect(hpi).toContainText(/minimal relief/);
  await review(page).getByText("Original text, as it was typed").click();
  await expect(review(page).locator(".review-sources")).toContainText(ANDREW);
  // Sentences never place a point on the body map.
  const { concerns } = await saved(page, "sim-k4");
  expect(concerns).toHaveLength(1);
  expect(concerns[0].markers ?? []).toEqual([]);
});

test("what is unclear is asked, and is not recorded unless it is answered", async ({ page }) => {
  await describe(page, "left knee pain, maybe some bruising, ice helping");
  await expect(sheet(page)).toContainText("2 to check");
  await expect(sheet(page).locator(".capture-check")).toContainText("maybe some bruising");
  await expect(sheet(page).getByRole("button", { name: "Bruising", exact: true })).toHaveAttribute("aria-pressed", "false");
  await press(page, "Some");
  await expect(sheet(page)).toContainText("1 to check");
  await add(page).click();
  await expect(review(page).locator(".hpi")).toContainText("some relief");
  // The words are kept as a quotation, and bruising is not an answer.
  await expect(review(page).locator(".hpi")).toContainText("Also recorded: “maybe some bruising”");
  expect(JSON.stringify((await saved(page, "sim-k4")).concerns[0].answers ?? (await saved(page, "sim-k4")).concerns)).not.toContain('"bruising"');
  // Nothing was said about these, so nothing is denied.
  await expect(review(page).locator(".hpi")).not.toContainText(/denie[sd]/);
});

test("a side that is not said has to be chosen, and a wrong one is changed in one press", async ({ page }) => {
  await describe(page, "knee pain and swelling");
  await expect(sheet(page)).toContainText("The side is not said. Choose the side.");
  await press(page, "Right");
  await expect(sheet(page).getByRole("heading", { name: "Right knee" })).toBeVisible();
  await press(page, "Left");
  await add(page).click();
  await expect(review(page).locator(".hpi")).toContainText("left knee");
  await expect(review(page).locator(".hpi")).not.toContainText("right");
});

test("a proposed answer can be taken out before it is added", async ({ page }) => {
  await describe(page, "left knee pain and swelling, tried ice");
  await press(page, "Swelling");
  await add(page).click();
  await expect(review(page).locator(".hpi")).toContainText("left knee");
  await expect(review(page).locator(".hpi")).not.toContainText("swelling");
});

test("a confirmed answer is never replaced without a choice", async ({ page }) => {
  await describe(page, "left knee pain and swelling");
  await add(page).click();
  await describe(page, "left knee, no swelling, slipped on ice");
  await expect(sheet(page).locator(".capture-check")).toContainText(/Recorded now: .*swelling.*Nothing changes unless you choose it\./i);
  await add(page).click();
  await expect(review(page).locator(".hpi")).toContainText("swelling");
  await expect(review(page).locator(".hpi")).not.toContainText(/denies swelling/);
  await expect(review(page).locator(".hpi")).toContainText(/ice/);
  const { concerns, sources } = await saved(page, "sim-k4");
  expect(concerns).toHaveLength(1);
  expect(sources).toHaveLength(2);
});

test("closing keeps the text, and undo brings it back", async ({ page }) => {
  await describe(page, "left knee pain and swelling");
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toBeHidden();
  await expect(review(page)).toContainText("Nothing recorded yet");
  // It is still there after a look at the chart.
  const nav = page.getByRole("navigation").first();
  await nav.getByRole("link", { name: "Chart Overview" }).click();
  await expect(page).not.toHaveURL(/visit/);
  await nav.getByRole("link", { name: /Today.s Visit/ }).click();
  await page.getByRole("button", { name: /Continue your description/ }).click();
  await expect(field(page)).toHaveValue("left knee pain and swelling");
  await page.keyboard.press("Control+Enter");
  await expect(review(page).locator(".hpi")).toContainText("left knee");
  await page.getByRole("button", { name: /^Undo/ }).first().click();
  await expect(review(page)).toContainText("Nothing recorded yet");
  await page.getByRole("button", { name: /Continue your description/ }).click();
  await expect(field(page)).toHaveValue("left knee pain and swelling");
});

test("corrections survive closing, and the keyboard never loses its place", async ({ page }) => {
  await describe(page, "left knee pain and swelling, maybe some bruising. right wrist pain, sounds like gravel");
  await press(page, "Swelling");
  await sheet(page).getByRole("group", { name: "Side of the knee" }).getByRole("button", { name: "Right" }).click();
  await sheet(page).getByRole("button", { name: "Leave out", exact: true }).press("Enter");
  expect(await page.evaluate(() => document.activeElement?.closest("dialog, [role=dialog]") !== null)).toBe(true);
  await sheet(page).getByRole("button", { name: "Leave out right wrist" }).press("Enter");
  expect(await page.evaluate(() => document.activeElement?.closest("dialog, [role=dialog]") !== null)).toBe(true);
  await expect(sheet(page).getByRole("status")).toContainText(/Right knee\. \d answers? ready, 0 to check\./);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Continue your description/ }).click();
  await expect(sheet(page).getByRole("heading", { name: "Right knee" })).toBeVisible();
  await expect(sheet(page).getByRole("button", { name: "Swelling", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(sheet(page).getByRole("heading", { name: "Right wrist" })).toHaveCount(0);
});

test("corrections of one text never reach another", async ({ page }) => {
  await describe(page, "left knee pain and swelling");
  const side = (name: string) => sheet(page).getByRole("group", { name: "Side of the knee" }).getByRole("button", { name });
  await side("Right").click();
  await expect(sheet(page).getByRole("heading", { name: "Right knee" })).toBeVisible();
  await field(page).fill("left knee bruising after a fall on the stairs");
  await expect(sheet(page).getByRole("heading", { name: "Left knee" })).toBeVisible();
  // The same after a small edit is kept.
  await side("Right").click();
  await field(page).fill("left knee bruising after a fall on the stairs, tried ice");
  await expect(sheet(page).getByRole("button", { name: "Ice", exact: true })).toBeVisible();
  await expect(sheet(page).getByRole("heading", { name: "Right knee" })).toBeVisible();
});

test("a note says which body part it is about", async ({ page }) => {
  await describe(page, "left knee pain. right wrist pain, maybe some bruising");
  await expect(sheet(page).getByRole("combobox")).toHaveValue(/wrist/);
  await add(page).click();
  await expect(review(page).locator(".hpi")).toContainText(/for the right wrist: “maybe some bruising”/);
});

test("without a body part nothing can be added", async ({ page }) => {
  await describe(page, "swelling and pain since yesterday");
  await expect(sheet(page)).toContainText("Name the body part");
  await expect(add(page)).toBeDisabled();
});

test("nothing that is typed leaves the browser", async ({ page }) => {
  await describe(page, "");
  const sent: string[] = [];
  page.on("request", (r) => sent.push(`${r.url()} ${r.postData() ?? ""}`));
  await field(page).fill(ANDREW);
  await add(page).click();
  await expect(review(page).locator(".hpi")).toContainText("left knee");
  expect(sent.filter((x) => /medial|tylenol|slipping/i.test(x))).toEqual([]);
});

for (const width of [390, 320]) {
  test(`fits a phone of ${width}`, async ({ browser }) => {
    const context = await browser.newContext({ ...PHONE, viewport: { width, height: width === 320 ? 568 : 844 } });
    const page = await context.newPage();
    await describe(page, "left knee and right wrist pain after slipping on ice yesterday. maybe some bruising of the knee. Ice and Tylenol helping.");
    await page.addStyleTag({ content: "* { letter-spacing: 0.8px }" });
    await expect(add(page)).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await sheet(page).evaluate((d) => [...d.querySelectorAll("button, textarea")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth + 0.5); }).length)).toBe(0);
    await sheet(page).getByRole("button", { name: /to check$/ }).click();
    await expect(sheet(page).locator("[data-open]").first()).toBeInViewport();
    await context.close();
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`is accessible, ${colorScheme}`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme, reducedMotion: "reduce" });
    const page = await context.newPage();
    const check = async (state: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
      expect(violations.map((v) => `${state}: ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    };
    await describe(page, "");
    await check("empty");
    await field(page).fill("knee pain after a fall, right wrist too, maybe some bruising, denies numbness, ice helping, worse at night");
    await expect(sheet(page)).toContainText("to check");
    await sheet(page).getByRole("button", { name: /^Change/ }).first().click();
    await check("read");
    await context.close();
  });
}
