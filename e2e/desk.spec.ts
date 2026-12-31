import { mkdirSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const OUT = "test-results/desk";
const DESK = "/simulation/front-desk";
const VISIT = "/simulation/visit";
const summary = (page: Page) => page.getByRole("region", { name: /^(From the front desk|Registration)$/ });
const hpi = (page: Page) => page.locator("#visit-review");
const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) ?? "null"), key);
const role = (page: Page, name: string) => page.getByRole("navigation", { name: "Demonstration role" }).getByRole("link", { name });

async function start(page: Page, id = "sim-k4") {
  await page.goto(`${DESK}?patient=${id}`);
  await expect(page.getByRole("heading", { name: "Where does it hurt?" })).toBeVisible();
}
// "Knee>Left" is a place and its side, "~text" is typed, and anything else is a button.
const target = (page: Page, press: string) => {
  const [part, side] = press.split(">");
  const card = page.locator(".desk-card");
  return side
    ? card.getByRole("group", { name: part, exact: true }).getByRole("button", { name: side, exact: true })
    : card.getByRole("button", { name: new RegExp(`^${press}`) }).first();
};
async function register(page: Page, presses: string[]) {
  const count = { presses: 0, scrolls: 0, characters: 0, screens: 1 };
  let title = "";
  for (const press of presses) {
    if (press.startsWith("~")) {
      await page.getByLabel("Provider’s name. Optional").fill(press.slice(1));
      count.characters += press.length - 1;
      continue;
    }
    const button = target(page, press);
    await expect(button).toBeVisible();
    const free = await button.evaluate((el) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    });
    if (!free) count.scrolls++;
    await button.click();
    count.presses++;
    const now = await page.locator(".desk-card h2").innerText();
    if (title && now !== title) count.screens++;
    title = now;
  }
  return count;
}
const FALL = ["Knee>Left", "Wrist>Right", "Continue", "Yes", "Fall", "Yesterday", "Yes", "Urgent care", "Continue", "Unsure", "Complete pre-intake"];
const toVisit = async (page: Page) => {
  await page.getByRole("link", { name: "See it as the medical assistant" }).click();
  await expect(page.getByRole("heading", { name: "From the front desk" })).toBeVisible();
};
const verify = (page: Page) => page.getByRole("button", { name: "Verify and begin rooming" }).click();
const correct = (page: Page, line: RegExp) => summary(page).getByRole("listitem").filter({ hasText: line }).getByRole("button", { name: /^(Edit|Answer)/ }).first().click();

test.beforeEach(async () => {
  await fetch("http://localhost:4010/__control", { method: "POST", body: "{}" });
});

// ---- The eight presentations, from the first press to rooming

