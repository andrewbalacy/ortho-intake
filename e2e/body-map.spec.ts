import { mkdirSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { Hand, type Measured } from "./journeys";

const review = (page: Page) => page.locator("#visit-review");
const map = (page: Page) => page.getByRole("dialog", { name: /^Body map/ });
const small = (page: Page) => page.getByRole("region", { name: /^Body map/ });
const row = (page: Page, id: string) => page.locator(`#q-${id}`);
const saved = (page: Page, id: string) => page.evaluate((key) => JSON.parse(sessionStorage.getItem(key) ?? "null"), `orthointake-visit:${id}`);
const markers = async (page: Page, id: string, concern = 0) => (await saved(page, id))?.concerns[concern].markers ?? [];
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" } as object;

test.beforeEach(async () => {
  await fetch("http://localhost:4010/__control", { method: "POST", body: "{}" });
});

async function start(page: Page, id: string, region: string, side?: string) {
  await page.goto(`/simulation/visit?patient=${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const pick = page.locator(".pick");
  const direct = pick.getByRole("button", { name: side ? `${side} ${region.toLowerCase()}` : region, exact: true });
  if (await direct.count()) await direct.click();
  else {
    await pick.getByRole("button", { name: region, exact: true }).click();
    if (side) await pick.getByRole("button", { name: side, exact: true }).click();
  }
}
async function openMap(page: Page) {
  const pad = page.locator(".rail").getByRole("button", { name: /^Symptoms/ });
  if (await pad.isVisible()) await pad.click();
  await row(page, "spots").getByRole("button", { name: "Point on body" }).click();
  await small(page).getByRole("button", { name: "Larger" }).click();
  await expect(map(page)).toBeVisible();
}
// A place on the screen, in the units of the drawing. Nothing is mirrored here, on purpose.
async function screen(page: Page, x: number, y: number) {
  return page.locator(".body-drawing").evaluate((svg, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform((svg as SVGSVGElement).getScreenCTM()!);
    return { x: p.x, y: p.y };
  }, [x, y]);
}
// Fonts are drawn a little wider on some systems. A layout that only just fits is not enough.
const widerLetters = (page: Page) => page.addStyleTag({ content: "* { letter-spacing: 0.8px }" });
const tap = async (page: Page, x: number, y: number) => {
  const p = await screen(page, x, y);
  await page.mouse.click(p.x, p.y);
};
const say = (page: Page, ...names: string[]) =>
  names.reduce((done, name) => done.then(() => map(page).getByRole("button", { name, exact: true }).click()), Promise.resolve());

test("Eleanor: one tap where she points, then what she feels", async ({ page }) => {
  await page.goto("/simulation/visit?patient=sim-k4");
  await page.locator(".is-confirm").click();
  await openMap(page);
  await expect(map(page).getByRole("heading")).toHaveText("Left knee");
  await tap(page, 104, 206);
  // Nothing is said about it yet, and nothing is taken to be pain.
  await expect(review(page).locator(".hpi")).not.toContainText("involving");
  await expect(map(page).getByRole("status")).toContainText("Inner side");
  await say(page, "Pain", "Swelling", "Done");
  await expect(review(page)).toContainText("The patient reports pain and swelling involving the medial aspect of the left knee.");
  await expect(review(page).locator(".review-open").first()).not.toContainText(/where it hurts|other symptoms/);
  await expect(row(page, "spots")).toContainText("On the body map: pain and swelling, inner side (left)");

  // The wrist has a map of its own.
  await page.getByRole("button", { name: "Right wrist", exact: true }).click();
  await openMap(page);
  await expect(map(page).getByRole("heading")).toHaveText("Right wrist");
  await expect(page.locator(".body-drawing .mark")).toHaveCount(0);
  await tap(page, 150, 326);
  await say(page, "Swelling", "Done");
  await expect(review(page)).toContainText("a right wrist concern (secondary)");
  await expect(review(page)).toContainText("The patient reports swelling involving the dorsal aspect of the right wrist.");
  // It survives a look at another patient, and never shows there.
  await page.goto("/simulation/visit?patient=sim-k1");
  await expect(review(page)).toContainText("Nothing recorded yet");
  await page.goto("/simulation/visit?patient=sim-k4");
  await expect(review(page)).toContainText("pain and swelling involving the medial aspect of the left knee");
});

// What stands where on the screen, checked by tapping there. x is on the screen, not on the body.
const PLACES: Array<[who: string, region: string, side: string | undefined, view: string, x: number, y: number, name: string, leftEdge: string]> = [
  ["sim-k4", "Knee", "Left", "Front", 104, 206, "Inner side", "Inner side"],
  ["sim-k1", "Knee", "Right", "Front", 104, 206, "Outer side", "Outer side"],
  ["sim-k4", "Knee", "Left", "Back", 194, 206, "Back, inner side", "Outer side"],
  ["sim-k1", "Knee", "Right", "Back", 194, 206, "Back, outer side", "Inner side"],
  ["sim-k4", "Knee", "Left", "Inner side", 214, 190, "Kneecap area", "Back"],
  ["sim-k1", "Knee", "Right", "Inner side", 86, 190, "Kneecap area", "Front"],
  ["sim-k4", "Knee", "Left", "Outer side", 86, 190, "Kneecap area", "Front"],
  ["sim-k1", "Knee", "Right", "Outer side", 214, 190, "Kneecap area", "Back"],
  ["sim-s4", "Shoulder", "Left", "Front", 236, 190, "Outer side", "Toward the neck"],
  ["sim-s1", "Shoulder", "Right", "Front", 66, 190, "Outer side", "Outer side"],
  ["sim-s4", "Shoulder", "Left", "Back", 64, 194, "Outer side", "Outer side"],
  ["sim-s1", "Shoulder", "Right", "Back", 236, 194, "Outer side", "Toward the spine"],
  ["sim-w2", "Hand or fingers", "Left", "Back of hand", 269, 190, "Thumb", "Little finger side"],
  ["sim-w3", "Hand or fingers", "Right", "Back of hand", 31, 190, "Thumb", "Thumb side"],
  ["sim-w2", "Hand or fingers", "Left", "Palm", 31, 190, "Thumb", "Thumb side"],
  ["sim-w3", "Hand or fingers", "Right", "Palm", 269, 190, "Thumb", "Little finger side"],
  ["sim-l1", "Low back", undefined, "Low back", 98, 290, "Left buttock", "Patient’s left"],
  ["sim-l1", "Low back", undefined, "Back of legs", 122, 270, "Left calf", "Patient’s left"],
  ["sim-l1", "Low back", undefined, "Front of legs", 122, 280, "Right shin", "Patient’s right"],
];
for (const [who, region, side, view, x, y, name, edge] of PLACES)
  test(`laterality: ${side ?? ""} ${region}, ${view}, x ${x} is "${name}"`, async ({ page }) => {
    await start(page, who, region, side);
    await openMap(page);
    await map(page).getByRole("group", { name: "View" }).getByRole("button", { name: view, exact: true }).click();
    await expect(page.locator(".body-edges span").first()).toHaveText(edge);
    await tap(page, x, y);
    await expect(map(page).getByRole("status")).toContainText(name);
    // The marker is drawn where the finger was.
    const box = (await page.locator(".body-drawing .mark").boundingBox())!;
    const at = await screen(page, x, y);
    expect(Math.abs(box.x - at.x)).toBeLessThan(140);
    const circle = (await page.locator(".body-drawing .mark circle").first().boundingBox())!;
    expect(Math.hypot(circle.x + circle.width / 2 - at.x, circle.y + circle.height / 2 - at.y)).toBeLessThan(3);
    await say(page, "Pain", "Done");
    const text = (await review(page).locator(".hpi").innerText()).toLowerCase();
    if (side) expect(text).toContain(side.toLowerCase());
    if (side) expect(text).not.toContain(side === "Left" ? "right" : "left");
  });

test("a low back pain that travels to the calf on another view", async ({ page }) => {
  await start(page, "sim-l1", "Low back");
  await openMap(page);
  await tap(page, 98, 132);
  await say(page, "Pain", "It travels");
  await map(page).getByRole("button", { name: /^Back of legs/ }).click();
  await tap(page, 122, 270);
  // The end has no name until it is confirmed.
  await expect(review(page)).toContainText("to an unconfirmed location on the back of the left leg (marked on the body map)");
  await say(page, "To left calf?", "Done");
  await expect(review(page)).toContainText("The patient reports pain traveling from the left side of the low back to the left calf.");
  await review(page).locator(".review-open").getByRole("button", { name: /more$/ }).click();
  await expect(review(page).locator(".review-open")).not.toContainText("pain going down the legs");
  await expect(review(page).locator(".review-open")).toContainText("numbness or tingling in the legs");
});

test("both knees: the side is chosen, and each marker keeps its own", async ({ page }) => {
  await start(page, "sim-k3", "Knee", "Both");
  await openMap(page);
  await expect(page.locator(".body-drawing")).toHaveCount(0);
  await map(page).getByRole("group", { name: "Which side" }).getByRole("button", { name: "Right" }).click();
  await expect(map(page).getByRole("heading")).toHaveText("Right knee");
  await tap(page, 150, 194);
  await say(page, "Pain", "Wider area", "Left");
  await expect(page.locator(".body-drawing .mark")).toHaveCount(0);
  await tap(page, 104, 206);
  await say(page, "Swelling", "Done");
  await expect(review(page)).toContainText("reports pain involving a wider area around the anterior aspect of the right knee");
  await expect(review(page)).toContainText("and swelling involving the medial aspect of the left knee.");
});

test("a marker is moved, renamed, removed and brought back", async ({ page }) => {
  await start(page, "sim-k1", "Knee", "Right");
  await openMap(page);
  await expect(map(page).getByRole("button", { name: "Undo" })).toBeDisabled(); // nothing older is undone in here
  await tap(page, 20, 200);
  await expect(map(page).getByRole("status")).toContainText("beside the body");
  await tap(page, 196, 206); // the inner side of a right knee
  await say(page, "Pain");
  const from = await screen(page, 196, 206);
  const to = await screen(page, 104, 206);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, from.y, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  expect(await markers(page, "sim-k1")).toHaveLength(1);
  await expect(review(page)).not.toContainText(/medial|lateral/); // moved, so the name has to be confirmed
  await say(page, "Outer side?");
  await expect(review(page)).toContainText("pain involving the lateral aspect of the right knee");
  await say(page, "Undo", "Undo");
  await expect(review(page)).toContainText("pain involving the medial aspect of the right knee"); // one drag, one undo
  await say(page, "Remove");
  await expect(page.locator(".body-drawing .mark")).toHaveCount(0);
  await say(page, "Undo");
  await expect(page.locator(".body-drawing .mark")).toHaveCount(1);
  await tap(page, 150, 330);
  await say(page, "Swelling", "Clear all");
  expect(await markers(page, "sim-k1")).toHaveLength(0);
  await say(page, "Undo");
  expect(await markers(page, "sim-k1")).toHaveLength(2);
});

test("near a border it asks, and says nothing until someone answers", async ({ page }) => {
  await start(page, "sim-k4", "Knee", "Left");
  await openMap(page);
  await tap(page, 127, 200);
  await say(page, "Pain");
  await expect(review(page)).toContainText("pain at an unconfirmed location on the front of the left knee (marked on the body map)");
  await expect(map(page).getByRole("button", { name: "Inner side?" })).toBeVisible();
  await say(page, "Kneecap area?");
  await expect(review(page)).toContainText("pain involving the anterior aspect of the left knee");
});

test("everything works from the keyboard, without the drawing", async ({ page }) => {
  await start(page, "sim-l2", "Low back");
  const opener = row(page, "spots").getByRole("button", { name: "Point on body" });
  await opener.focus();
  await page.keyboard.press("Enter");
  await small(page).getByRole("button", { name: "Larger" }).focus();
  await page.keyboard.press("Enter");
  const press = async (name: string | RegExp) => {
    const button = map(page).getByRole("button", { name, exact: typeof name === "string" });
    await button.focus();
    await page.keyboard.press("Enter");
  };
  await press("Use a list");
  await expect(page.locator(".body-drawing")).toHaveCount(0);
  await press("Middle of the low back");
  await expect(map(page).getByRole("region", { name: "What they feel" })).toBeFocused();
  await page.keyboard.press("Tab"); // Other place
  await page.keyboard.press("Tab");
  await expect(map(page).getByRole("button", { name: "Pain", exact: true })).toBeFocused();
  await page.keyboard.press("Space");
  await press("Wider area");
  await press("It travels");
  await expect(map(page).getByRole("region", { name: "What they feel" })).toBeFocused();
  await press(/^Back of legs/);
  await press("Right calf");
  await press("Left heel");
  await press("Tingling");
  await expect(review(page)).toContainText("reports pain traveling from a wider area around the midline of the low back to the right calf.");
  await expect(review(page)).toContainText("reports tingling involving the left heel.");
  await press("Remove tingling, left heel");
  await expect(review(page)).not.toContainText("heel");
  await page.keyboard.press("Escape");
  await expect(map(page)).toHaveCount(0);
  // The choice of the list stays, and the drawing can be used with the keyboard too.
  await openMap(page);
  await press("Use the drawing");
  await map(page).getByRole("button", { name: /^Low back/ }).click();
  const mark = page.locator(".body-drawing .mark").first();
  await mark.focus();
  const [before] = await markers(page, "sim-l2");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const [after] = await markers(page, "sim-l2");
  expect(after.at[0]).toBeGreaterThan(before.at[0]);
  await page.keyboard.press("Delete");
  expect(await markers(page, "sim-l2")).toHaveLength(0);
});

test("corrections and resets reach the markers of that concern only", async ({ page }) => {
  await start(page, "sim-k4", "Knee", "Left");
  await openMap(page);
  await tap(page, 104, 206);
  await say(page, "Pain", "Done");
  await page.getByRole("button", { name: "Change left knee" }).click();
  await page.getByRole("group", { name: "Side", exact: true }).getByRole("button", { name: "Right" }).click();
  await expect(review(page)).toContainText("pain involving the medial aspect of the right knee");
  await openMap(page);
  await expect(map(page).getByRole("heading")).toHaveText("Right knee");
  const box = (await page.locator(".body-drawing .mark circle").first().boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - (await screen(page, 196, 206)).x)).toBeLessThan(3); // mirrored with the knee
  await page.keyboard.press("Escape");
  await page.getByLabel("Body region").selectOption("shoulder");
  await expect(review(page)).not.toContainText("medial aspect");
  await expect(review(page)).toContainText("Set aside, no longer in effect: on the body map, pain, inner side (right)");
  await page.getByLabel("Body region").selectOption("knee");

  await page.locator(".concern-add").click();
  await page.locator(".visit").getByRole("button", { name: "Right wrist", exact: true }).first().click();
  await openMap(page);
  await tap(page, 150, 326);
  await say(page, "Bruising", "Done");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("1 place on the body map");
  await page.getByRole("button", { name: "Reset right wrist" }).click();
  await expect(review(page)).not.toContainText("bruising");
  await expect(review(page)).toContainText("pain involving the medial aspect of the right knee");
  await page.getByRole("button", { name: "Undo reset" }).click();
  await expect(review(page)).toContainText("bruising involving");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.getByRole("button", { name: "Reset entire visit" }).click();
  await expect(review(page)).toContainText("Nothing recorded yet");
  expect(await saved(page, "sim-k4")).toBeNull();
});

test("an answer that does not fit the map is shown, and nothing is changed", async ({ page }) => {
  await start(page, "sim-w2", "Hand or fingers", "Left");
  await openMap(page);
  await tap(page, 202, 100);
  await say(page, "Numbness", "Done");
  await expect(review(page)).toContainText("reports numbness involving the left index finger");
  await expect(review(page)).toContainText("a left hand concern"); // numbness is not pain
  await row(page, "sensation").getByRole("button", { name: "None in the left hand" }).click();
  for (const at of [row(page, "sensation").locator(".."), review(page)])
    await expect(at).toContainText("The answers say no numbness or tingling there, but the body map shows numbness, index finger (left).");
});

test("the map is optional, and only there where a drawing is", async ({ page }) => {
  await start(page, "sim-h1", "Hip", "Right");
  await expect(row(page, "spots")).toBeVisible();
  await expect(page.getByRole("button", { name: "Point on body" })).toHaveCount(0);
  await start(page, "sim-k1", "Knee", "Right");
  await openMap(page);
  await say(page, "Done");
  await row(page, "spots").getByRole("button", { name: "Inner side", exact: true }).click();
  await expect(review(page)).toContainText("The pain is located at the medial aspect.");
});

test("Guided Capture has the same map", async ({ page }) => {
  await start(page, "sim-s2", "Shoulder", "Right");
  await page.getByRole("button", { name: "Guided", exact: true }).click();
  await page.getByRole("button", { name: /^Location/ }).click();
  await row(page, "spots").getByRole("button", { name: "Point on body" }).click();
  await small(page).getByRole("button", { name: "Larger" }).click();
  await tap(page, 130, 112);
  await say(page, "Pain", "Done");
  await expect(review(page)).toContainText("The patient reports pain involving the superior aspect of the right shoulder.");
});

test("a name is only accepted while it is on the screen", async ({ page }) => {
  await start(page, "sim-k4", "Knee", "Left");
  await openMap(page);
  await tap(page, 150, 194);
  await say(page, "Other place", "Pain");
  expect((await markers(page, "sim-k4"))[0].name).toBeUndefined();
  await say(page, "Clear all");
  await tap(page, 150, 194);
  await say(page, "It travels");
  await expect(map(page).getByRole("region", { name: "What they feel" })).toBeFocused();
  await tap(page, 150, 350);
  await say(page, "Pain");
  const [m] = await markers(page, "sim-k4");
  expect([m.name, m.to.name]).toEqual([undefined, undefined]);
});

for (const [width, height] of [[844, 390], [640, 360]]) test(`a phone on its side, ${width} by ${height}, shows the drawing and the answers together`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await start(page, "sim-k4", "Knee", "Left");
  await widerLetters(page);
  await openMap(page);
  await tap(page, 104, 206);
  for (const name of ["Pain", "Remove", "Done"]) await expect(map(page).getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
  await say(page, "Pain", "Done");
  await expect(review(page)).toContainText("pain involving the medial aspect of the left knee");
});

for (const [width, height] of [[320, 568], [640, 360], [390, 844]])
  test(`all names can be pressed on a screen of ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, "sim-s4", "Shoulder", "Left");
    await openMap(page);
    await tap(page, 178, 172);
    await say(page, "Other place");
    const boxes = await map(page).locator(".body-tray button").evaluateAll((all) => all.map((b) => { const r = b.getBoundingClientRect(); return { name: b.textContent, x: r.x, y: r.y, right: r.right, bottom: r.bottom }; }));
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1)) expect(a.x < b.right - 1 && b.x < a.right - 1 && a.y < b.bottom - 1 && b.y < a.bottom - 1, `${a.name} over ${b.name}`).toBe(false);
    const hidden = await map(page).locator(".body-name button").evaluateAll((all) => all.filter((b) => { const r = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }).map((b) => b.textContent));
    expect(hidden).toEqual([]);
  });

