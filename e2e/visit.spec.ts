import { mkdirSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { Hand, JOURNEYS } from "./journeys";

const OUT = "test-results/intake";
const url = (id = "sim-k4") => `/simulation/visit?patient=${id}`;
const review = (page: Page) => page.locator("#visit-review");
const saved = (page: Page, id = "sim-k4") =>
  page.evaluate((key) => JSON.parse(sessionStorage.getItem(key) ?? "null"), `orthointake-visit:${id}`);
const row = (page: Page, id: string) => page.locator(`#q-${id}`);
const choose = (page: Page, id: string, name: string) =>
  row(page, id).getByRole("button", { name, exact: true }).click();
const ELEANOR = JOURNEYS[0];

async function open(page: Page, id?: string) {
  await page.goto(url(id));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}
async function type(page: Page, line: string) {
  await page.getByLabel(/shorthand/i).fill(line);
  await page.keyboard.press("Enter");
}

test.beforeEach(async () => {
  await fetch("http://localhost:4010/__control", { method: "POST", body: "{}" });
});

// ---- Whole visits, counted

for (const [screen, viewport] of Object.entries({
  phone: { width: 390, height: 844 },
  desktop: { width: 1440, height: 900 },
}))
  test.describe(`journeys on a ${screen}`, () => {
    test.use({ viewport, isMobile: screen === "phone", hasTouch: screen === "phone", reducedMotion: "reduce" } as object);
    for (const journey of JOURNEYS)
      test(`${journey.id}: ${journey.kind}`, async ({ page }) => {
        await open(page, journey.id);
        expect(await saved(page, journey.id)).toBeNull(); // nothing is filled in beforehand
        const hand = new Hand(page);
        const from = Date.now();
        await hand.run(journey);
        const observedMs = Date.now() - from;
        const text = (await review(page).textContent()) ?? "";
        for (const line of journey.expected) expect(text).toContain(line);
        mkdirSync(OUT, { recursive: true });
        writeFileSync(
          `${OUT}/${screen}-${journey.id}.json`,
          JSON.stringify({ id: journey.id, kind: journey.kind, screen, ...hand.count, observedMs }),
        );
      });
  });

for (const journey of JOURNEYS.filter((j) => j.shorthand.length))
  test(`${journey.id} typed as shorthand gives the same review`, async ({ page }) => {
    await open(page, journey.id);
    for (const line of journey.shorthand) await type(page, line);
    const text = (await review(page).textContent()) ?? "";
    for (const line of journey.expected) expect(text).toContain(line);
  });

// ---- Eleanor Bennett, step by step

test("Eleanor: the chart and the front desk stay apart from what is confirmed", async ({ page }) => {
  await open(page);
  await expect(page.getByLabel("Selected patient")).toContainText("Sulfonamide antibiotic");
  // Her arthritis is on file and her reason for coming is known, yet nothing is recorded.
  await expect(review(page)).toContainText("Nothing collected yet");
  await expect(review(page)).toContainText("Front desk, not confirmed");
  await expect(review(page)).toContainText("On file, not from today");
  await expect(review(page)).toContainText("Osteoarthritis of left knee");
  await expect(page.locator(".concern")).toHaveCount(0);

  await new Hand(page).run(ELEANOR);
  const [knee, wrist] = await review(page).locator(".review-concern").allInnerTexts();
  expect(knee).toContain("Primary");
  // The wrist has the fall and the care, and only what was asked about it.
  expect(wrist).toContain("Shared with left knee");
  expect(wrist).not.toMatch(/swelling|either leg/);
  expect(wrist).toContain("numbness or tingling in the hands"); // under Not asked
  expect(knee).toContain("surgery there");
});

test("Eleanor: a shared injury waits for confirmation, and a correction reaches both", async ({ page }) => {
  await open(page);
  await type(page, ELEANOR.shorthand[0]);
  await page.getByRole("button", { name: "Right wrist", exact: true }).click();
  const wrist = review(page).locator(".review-concern").nth(1);
  await expect(wrist).not.toContainText("Fell");
  await expect(wrist).toContainText("whether it is related");
  await page.getByRole("button", { name: "Same fall", exact: true }).click();
  await expect(wrist).toContainText("Injury date Dec 29, 2026.");
  await expect(wrist).not.toContainText("Tylenol");
  await page.getByRole("button", { name: "Change for both" }).click();
  await row(page, "injury-date").getByRole("button", { name: /^Mon / }).click();
  await expect(review(page).getByText("Injury date Dec 28, 2026.")).toHaveCount(2);
});

// ---- Correcting, skipping, switching

test("every line of the review leads back to its answer, which can be corrected and undone", async ({ page }) => {
  await open(page);
  await type(page, "l knee, fell yesterday, medial");
  await review(page).getByRole("button", { name: /Pain: inner side/ }).click();
  await expect(row(page, "spots")).toBeFocused();
  await choose(page, "spots", "Inner side");
  await choose(page, "spots", "Outer side");
  await expect(review(page)).toContainText("Pain: outer side.");
  await expect(review(page)).not.toContainText("inner side");
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(review(page)).toContainText("Pain: inner side.");
  await review(page).getByRole("button", { name: "Show how it was entered" }).click();
  await expect(review(page)).toContainText("Typed: “");
});

test("the place can be corrected without losing the answers", async ({ page }) => {
  await open(page);
  await type(page, "l knee, fell yesterday, swelling");
  await page.getByRole("button", { name: "Change left knee" }).click();
  await page.locator(".visit-work").getByRole("button", { name: "Right", exact: true }).first().click();
  await expect(review(page)).toContainText("Right knee");
  await expect(review(page)).toContainText("Reports swelling.");
});

test("skipped questions stay open, never become a no, and block nothing", async ({ page }) => {
  await open(page, "sim-k1");
  await page.getByRole("button", { name: "Right knee", exact: true }).click();
  await choose(page, "surgery", "None"); // straight to the end
  const text = await review(page).innerText();
  expect(text).toContain("Denies surgery on the right knee.");
  expect(text.match(/Denies/g)).toHaveLength(1);
  await review(page).getByRole("button", { name: / more$/ }).click();
  for (const topic of ["what happened", "where it hurts", "what was tried"])
    await expect(review(page).getByRole("button", { name: topic })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("switching capture modes changes nothing that was collected", async ({ page }) => {
  await open(page);
  await new Hand(page).run(ELEANOR);
  const before = await saved(page);
  const text = await review(page).innerText();
  for (const mode of ["Guided", "Quick", "Guided"]) {
    await page.getByRole("button", { name: mode, exact: true }).click();
    expect(await saved(page)).toEqual(before);
    expect(await review(page).innerText()).toBe(text);
  }
  // An answer given in one mode is the same answer in the other.
  await page.locator(".path").getByRole("button", { name: /^Symptoms/ }).click();
  await choose(page, "symptoms", "Weakness");
  await page.getByRole("button", { name: "Quick", exact: true }).click();
  await expect(row(page, "symptoms").getByRole("button", { name: "Weakness" })).toHaveAttribute("aria-pressed", "true");
});

test("Guided Capture shows the wording, what was not asked, and the six steps in order", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Guided", exact: true }).click();
  await page.getByRole("button", { name: "Left knee", exact: true }).click();
  await expect(page.getByText("What happened? Was there an injury", { exact: false })).toBeVisible();
  await expect(row(page, "mechanism").getByText("Not asked")).toBeVisible();
  await expect(page.locator(".path button")).toHaveCount(6);
  await choose(page, "mechanism", "No injury"); // settles the step, so the next one comes up
  await expect(page.getByText("When did you first notice it?", { exact: false })).toBeVisible();
  await expect(row(page, "mechanism")).toBeHidden();
});

test("each patient has their own visit, which survives a reload and a look at the chart", async ({ page }) => {
  await open(page);
  await type(page, "l knee, fell yesterday, swelling");
  await page.goto(url("sim-k1"));
  await expect(review(page)).toContainText("Nothing collected yet");
  await expect(page.getByText("Hurt my right knee playing soccer").first()).toBeVisible();
  await type(page, "r knee, twisted 12/27");
  await expect(review(page)).toContainText("Twisted it.");
  await expect(review(page)).not.toContainText("Fell");

  await page.goto(url());
  await page.reload();
  await expect(review(page)).toContainText("Reports swelling.");
  await expect(review(page)).not.toContainText("Twisted");
  await page.getByRole("link", { name: "Patient History" }).first().click();
  await expect(page.locator(".visit")).toHaveCount(0);
  await page.getByRole("link", { name: "Today’s Visit" }).first().click();
  await expect(review(page)).toContainText("Reports swelling.");
});

test("changing patients in the directory never carries an answer or an open edit across", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("orthointake-layout", JSON.stringify({ directory: "open" })));
  await open(page);
  await type(page, "l knee, fell yesterday, swelling");
  await page.locator("#directory").getByRole("link", { name: "Marcus Delgado" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Marcus Delgado" })).toBeVisible();
  await expect(review(page)).toContainText("Nothing collected yet");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await page.locator("#directory").getByRole("link", { name: "Eleanor Bennett" }).click();
  await expect(review(page)).toContainText("Reports swelling.");
});

test("a front desk side that differs is shown beside the patient's own", async ({ page }) => {
  await open(page, "sim-s4");
  await type(page, "r shoulder");
  await expect(review(page).locator(".review-flag")).toContainText(/left/i);
  await expect(review(page)).toContainText("“Left shoulder pain”");
});

test("what shorthand does not know is kept word for word", async ({ page }) => {
  await open(page);
  await type(page, "l knee, fell yesterday, neighbor lent her crutches");
  await expect(review(page)).toContainText("Note: “neighbor lent her crutches”");
});

test("a visit can be entered with the keyboard alone", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Left knee", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(row(page, "mechanism")).toBeFocused();
  await page.keyboard.press("1"); // Fall
  await expect(row(page, "injury-date")).toBeFocused();
  await page.keyboard.press("2"); // Yesterday
  await expect(row(page, "spots")).toBeFocused();
  await page.keyboard.press("2"); // Inner side
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("1"); // Swelling
  await expect(review(page)).toContainText("Reports swelling.");
  await expect(review(page)).toContainText("Injury date Dec 29, 2026.");
});

test("the chart's own pages are unchanged by a visit", async ({ page }) => {
  await page.goto("/simulation?patient=sim-k4");
  const before = await page.getByRole("main").innerText();
  await open(page);
  await type(page, ELEANOR.shorthand[0]);
  await page.goto("/simulation?patient=sim-k4");
  expect(await page.getByRole("main").innerText()).toBe(before);
});

test("nothing that is collected leaves the browser", async ({ page }) => {
  const sent: string[] = [];
  await open(page);
  await page.waitForLoadState("networkidle");
  page.on("request", (r) => sent.push(`${r.method()} ${r.url()} ${r.postData() ?? ""}`));
  await type(page, "l knee, fell yesterday, zebra crossing");
  await page.waitForTimeout(300);
  expect(sent.filter((r) => !r.startsWith("GET") || /zebra|fell/i.test(r))).toEqual([]);
});

// ---- On a phone

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } as object);

  test("the review is one press away, and its lines lead back", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Left knee", exact: true }).tap();
    await row(page, "mechanism").getByRole("button", { name: "Fall", exact: true }).tap();
    await page.getByRole("button", { name: "Review", exact: true }).tap();
    const sheet = page.getByRole("dialog", { name: "Review" });
    await expect(sheet).toContainText("Fell.");
    await sheet.getByRole("button", { name: "surgery there" }).or(sheet.getByRole("button", { name: /more$/ })).first().tap();
    if (await sheet.isVisible()) await sheet.getByRole("button", { name: "surgery there" }).tap();
    await expect(sheet).toBeHidden();
    await expect(row(page, "surgery")).toBeInViewport();
  });

  for (const width of [320, 390])
    test(`nothing is wider than a ${width} pixel screen, and every control is big enough`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page);
      await new Hand(page).run(ELEANOR);
      for (const mode of ["Guided", "Quick"]) {
        await page.getByRole("button", { name: mode, exact: true }).tap();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        const small = await page.locator(".visit :is(button, input, select):visible").evaluateAll((all) =>
          all
            .map((el) => ({ name: el.getAttribute("aria-label") ?? el.textContent, h: el.getBoundingClientRect().height }))
            .filter((x) => x.h < 40 && !/^More answers/.test(x.name ?? "")),
        );
        expect(small.map((x) => `${x.name} ${x.h}`)).toEqual([]);
      }
    });
});

// ---- Automated accessibility rules, with the visit under way

for (const [screen, viewport] of Object.entries({ desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 2400 } }))
  for (const colorScheme of ["light", "dark"] as const)
    test(`a visit under way passes the accessibility rules: ${screen}, ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await open(page);
      const check = async (state: string) => {
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
          .analyze();
        expect(violations.map((v) => `${state}: ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
      };
      await new Hand(page).run({ ...ELEANOR, concerns: [ELEANOR.concerns[0]] });
      await check("quick");
      await page.getByRole("button", { name: "Right wrist", exact: true }).click();
      await check("relation");
      await page.getByRole("button", { name: "Same fall, same care so far" }).click();
      await page.getByRole("button", { name: "Guided", exact: true }).click();
      await check("guided");
      await page.locator(".concern-add").click();
      await page.getByRole("button", { name: "Hip", exact: true }).click();
      await check("choosing");
    });