const PRESENTATIONS: Array<[name: string, id: string, presses: string[], summary: RegExp, hpi: RegExp]> = [
  ["fall, two places", "sim-k4", FALL, /Left knee and right wrist.*From the same incident.*Fall on ice.*Happened yesterday.*urgent care.*providers: unsure/, /left knee concern.*right wrist concern.*after a fall on ice on Dec 29, 2026/],
  ["new knee pain, no injury", "sim-k2", ["Knee>Right", "Continue", "No known injury", "Within the past week", "No", "No", "Complete pre-intake"], /Right knee.*New symptoms, no known injury/, /no known injury/],
  ["long-term low back", "sim-l3", ["Low back>Select", "Continue", "No known injury", "Ongoing or long-term", "No", "No", "Complete pre-intake"], /Low back.*Ongoing or long-term/, /ongoing or long-term/],
  ["jammed finger", "sim-w3", ["Fingers>Right", "Continue", "Jammed finger", "Yesterday", "No", "No", "A parent or guardian", "Complete pre-intake"], /Right finger.*Jammed finger/, /right finger concern after a jamming injury/],
  ["wrist, already evaluated", "sim-w1", ["Wrist>Right", "Continue", "Fall", "Within the past week", "Yes", "Emergency room", "Within the past week", "No", "Follow-up appointment", "Complete pre-intake"], /Right wrist.*emergency room, within the past week.*Follow-up/, /evaluation at an emergency room within the past week/],
  ["after surgery", "sim-k5", ["Knee>Left", "Continue", "No known injury", "Within the past week", "After a surgery", "No", "Yes", "Continue", "Complete pre-intake"], /Left knee.*Concern after a surgery/, /left knee concern after surgery/],
  ["established patient", "sim-h2", ["Hip>Right", "Continue", "No known injury", "Longer than a week", "Follow-up appointment", "No", "Yes", "~Dr. Hale", "Continue", "Complete pre-intake"], /Right hip.*Established patient, Dr. Hale/, /right hip concern/],
  ["uncertain and incomplete", "sim-n1", ["Neck>Select", "Continue", "Unsure", "Unsure", "Skip", "Unsure", "Complete pre-intake"], /What happened: unsure.*When it started: unsure.*Previous evaluation: not asked/, /neck concern/],
];
for (const [screen, viewport] of Object.entries({ workstation: { width: 1366, height: 768 }, phone: { width: 390, height: 844 } }))
  test.describe(`pre-intake on a ${screen}`, () => {
    test.use({ viewport, isMobile: screen === "phone", hasTouch: screen === "phone", reducedMotion: "reduce" } as object);
    for (const [name, id, presses, lines, text] of PRESENTATIONS)
      test(`${name}: reaches rooming unverified, then as answers`, async ({ page }) => {
        await start(page, id);
        const count = await register(page, presses);
        await toVisit(page);
        const body = (await summary(page).innerText()).replace(/\s+/g, " ");
        expect(body).toMatch(lines);
        expect(body.replace(/“.*?”/g, "")).not.toMatch(/pain|hurt/i); // only the patient may say so
        expect(body).toContain("Not verified");
        expect(await stored(page, `orthointake-visit:${id}`)).toBeNull();
        await expect(hpi(page)).toContainText("Nothing recorded yet");
        await verify(page);
        await expect(summary(page)).toContainText("Registration verified");
        const written = (await hpi(page).locator(".hpi-text").textContent()) ?? "";
        expect(written).toMatch(text);
        if (!presses.includes("No")) expect(written).not.toMatch(/denies/i);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        mkdirSync(OUT, { recursive: true });
        writeFileSync(`${OUT}/${screen}-${id}.json`, JSON.stringify({ name, screen, ...count }));
      });
  });

// ---- The front desk