// ---- Layout and accessibility

for (const width of [320, 390])
  test.describe(`on a ${width} pixel phone`, () => {
    test.use({ ...PHONE, viewport: { width, height: width === 320 ? 640 : 844 } } as object);
    test("the map fits, with large targets and no scrolling", async ({ page }) => {
      for (const [who, region, side] of [["sim-k4", "Knee", "Left"], ["sim-l1", "Low back", undefined], ["sim-w2", "Hand or fingers", "Left"], ["sim-s1", "Shoulder", "Right"], ["sim-k3", "Knee", "Both"]] as const) {
        await start(page, who, region, side);
        await widerLetters(page);
        await openMap(page);
        if (side === "Both") {
          await say(page, "Left");
          const title = (await map(page).getByRole("heading").boundingBox())!;
          const sides = (await map(page).locator(".segments").boundingBox())!;
          expect(sides.x).toBeGreaterThanOrEqual(title.x + title.width);
        }
        await tap(page, 150, 200);
        await map(page).getByRole("button", { name: "Pain", exact: true }).click();
        const seen = await map(page).evaluate((d) => ({
          over: d.scrollWidth - d.clientWidth,
          scrolls: d.scrollHeight - d.clientHeight,
          top: d.getBoundingClientRect().top,
          cut: [...d.querySelectorAll("button")].filter((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().height < 40 || b.getBoundingClientRect().right > innerWidth).map((b) => b.textContent),
        }));
        expect(seen, `${region}`).toEqual({ over: 0, scrolls: 0, top: seen.top, cut: [] });
        await expect(map(page).getByRole("button", { name: "Use a list" })).toBeInViewport({ ratio: 1 });
        expect(seen.top).toBeGreaterThanOrEqual(24); // "Simulated patient" stays in view
        await expect(page.getByText("Simulated patient. Not for clinical use.")).toBeVisible();
      }
    });
  });

for (const colorScheme of ["light", "dark"] as const)
  test(`the map passes the accessibility rules: ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const check = async (state: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
      expect(violations.map((v) => `${state}: ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    };
    await start(page, "sim-l1", "Low back");
    await openMap(page);
    await check("empty");
    await tap(page, 98, 132);
    await check("a place");
    await say(page, "Pain", "Wider area", "It travels");
    await check("travels");
    await tap(page, 202, 290);
    await check("name");
    await say(page, "To right buttock?", "Use a list");
    await check("list");
    await say(page, "Done");
    await check("visit");
    await openSmall(page);
    await check("small");
  });

