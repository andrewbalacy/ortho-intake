import { mkdirSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { Hand, JOURNEYS } from "./journeys";

const OUT = "test-results/intake";
const url = (id = "sim-k4") => `/simulation/visit?patient=${id}`;
const review = (page: Page) => page.locator("#visit-review");
// Not ".visit": the icon for a kind of encounter on the chart has that class too.
const workspace = (page: Page) => page.locator("[data-mode-is]");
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

// In Rooming Mode the capture modes are with the other options, under the patient's name.
async function setMode(page: Page, mode: string) {
  const patient = page.locator(".rooming-patient");
  if (!(await patient.isVisible())) return page.getByRole("button", { name: mode, exact: true }).click();
  await patient.click();
  await page.getByRole("button", { name: `${mode} Capture`, exact: true }).click();
  await page.getByRole("button", { name: "Close chart and options" }).click();
}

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
  await expect(review(page)).toContainText("Nothing recorded yet");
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
  const gaps = await review(page).locator(".review-open").allInnerTexts();
  expect(gaps[1]).toContain("numbness or tingling in the hands");
  expect(gaps[0]).toContain("prior surgery there");
  expect(knee).not.toContain("Not asked");
});

test("Eleanor: a shared injury waits for confirmation, and a correction reaches both", async ({ page }) => {
  await open(page);
  await type(page, ELEANOR.shorthand[0]);
  await page.getByRole("button", { name: "Right wrist", exact: true }).click();
  const wrist = review(page).locator(".review-concern").nth(1);
  await expect(wrist).not.toContainText("Fell");
  await expect(review(page)).toContainText("whether it is related");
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
  await expect(review(page)).toContainText("located at the lateral aspect");
  await expect(review(page)).not.toContainText(/inner side|medial/);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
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
  expect(text).toContain("Denies prior surgery on the right knee.");
  expect(text.match(/Denies/g)).toHaveLength(2); // in the HPI and in the answers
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
  await expect(review(page)).toContainText("Nothing recorded yet");
  await expect(page.getByText("Hurt my right knee playing soccer").first()).toBeVisible();
  await type(page, "r knee, twisted 12/27");
  await expect(review(page)).toContainText("Twisted it.");
  await expect(review(page)).not.toContainText("Fell");

  await page.goto(url());
  await page.reload();
  await expect(review(page)).toContainText("Reports swelling.");
  await expect(review(page)).not.toContainText("Twisted");
  await expect(workspace(page)).toHaveCount(1);
  await page.getByRole("link", { name: "Patient History" }).first().click();
  await expect(page).toHaveURL(/\/simulation\/history\?/);
  await expect(workspace(page)).toHaveCount(0);
  await page.getByRole("link", { name: "Today’s Visit" }).first().click();
  await expect(review(page)).toContainText("Reports swelling.");
});