test("answers by keyboard, goes back, undoes, and resets with a way back", async ({ page }) => {
  await start(page);
  await register(page, ["Knee>Left", "Continue"]);
  await page.keyboard.press("1");
  await expect(page.getByRole("heading", { name: "When did it happen?" })).toBeFocused();
  await page.keyboard.press("2");
  const progress = page.getByRole("region", { name: "Registration" });
  await expect(progress).toContainText("Happened yesterday (Dec 29)");
  await progress.getByRole("button", { name: /What happened/ }).click();
  await register(page, ["No known injury"]);
  await expect(progress).toContainText("New symptoms, no known injury");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(progress).toContainText("Fall");
  await page.getByLabel(/^Reason for the visit/).fill("Fell 3 times");
  await expect(page.getByRole("heading", { name: /What happened|Have you already/ })).toBeVisible(); // a digit in a field is only text

  await page.getByRole("button", { name: "Reset pre-intake" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset pre-intake" }).click();
  await expect(page.getByRole("heading", { name: "Where does it hurt?" })).toBeVisible();
  await expect(progress).not.toContainText("Left knee");
  await expect(page.getByLabel(/^Reason for the visit/)).toHaveValue("Slipped on ice, left knee and right wrist hurt");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(progress).toContainText("Left knee");
  await expect(page.getByLabel(/^Reason for the visit/)).toHaveValue("Fell 3 times");
});

test("complaints are chips that can be removed, without a limit on how many", async ({ page }) => {
  await start(page);
  await register(page, ["Knee>Left", "Shoulder>Unsure", "Ankle>Both", "Low back>Select"]);
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await register(page, ["Forearm>Right"]);
  const chips = page.getByRole("list", { name: "Selected complaints" });
  await expect(chips.getByRole("button")).toHaveText([/Left knee/, /Shoulder, side unsure/, /Both ankles/, /Low back/, /Right forearm/]);
  await chips.getByRole("button", { name: /Both ankles/ }).click();
  await expect(chips.getByRole("button")).toHaveCount(4);
  await register(page, ["Continue"]);
  await expect(page.getByRole("heading", { name: "Did one incident cause all of these?" })).toBeVisible();
});

test("asks about separate problems one by one", async ({ page }) => {
  await start(page, "sim-e1");
  await register(page, ["Elbow>Right", "Foot>Left", "Continue", "No"]);
  await expect(page.getByRole("heading", { name: "What happened to the right elbow?" })).toBeVisible();
  await register(page, ["No known injury", "Longer than a week"]);
  await expect(page.getByRole("heading", { name: "What happened to the left foot?" })).toBeVisible();
  await register(page, ["Direct impact", "Yesterday", "Yes", "Another clinic", "Continue", "No", "Complete pre-intake"]);
  await toVisit(page);
  await expect(summary(page)).toContainText("Separate problems");
  await expect(summary(page)).toContainText("for which problem not recorded");
  await verify(page);
  await expect(hpi(page)).toContainText("Reported as a separate problem.");
  await expect(summary(page).getByRole("button", { name: "previous evaluation" })).toBeVisible();
});

test("can be completed early, and reopened until rooming uses it", async ({ page }) => {
  await start(page);
  await expect(page.getByRole("button", { name: "Complete pre-intake" })).toBeDisabled();
  await register(page, ["Knee>Left"]);
  await page.getByRole("button", { name: "Complete pre-intake" }).click();
  await page.getByRole("button", { name: "Reopen" }).click();
  await register(page, ["Continue", "Fall"]);
  await page.getByRole("button", { name: "Complete pre-intake" }).click();
  await toVisit(page);
  await role(page, "Front Desk").click();
  await expect(page.getByRole("button", { name: "Reopen" })).toBeVisible(); // looking is not using
  await role(page, "Medical Assistant").click();
  await verify(page);
  await role(page, "Front Desk").click();
  await expect(page.getByText(/so it is locked/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Reopen" })).toHaveCount(0);
});

test("a worry reaches rooming at once, and no discard or reset clears it", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Get clinical staff" }).click();
  await expect(page.getByRole("dialog")).toContainText("This screen does not alert anyone.");
  await page.getByLabel("What did you see or hear? Optional").fill("Looks pale");
  await page.getByRole("button", { name: "Add note for clinical staff" }).click();
  const staff = page.getByRole("region", { name: "For qualified clinical staff" });
  await role(page, "Medical Assistant").click(); // the pre-intake is not even finished
  await expect(staff).toContainText("Looks pale");
  await role(page, "Front Desk").click();
  await register(page, FALL);
  await toVisit(page);
  await page.getByRole("button", { name: "Discard and start fresh" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Discard registration" }).click();
  await expect(staff).toContainText("Looks pale");
  await staff.getByRole("button", { name: "Told the provider" }).click();
  await expect(staff).toContainText("Provider told");
  await page.reload();
  await expect(staff).toContainText("Provider told");
});

// ---- Rooming

test("one line is corrected, one answered, and the front desk's entry stays as it was", async ({ page }) => {
  await start(page);
  await register(page, FALL);
  const entry = (await stored(page, "orthointake-desk:sim-k4")).entry;
  await toVisit(page);
  await correct(page, /Left knee and right wrist/);
  await summary(page).getByRole("group", { name: "Knee", exact: true }).getByRole("button", { name: "Right" }).click();
  await expect(summary(page)).toContainText("Corrected. Front desk: Left knee and right wrist");
  await page.getByRole("button", { name: "Done" }).click();
  await correct(page, /providers: unsure/);
  await summary(page).getByRole("button", { name: "Established", exact: true }).click();
  await page.getByLabel("Provider’s name. Optional").fill("Dr. Hale");
  await expect(hpi(page)).toContainText("Nothing recorded yet");
  await verify(page);
  await expect(page.locator(".concern-name")).toHaveText([/Right knee/, /Right wrist/]);
  await expect(summary(page)).toContainText("Established with Dr. Hale");
  await expect(hpi(page)).not.toContainText("Hale");
  await summary(page).getByRole("button", { name: /^Show/ }).click();
  await expect(summary(page)).toContainText("Left knee and right wrist");
  await expect(summary(page)).toContainText("Not marked as read back to anyone");
  expect((await stored(page, "orthointake-desk:sim-k4")).entry).toEqual(entry);
});

test("undo, a complaint reset, a visit reset and a discard all leave a way back", async ({ page }) => {
  await start(page);
  await register(page, FALL);
  const entry = (await stored(page, "orthointake-desk:sim-k4")).entry;
  await toVisit(page);
  const undo = page.locator(".visit").getByRole("button", { name: "Undo", exact: true }).first();
  const reset = async (name: string) => {
    await page.locator(".visit-stage").getByRole("button", { name: "Reset", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name }).click();
  };
  await verify(page);
  await undo.click();
  await expect(summary(page)).toContainText("Not verified");
  await expect(page.locator(".concern")).toHaveCount(0);

  await verify(page);
  await reset("Reset left knee");
  await expect(hpi(page)).toContainText("after a fall on ice"); // the wrist still counts on it
  await page.getByRole("button", { name: "Undo reset" }).click();

  await reset("Reset entire visit");
  await expect(summary(page)).toContainText("Not verified");
  await expect(hpi(page)).toContainText("Nothing recorded yet");
  await undo.click();
  await expect(summary(page)).toContainText("Registration verified");

  await reset("Reset entire visit");
  await page.getByRole("button", { name: "Discard and start fresh" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Discard registration" }).click();
  await expect(summary(page)).toContainText("Registration not used");
  await expect(page.getByRole("heading", { name: "What bothers them most?" })).toBeVisible();
  await page.getByRole("button", { name: "Undo discard" }).click();
  await expect(summary(page)).toContainText("Not verified");
  await expect(page.getByLabel("Selected patient")).toContainText("Sulfonamide antibiotic");
  expect((await stored(page, "orthointake-desk:sim-k4")).entry).toEqual(entry);
});

test("a complaint can be added or removed before verifying", async ({ page }) => {
  await start(page);
  await register(page, FALL);
  await toVisit(page);
  await page.getByRole("button", { name: "Add or remove complaints" }).click();
  const place = (name: string) => summary(page).getByRole("group", { name, exact: true });
  await place("Wrist").getByRole("button", { name: "Right" }).click();
  await place("Elbow").getByRole("button", { name: "Right" }).click();
  await expect(summary(page)).toContainText("Right elbow");
  await expect(summary(page).locator(".registration-facts").first()).not.toContainText("From the same incident");
  await verify(page);
  await page.getByRole("button", { name: "Right elbow", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Is the right elbow related/ })).toBeVisible();
});

test("rooming never waits for the front desk", async ({ page }) => {
  await page.goto(`${VISIT}?patient=sim-k4`);
  await page.getByRole("button", { name: /^Begin rooming/ }).click();
  await expect(page.getByRole("button", { name: "Knee", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Knee", exact: true }).click();
  await page.getByRole("button", { name: "Left", exact: true }).click();
  await page.locator("#q-mechanism").getByRole("button", { name: "Twist", exact: true }).click();
  // The pre-intake is finished later. It stands folded, and verifying it replaces nothing.
  await role(page, "Front Desk").click();
  await register(page, FALL);
  await page.getByRole("link", { name: "See it as the medical assistant" }).click();
  await expect(summary(page)).toContainText("Registration not verified");
  await expect(page.locator("#q-mechanism").getByRole("button", { name: "Twist" })).toHaveAttribute("aria-pressed", "true");
  await summary(page).getByRole("button", { name: /^Show/ }).click();
  await verify(page);
  await expect(page.locator(".concern-name")).toHaveText([/Left knee/, /Right wrist/]);
  await expect(hpi(page)).toContainText("after a twisting injury");
});

test("a finished pre-intake can be left unverified, and says so", async ({ page }) => {
  await start(page);
  await register(page, FALL);
  await toVisit(page);
  await page.getByRole("button", { name: "Begin rooming without verifying" }).click();
  await expect(summary(page)).toContainText("Registration not verified");
  await expect(page.getByRole("heading", { name: "What bothers them most?" })).toBeVisible();
  await expect(hpi(page)).toContainText("Nothing recorded yet");
});

test("a wrong place is replaced without losing what happened there", async ({ page }) => {
  await start(page);
  await register(page, ["Wrist>Right", "Continue", "Fall", "Yesterday", "Yes", "Urgent care", "Continue", "No", "Complete pre-intake"]);
  await toVisit(page);
  await page.getByRole("button", { name: "Add or remove complaints" }).click();
  const pick = (part: string) => summary(page).getByRole("group", { name: part, exact: true }).getByRole("button", { name: "Right", exact: true }).click();
  await pick("Wrist");
  await expect(summary(page)).toContainText("Fall");
  await expect(page.getByRole("button", { name: "Verify and begin rooming" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Begin rooming without verifying" })).toBeVisible();
  await pick("Hand");
  await expect(summary(page)).toContainText("Corrected. Front desk: Right wrist");
  await correct(page, /urgent care/);
  await summary(page).getByRole("group", { name: "When it was evaluated" }).getByRole("button", { name: "Today" }).click();
  await verify(page);
  await expect(hpi(page)).toContainText("right hand concern after a fall on ice on Dec 29, 2026. Reports evaluation at an urgent care clinic on Dec 30, 2026.");
});

test("what differs from rooming's own answer is listed, and leads to the question", async ({ page }) => {
  await start(page);
  await register(page, ["Knee>Left", "Continue", "Fall", "Yesterday", "No", "No", "Complete pre-intake"]);
  await toVisit(page);
  await page.getByRole("button", { name: "Begin rooming without verifying" }).click();
  await page.getByRole("button", { name: /^(Left )?Knee/ }).first().click();
  await page.getByRole("button", { name: "Left", exact: true }).first().click();
  await page.getByRole("button", { name: /^Twist/ }).first().click();
  await summary(page).getByRole("button", { name: "Show registration" }).click();
  await verify(page);
  await expect(hpi(page)).toContainText(/twist/);
  await expect(hpi(page)).not.toContainText(/fall|Dec 29/);
  const line = summary(page).getByRole("button", { name: /registration says “Fall/ });
  await line.click();
  await expect(line).toHaveCount(0);
});

test("same incident, answered from another line, is marked as asked in rooming", async ({ page }) => {
  await start(page);
  await register(page, ["Wrist>Right", "Knee>Left", "Continue", "Unsure", "Fall", "Yesterday", "No", "No", "Complete pre-intake"]);
  await toVisit(page);
  await correct(page, /Fall on ice, for which problem/);
  await summary(page).getByRole("group", { name: "Same incident" }).getByRole("button", { name: "Same incident" }).click();
  const line = (text: RegExp) => summary(page).locator(".registration-facts > li").filter({ hasText: text });
  await expect(line(/From the same incident/)).toHaveAttribute("data-status", "asked");
  await expect(line(/^Fall/)).toHaveAttribute("data-status", "unverified");
  await verify(page);
  await summary(page).getByRole("button", { name: "Show registration" }).click();
  await expect(line(/From the same incident/)).toHaveAttribute("data-status", "asked");
  await expect(line(/^Fall/)).toHaveCount(0); // verified as registered, so not listed as changed
});

test("a key that is held down answers one question, not all of them", async ({ page }) => {
  await start(page);
  await register(page, ["Knee>Left", "Continue"]);
  for (let i = 0; i < 5; i++) await page.keyboard.down("2"); // repeats after the first
  await page.keyboard.up("2");
  await expect(page.getByRole("heading", { name: "When did it happen?" })).toBeVisible();
});

test("no patient sees another's pre-intake, and the front desk is shown none of the chart", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("orthointake-layout", JSON.stringify({ directory: "open" })));
  await start(page);
  await register(page, FALL);
  await page.locator("#directory").getByRole("link", { name: "Marcus Delgado" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Marcus Delgado");
  await expect(page.getByRole("heading", { name: "Where does it hurt?" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Left knee");
  await role(page, "Medical Assistant").click();
  await expect(page.getByRole("button", { name: /^Begin rooming/ })).toBeVisible();
  await page.goto(`${VISIT}?patient=sim-k4`);
  await expect(summary(page)).toContainText("Left knee and right wrist");
  const html = await (await page.goto(`${DESK}?patient=sim-k4`))!.text();
  await expect(page.getByText(/^Pre-intake complete/)).toBeVisible();
  expect(html).toContain("Eleanor Bennett");
  expect(html).not.toMatch(/Osteoarthritis|Sulfonamide/);
  await expect(page.locator("main")).not.toContainText("Sulfonamide");
});

// ---- Every screen, both modes

for (const [screen, viewport] of Object.entries({ desktop: { width: 1366, height: 900 }, phone: { width: 390, height: 2400 } }))
  for (const colorScheme of ["light", "dark"] as const)
    test.describe(`${screen}, ${colorScheme}`, () => {
      test.use({ viewport, colorScheme, reducedMotion: "reduce" } as object);
      test("every state passes the accessibility rules, and nothing is too wide or too small", async ({ page }) => {
        const check = async (state: string) => {
          const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
          expect(violations.map((v) => `${state}, ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
          const found = await page.evaluate(() => ({
            wide: document.documentElement.scrollWidth - innerWidth,
            small: innerWidth > 700 ? [] : [...document.querySelectorAll<HTMLElement>(":is(.desk, .registration, .staff-items) :is(button, a, input)")]
              .filter((el) => el.offsetParent && el.getBoundingClientRect().height < 40)
              .map((el) => el.textContent),
          }));
          expect({ state, ...found }).toEqual({ state, wide: 0, small: [] });
        };
        await start(page, "sim-c2");
        await register(page, ["Wrist>Left", "Knee>Unsure"]);
        await check("places");
        await register(page, ["Continue", "Yes"]);
        await check("tiles");
        await register(page, ["Fall", "Yesterday", "Yes", "Urgent care"]);
        await check("details");
        await register(page, ["Continue", "Unsure", "After a surgery"]);
        await check("read back");
        await page.getByRole("button", { name: "Get clinical staff" }).click();
        await check("staff");
        await page.keyboard.press("Escape");
        await register(page, ["Complete pre-intake"]);
        await check("complete");
        await toVisit(page);
        await check("summary");
        await correct(page, /same incident/i);
        await page.getByRole("button", { name: "Separate problems" }).click();
        await page.getByRole("button", { name: "Add or remove complaints" }).click();
        await check("corrected");
        await verify(page);
        await check("verified");
        await summary(page).getByRole("button", { name: "Show registration" }).click();
        await check("shown again");
      });
    });

for (const width of [320, 768, 1024])
  test(`fits a screen ${width} pixels wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await start(page);
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(await wide()).toBe(0);
    await register(page, FALL);
    expect(await wide()).toBe(0);
    await toVisit(page);
    await page.getByRole("button", { name: "Add or remove complaints" }).click();
    expect(await wide()).toBe(0);
    await verify(page);
    expect(await wide()).toBe(0);
  });