// ---- The small map among the questions

const pressSmall = (page: Page, ...names: string[]) =>
  names.reduce((done, name) => done.then(() => small(page).getByRole("button", { name, exact: true }).click()), Promise.resolve());
async function openSmall(page: Page) {
  const pad = page.locator(".rail").getByRole("button", { name: /^Symptoms/ });
  if (await pad.isVisible()) await pad.click();
  await row(page, "spots").getByRole("button", { name: "Point on body" }).click();
  await expect(small(page)).toBeVisible();
}

test("the small map records without leaving the questions, and the buttons stay", async ({ page }) => {
  await start(page, "sim-k4", "Knee", "Left");
  await expect(small(page)).toHaveCount(0); // closed until someone wants it
  await openSmall(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await tap(page, 104, 206);
  await expect(small(page).getByRole("status")).toContainText("Inner side? Choosing a symptom confirms this place.");
  await pressSmall(page, "Pain", "Swelling");
  await expect(small(page).getByRole("status")).toHaveText("Inner side");
  await row(page, "symptoms").getByRole("button", { name: "Stiffness", exact: true }).click();
  await expect(review(page)).toContainText("The patient reports pain and swelling involving the medial aspect of the left knee. Reports stiffness.");
  // The large one opens with the same marker, and both are closed when it is done.
  await pressSmall(page, "Larger");
  await expect(small(page)).toHaveCount(0);
  await expect(map(page).getByRole("status")).toHaveText("Inner side");
  await say(page, "Done");
  await expect(small(page)).toHaveCount(0);
  await expect(row(page, "spots")).toContainText("On the body map: pain and swelling, inner side (left)");
  await openSmall(page);
  await pressSmall(page, "Clear all");
  expect(await markers(page, "sim-k4")).toHaveLength(0);
  await pressSmall(page, "Undo", "Close map");
  expect(await markers(page, "sim-k4")).toHaveLength(1);
  await expect(row(page, "spots")).toBeFocused();
});

test("arrow keys in the small map move the marker, not the question", async ({ page }) => {
  await start(page, "sim-k4", "Knee", "Left");
  await openSmall(page);
  await tap(page, 104, 206);
  const [before] = await markers(page, "sim-k4");
  await page.locator(".body-drawing .mark").focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".body-drawing .mark")).toBeFocused();
  expect((await markers(page, "sim-k4"))[0].at[1]).toBeGreaterThan(before.at[1]);
});