test("changing patients in the directory never carries an answer or an open edit across", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("orthointake-layout", JSON.stringify({ directory: "open" })));
  await open(page);
  await type(page, "l knee, fell yesterday, swelling");
  await page.locator("#directory").getByRole("link", { name: "Marcus Delgado" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Marcus Delgado" })).toBeVisible();
  await expect(review(page)).toContainText("Nothing recorded yet");
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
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

// ---- HPI, differences with the chart, reset

test("the HPI can be reworded, and a later answer is pointed out instead of written over", async ({ page }) => {
  await open(page);
  await type(page, ELEANOR.shorthand[0]);
  await expect(review(page).locator(".hpi-text")).toContainText("The patient presents with left knee pain after a fall on ice on Dec 29, 2026.");
  await review(page).getByRole("button", { name: "Edit" }).click();
  const field = page.getByLabel("HPI text");
  await field.press("End");
  await field.fill("Left knee pain since a fall on ice. Uses a cane.");
  await review(page).getByRole("button", { name: "Done" }).click();
  await expect(review(page)).toContainText("Edited by staff");
  await expect(review(page).locator(".review-concern")).toContainText("Reports swelling."); // the answers did not change
  await page.reload();
  await expect(review(page).locator(".hpi-text")).toHaveText("Left knee pain since a fall on ice. Uses a cane.");
  await choose(page, "symptoms", "Stiffness");
  await expect(review(page)).toContainText("Answers changed since this was edited");
  await expect(review(page).locator(".hpi-text")).toHaveText("Left knee pain since a fall on ice. Uses a cane.");
  await review(page).getByRole("button", { name: "Use generated text" }).click();
  await expect(review(page).locator(".hpi-text")).toContainText("with swelling, stiffness and difficulty bearing weight");
});

test("Eleanor: a denied knee problem is held beside the chart, and nothing is resolved for her", async ({ page }) => {
  await open(page);
  await type(page, "l knee, fell yesterday, medial");
  await expect(page.locator(".chart-check")).toHaveCount(0);
  await choose(page, "prior", "None");
  const check = page.locator(".visit-work .chart-check");
  await expect(check).toContainText("Possible discrepancy");
  await expect(check).toContainText("Osteoarthritis of left knee");
  const answers = (await saved(page)).concerns[0].answers;
  await check.getByRole("button", { name: "Still denies" }).click();
  await expect(check).toContainText("Confirmed contradiction");
  expect((await saved(page)).concerns[0].answers).toEqual(answers);
  await expect(review(page).locator(".hpi-text")).not.toContainText("arthritis");
  await check.getByRole("button", { name: "Change answer" }).click();
  await expect(row(page, "prior")).toBeFocused();
  await choose(page, "prior", "Prior problem");
  await expect(page.locator(".chart-check")).toHaveCount(0);
});

for (const [screen, viewport] of Object.entries({ phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } }))
  for (const mode of ["Quick", "Guided"])
    test(`reset: one complaint, then the visit, each brought back by undo (${screen}, ${mode})`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page);
      await new Hand(page).run(ELEANOR);
      await setMode(page, mode);
      const before = await saved(page);
      const visit = page.locator(".visit");
      const reset = async (name: string) => {
        await page.getByRole("button", { name: "Reset", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Reset" });
        await expect(dialog).toContainText("Clears");
        expect(await dialog.innerText()).toContain("front desk’s words stay");
        await dialog.getByRole("button", { name }).click();
        await expect(dialog).toHaveCount(0);
      };
      // Opening the dialog and leaving it changes nothing.
      await page.getByRole("button", { name: "Reset", exact: true }).click();
      await page.getByRole("button", { name: "Cancel reset" }).click();
      expect(await saved(page)).toEqual(before);

      await visit.getByRole("button", { name: /^Left knee/ }).first().click();
      await reset("Reset left knee");
      const after = await saved(page);
      expect(after.concerns.find((c: { id: string }) => c.id === "c1").answers).toEqual({});
      expect(after.concerns.find((c: { id: string }) => c.id === "c2").answers.mechanism).toEqual(before.concerns[0].answers.mechanism);
      await expect(review(page).locator(".hpi-text")).toHaveText(/right wrist pain.*fall on ice/);
      await expect(review(page).locator(".hpi-text")).not.toHaveText(/medial|swelling/);
      await page.getByRole("button", { name: "Undo reset" }).click();
      expect(await saved(page)).toEqual(before);

      if (mode === "Quick" && screen === "desktop") await page.getByLabel(/shorthand/i).fill("half typed");
      await page.getByLabel("Anything else about this concern").filter({ visible: true }).fill("a draft");
      await reset("Reset entire visit");
      expect(await saved(page)).toBeNull();
      await expect(review(page)).toContainText("Nothing recorded yet");
      await expect(review(page)).toContainText("Slipped on ice");
      await expect(review(page)).toContainText("Osteoarthritis of left knee");
      await expect(page.locator(".concern")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Undo reset" })).toBeFocused();
      await page.getByRole("button", { name: "Undo reset" }).click();
      expect(await saved(page)).toEqual(before);
      await expect(page.getByRole("button", { name: "Reset", exact: true })).toBeFocused();
      await expect(page.getByLabel("Anything else about this concern")).toHaveValue("a draft");
      if (mode === "Quick" && screen === "desktop") await expect(page.getByLabel(/shorthand/i)).toHaveValue("half typed");
    });

test("a reset reaches one patient only, and leaves no typed shorthand or wording behind", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 }); // room for the directory and the HPI
  await page.addInitScript(() => localStorage.setItem("orthointake-layout", JSON.stringify({ directory: "open" })));
  await open(page, "sim-k1");
  await type(page, "r knee, twisted 12/27");
  const other = await saved(page, "sim-k1");
  await page.locator("#directory").getByRole("link", { name: "Eleanor Bennett" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Eleanor Bennett" })).toBeVisible();
  await type(page, "l knee, fell yesterday, swelling");
  await review(page).getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("HPI text").fill("Old wording");
  await page.getByLabel(/shorthand/i).fill("half typed");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.getByRole("button", { name: "Reset entire visit" }).click();
  await expect(page.getByLabel(/shorthand/i)).toHaveValue("");
  await expect(page.getByText("Old wording")).toHaveCount(0);
  await page.getByRole("button", { name: "Left knee", exact: true }).click();
  await expect(review(page).locator(".hpi-text")).toHaveText("The patient presents with a left knee concern.");
  await page.locator("#directory").getByRole("link", { name: "Marcus Delgado" }).click();
  await expect(review(page)).toContainText("Twisted it.");
  expect(await saved(page, "sim-k1")).toEqual(other);
});

// ---- On a phone

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } as object);

  test("the review is one press away, and its lines lead back", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Left knee", exact: true }).tap();
    await row(page, "mechanism").getByRole("button", { name: "Fall", exact: true }).tap();
    await page.getByRole("button", { name: /^HPI preview/ }).tap();
    const sheet = page.getByRole("dialog", { name: "HPI preview" });
    await expect(sheet).toContainText("Fell.");
    await sheet.getByRole("button", { name: "prior surgery there" }).or(sheet.getByRole("button", { name: /more$/ })).first().tap();
    if (await sheet.isVisible()) await sheet.getByRole("button", { name: "prior surgery there" }).tap();
    await expect(sheet).toBeHidden();
    await expect(row(page, "surgery")).toBeInViewport();
  });

  test("Rooming Mode keeps the patient, allergies and chart at hand, and can be left", async ({ page }) => {
    await open(page);
    const bar = page.locator(".rooming-bar");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    const notice = page.getByText("Simulated patient. Not for clinical use.");
    await expect(notice).toBeInViewport();
    await expect(page.locator(".nav-bottom")).toBeHidden();
    await new Hand(page).run(ELEANOR);
    await expect(notice).toBeInViewport({ ratio: 1 });
    await expect(bar).toBeInViewport();
    // However short a step is, the controls stay at the bottom edge.
    for (const step of ["Injury", "Treatments"]) {
      await page.locator(".rail").getByRole("button", { name: new RegExp(`^${step}`) }).tap();
      await expect.poll(() => page.locator(".rail").evaluate((el) => Math.round(innerHeight - el.getBoundingClientRect().bottom))).toBe(0);
    }
    await bar.getByRole("button", { name: /Sulfonamide/ }).tap();
    await expect(page.getByRole("dialog")).toContainText("Sulfonamide antibiotic");
    await page.keyboard.press("Escape");
    const before = await saved(page);
    await page.locator(".rooming-patient").tap();
    await expect(workspace(page)).toHaveCount(1);
    await page.getByRole("dialog").getByRole("link", { name: "Patient History" }).tap();
    await expect(page).toHaveURL(/\/simulation\/history\?/);
    await expect(workspace(page)).toHaveCount(0);
    await expect(page.locator(".nav-bottom")).toBeVisible();
    await page.locator(".nav-bottom").getByRole("link", { name: "Today’s Visit" }).tap();
    await expect(page.locator(".dock .concern")).toHaveCount(2);
    expect(await saved(page)).toEqual(before);
    await page.locator(".rooming-patient").tap();
    await page.getByRole("button", { name: "Leave Rooming Mode" }).tap();
    await expect(page.locator(".nav-bottom")).toBeVisible();
    await expect(page.getByLabel("Selected patient")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.getByRole("button", { name: "Rooming Mode" }).tap();
    await expect(page.locator(".nav-bottom")).toBeHidden();
  });

  test("text that was not recorded yet survives a look at the chart, and goes to no other concern", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Low back", exact: true }).tap();
    const note = page.getByLabel("Anything else about this concern");
    await note.fill("back draft");
    await page.locator(".rooming-patient").tap();
    await expect(workspace(page)).toHaveCount(1);
    await page.getByRole("dialog").getByRole("link", { name: "Chart Overview" }).tap();
    await expect(page).toHaveURL(/\/simulation\?/);
    await expect(workspace(page)).toHaveCount(0);
    await page.locator(".nav-bottom").getByRole("link", { name: "Today’s Visit" }).tap();
    await expect(note).toHaveValue("back draft");
    await page.getByRole("button", { name: "Undo", exact: true }).tap();
    await page.getByRole("button", { name: "Neck", exact: true }).tap();
    await expect(note).toHaveValue("");
  });

  test("allergy status is never cut short on the smallest screen", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    for (const id of ["sim-n1", "sim-k1", "sim-w4", "sim-w2"]) {
      await open(page, id);
      const cut = await page.locator(".rooming-allergies :is(b, small)").evaluateAll((all) => all.filter((x) => x.scrollHeight > x.clientHeight + 2 || x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent));
      expect(cut, id).toEqual([]);
    }
  });

  for (const width of [320, 390])
    test(`nothing is wider than a ${width} pixel screen, and every control is big enough`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page);
      await new Hand(page).run(ELEANOR);
      for (const mode of ["Guided", "Quick"]) {
        await setMode(page, mode);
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
      await setMode(page, "Guided");
      await check("guided");
      await page.locator(".concern-add").click();
      await page.getByRole("button", { name: "Hip", exact: true }).click();
      await check("choosing");
      await page.getByRole("button", { name: /^(Cancel|Close)$/ }).or(page.locator(".visit").getByRole("button", { name: "Left", exact: true })).first().click();
      await setMode(page, "Quick");
      await page.locator(".visit").getByRole("button", { name: /^Left knee/ }).first().click();
      const question = await new Hand(page).question("prior");
      await question.getByRole("button", { name: "None" }).click();
      await expect(page.locator(".visit-work .chart-check")).toBeVisible();
      await check("discrepancy");
      if (screen === "phone") {
        await page.getByRole("button", { name: /^HPI preview/ }).click();
        await check("HPI");
        await page.getByRole("dialog").getByRole("button", { name: "Edit" }).click();
        await check("HPI edit");
        await page.keyboard.press("Escape");
        await page.locator(".rooming-patient").click();
        await check("chart");
        await page.keyboard.press("Escape");
      }
      await page.getByRole("button", { name: "Reset", exact: true }).click();
      await check("reset");
    });