test("the small map follows a corrected side or body part", async ({ page }) => {
  await start(page, "sim-k4", "Knee", "Left");
  await openSmall(page);
  await tap(page, 104, 206);
  await pressSmall(page, "Pain");
  await page.getByRole("button", { name: "Change left knee" }).click();
  await page.getByRole("group", { name: "Side", exact: true }).getByRole("button", { name: "Both" }).click();
  await small(page).getByRole("group", { name: "Which side" }).getByRole("button", { name: "Right" }).click();
  await expect(small(page).getByRole("heading").first()).toHaveText("Right knee");
  await expect(small(page).locator(".body-symptoms")).toHaveCount(0); // the left marker is not being edited
  await page.getByLabel("Body region").selectOption("shoulder");
  await page.getByRole("group", { name: "Side", exact: true }).getByRole("button", { name: "Left" }).click();
  await expect(small(page).getByRole("heading").first()).toHaveText("Left shoulder");
  await tap(page, 236, 190);
  await pressSmall(page, "Swelling");
  await expect(review(page)).toContainText("swelling involving the lateral aspect of the left shoulder");
});

test("a symptom confirms no name that is out of sight", async ({ page }) => {
  await start(page, "sim-k4", "Knee", "Left");
  await openSmall(page);
  await tap(page, 104, 206);
  await page.addStyleTag({ content: "body::after { content: ''; position: fixed; z-index: 9; inset: 0 0 auto; height: var(--cover) }" });
  await small(page).locator(".body-symptoms").evaluate((el) => document.body.style.setProperty("--cover", `${el.getBoundingClientRect().top - 2}px`));
  await pressSmall(page, "Pain");
  expect((await markers(page, "sim-k4"))[0].name).toBeUndefined();
  await expect(review(page)).toContainText("at an unconfirmed location");
  await expect(small(page).getByRole("status")).toContainText("Not confirmed. Which place is it?");
});

test("with several symptoms, someone says which of them travels", async ({ page }) => {
  await start(page, "sim-l1", "Low back");
  await openSmall(page);
  await tap(page, 98, 132);
  await pressSmall(page, "Pain", "Numbness", "It travels");
  await small(page).getByRole("button", { name: /^Back of legs/ }).click();
  await tap(page, 122, 270);
  await pressSmall(page, "To left calf?");
  await expect(review(page)).toContainText("traveling to the left calf (which symptom travels was not recorded)");
  await expect(review(page).locator(".review-open")).toContainText("which symptom travels");
  await small(page).getByRole("group", { name: "What travels" }).getByRole("button", { name: "Pain" }).click();
  await expect(review(page)).toContainText("pain and numbness involving the left side of the low back, with pain traveling to the left calf.");
});

for (const large of [false, true])
  test(`labels of neighboring fingers do not cover each other, ${large ? "large" : "small"}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page, "sim-w2", "Hand or fingers", "Left");
    await (large ? openMap : openSmall)(page);
    const where = large ? map(page) : small(page);
    await where.getByRole("button", { name: "Palm", exact: true }).click();
    for (const [x, y] of [[95, 100], [133, 80], [170, 90], [31, 190]]) {
      await tap(page, x, y);
      await where.locator(".body-symptoms").getByRole("button", { name: "Numbness" }).click();
    }
    const boxes = await page.locator(".body-drawing").evaluate((svg) => {
      const box = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom }; };
      return { stage: box(svg.parentElement!), labels: [...svg.querySelectorAll(".mark-label text")].map(box), marks: [...svg.querySelectorAll(".mark rect")].map(box) };
    });
    expect(boxes.labels).toHaveLength(4);
    const over = (a: typeof boxes.stage, b: typeof boxes.stage) => Math.min(a.right, b.right) - Math.max(a.x, b.x) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 3;
    for (const [i, a] of boxes.labels.entries()) {
      for (const b of [...boxes.labels.slice(i + 1), ...boxes.marks]) expect(over(a, b)).toBe(false);
      expect(a.x >= boxes.stage.x && a.right <= boxes.stage.right).toBe(true);
    }
  });

for (const [width, height] of [[320, 568], [390, 844]])
  test.describe(`the small map on a ${width} by ${height} phone`, () => {
    test.use({ ...PHONE, viewport: { width, height } } as object);
    test("shows the drawing, the place and the symptoms after a tap", async ({ page }) => {
      await start(page, "sim-s4", "Shoulder", "Left");
      await widerLetters(page);
      await openSmall(page);
      await tap(page, 236, 190);
      for (const name of ["Pain", "Tingling"]) await expect(small(page).getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
      await expect(small(page).getByRole("status")).toBeInViewport({ ratio: 1 });
      await pressSmall(page, "Pain");
      expect((await markers(page, "sim-s4"))[0].name).toBe("outer");
      const cut = await small(page).evaluate((d) => [...d.querySelectorAll("button")].filter((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().height < 40 || b.getBoundingClientRect().right > innerWidth).map((b) => b.textContent));
      expect(cut).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    });
  });

// ---- What it costs, next to the location buttons. Only the answers about place and feeling,
// with the Symptoms questions in view at the start. Not a measure of real speed.

test.describe("counted on a phone", () => {
  test.use(PHONE);
  type Case = { id: string; kind: string; region: string; side?: string; buttons: (h: Hand, p: Page) => Promise<void>; map: (h: Hand, p: Page) => Promise<void>; says: { buttons: string[]; map: string[] } };
  const answer = (h: Hand, id: string, ...options: string[]) => h.answer(id, options);
  const words = async (h: Hand, p: Page, id: string, text: string) => {
    await h.press(row(p, id).getByRole("button", { name: /^More answers/ }));
    await h.type(row(p, id).getByRole("textbox"), text);
  };
  const point = async (h: Hand, p: Page, x: number, y: number, ...then: string[]) => {
    const at = await screen(p, x, y);
    await p.mouse.click(at.x, at.y);
    h.count.presses += 1;
    for (const name of then) await h.press(small(p).getByRole("button", { name, exact: true }));
  };
  const view = (h: Hand, p: Page, name: string) => h.press(small(p).getByRole("group", { name: "View" }).getByRole("button", { name: new RegExp(`^${name}`) }));
  const CASES: Case[] = [
    {
      id: "sim-k4", kind: "Left knee, inner side: pain and swelling", region: "Knee", side: "Left",
      buttons: async (h) => { await answer(h, "spots", "Inner side"); await answer(h, "symptoms", "Swelling"); },
      map: async (h, p) => point(h, p, 104, 206, "Pain", "Swelling"),
      says: { buttons: ["medial aspect", "swelling"], map: ["pain and swelling involving the medial aspect of the left knee"] },
    },
    {
      id: "sim-s1", kind: "Right shoulder, outer side: pain", region: "Shoulder", side: "Right",
      buttons: async (h) => answer(h, "spots", "Outer side"),
      map: async (h, p) => point(h, p, 66, 190, "Pain"),
      says: { buttons: ["lateral aspect"], map: ["pain involving the lateral aspect of the right shoulder"] },
    },
    {
      id: "sim-w1", kind: "Right wrist, thumb side: pain, swelling and bruising", region: "Wrist", side: "Right",
      buttons: async (h) => { await answer(h, "spots", "Thumb side"); await answer(h, "symptoms", "Swelling", "Bruising"); },
      map: async (h, p) => point(h, p, 112, 326, "Pain", "Swelling", "Bruising"),
      says: { buttons: ["radial aspect", "swelling and bruising"], map: ["pain, swelling and bruising involving the radial aspect of the right wrist"] },
    },
    {
      id: "sim-l1", kind: "Low back, left, traveling to the left calf", region: "Low back",
      buttons: async (h, p) => { await answer(h, "spots", "Left side"); await words(h, p, "travels", "to the calf"); await answer(h, "travels", "Left leg"); },
      map: async (h, p) => { await point(h, p, 98, 132, "Pain", "It travels"); await view(h, p, "Back of legs"); await point(h, p, 122, 270, "To left calf?"); },
      says: { buttons: ["left side", "to the calf"], map: ["pain traveling from the left side of the low back to the left calf"] },
    },
    {
      id: "sim-w2", kind: "Left hand, numb thumb, index and middle finger", region: "Hand or fingers", side: "Left",
      buttons: async (h, p) => { await words(h, p, "sensation", "numb thumb, index, middle"); await answer(h, "sensation", "Left hand"); },
      map: async (h, p) => { await view(h, p, "Palm"); await point(h, p, 31, 190, "Numbness"); await point(h, p, 95, 100, "Numbness"); await point(h, p, 133, 80, "Numbness"); },
      says: { buttons: ["left hand", "thumb, index, middle"], map: ["numbness involving the left thumb, index finger and middle finger"] },
    },
  ];
  for (const c of CASES)
    test(`${c.id}: ${c.kind}`, async ({ page }) => {
      const result: Record<string, Measured> = {};
      for (const way of ["buttons", "map"] as const) {
        await page.goto("/simulation");
        await page.evaluate(() => sessionStorage.clear());
        await start(page, c.id, c.region, c.side);
        await page.locator(".rail").getByRole("button", { name: /^Symptoms/ }).click();
        const hand = new Hand(page);
        if (way === "map") await hand.press(row(page, "spots").getByRole("button", { name: "Point on body" }));
        await c[way](hand, page);
        const text = (await review(page).textContent()) ?? "";
        for (const part of c.says[way]) expect(text).toContain(part);
        result[way] = hand.count;
      }
      mkdirSync("test-results/body-map", { recursive: true });
      writeFileSync(`test-results/body-map/${c.id}.json`, JSON.stringify({ kind: c.kind, ...result }));
    });
});
