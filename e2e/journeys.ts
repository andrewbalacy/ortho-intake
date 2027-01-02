import { expect, type Locator, type Page } from "@playwright/test";

// Test journeys through Today's Visit, entered with the presses a person would make. They
// follow the prepared visits, which only tests may know.

export interface Journey {
  id: string;
  kind: string;
  concerns: Array<{
    place: string[]; // the presses that name it
    relation?: string;
    answers: Array<[question: string, ...options: string[]]>;
    words?: Array<[question: string, text: string]>;
  }>;
  shorthand: string[]; // the same visit typed on a desktop
  expected: string[]; // lines of the review, in both ways of entering it
}

export const JOURNEYS: Journey[] = [
  {
    id: "sim-k4",
    kind: "Flagship: two injuries from one fall",
    concerns: [
      {
        place: ["Confirm"], // both places and the fall, as the front desk wrote them
        answers: [
          ["injury-date", "Yest."],
          ["spots", "Inner side"], ["symptoms", "Swelling"], ["limits", "Bearing weight"], ["sensation", "None in either leg"],
          ["treatments", "Ice", "Tylenol", "Ibuprofen"], ["response", "Minimal relief"],
          ["seen", "Urgent care"], ["seen-date", "Yest."], ["imaging", "X-ray"], ["records", "Neither"],
        ],
      },
      {
        place: ["Right wrist"],
        relation: "Same fall, same care so far",
        answers: [["spots", "No exact spot"], ["limits", "Gripping"], ["imaging", "Unsure"]],
      },
    ],
    shorthand: [
      "l knee, slipped on ice yesterday, medial, swelling, diff wb, denies n/t legs, ice tylenol ibu min relief, uc yesterday xr, no records",
      "r wrist, same fall, same care, pain, diff gripping, unsure imaging",
    ],
    expected: [
      "Fell, on ice.", "Injury date Dec 29, 2026.", "Pain: inner side.", "Reports swelling.", "Difficulty with bearing weight.",
      "Denies numbness or tingling in either leg.", "Tried ice, Tylenol and ibuprofen, minimal relief.",
      "Evaluated at an urgent care clinic.", "Outside evaluation Dec 29, 2026.", "Images of the left knee reported by the patient: X-ray.",
      "Brought today: neither a report nor a disc.", "Difficulty with gripping.", "Images taken of the right wrist: unsure.",
    ],
  },
  {
    id: "sim-k1",
    kind: "Straightforward single injury",
    concerns: [
      {
        place: ["Right knee"],
        answers: [
          ["mechanism", "Twist"], ["details", "Sports"], ["injury-date", "Sun"],
          ["spots", "Inner side"], ["symptoms", "Swelling"], ["limits", "Stairs"], ["sensation", "None in the right leg"],
          ["treatments", "Ice"], ["response", "Some relief"], ["prior", "None"], ["surgery", "None"], ["seen", "Not seen"],
        ],
      },
    ],
    shorthand: ["r knee, twisted playing soccer 12/27, medial, swelling, diff stairs, denies n/t r leg, ice some relief, no prior problems, no surgery, not seen elsewhere"],
    expected: [
      "Injury date Dec 27, 2026.", "Pain: inner side.", "Reports swelling.", "Difficulty with stairs.",
      "Denies numbness or tingling in the right leg.", "Tried ice, some relief.", "Denies prior surgery on the right knee.",
    ],
  },
  {
    id: "sim-e1",
    kind: "Two unrelated complaints",
    concerns: [
      {
        place: ["Right elbow"],
        answers: [
          ["mechanism", "No injury"], ["onset", "Months ago", "3 months ago"], ["spots", "Outer side"], ["limits", "Lifting"],
          ["sensation", "None in the right hand"], ["treatments", "Brace or wrap"], ["response", "Some relief"],
          ["prior", "Prior problem"], ["surgery", "None"], ["seen", "Not seen"],
        ],
      },
      {
        place: ["Add", "Foot or ankle", "Left"],
        relation: "Separate problem",
        answers: [["mechanism", "Direct hit"], ["injury-date:date", "12/20/2026"], ["spots", "Toes"], ["limits", "No trouble"]],
      },
    ],
    shorthand: [
      "r elbow, no injury, 3 months ago, outer side, diff lifting, denies n/t r hand, brace some relief, prior problem, no surgery, not seen elsewhere",
      "l foot, separate problem, stubbed 12/20, toe, no limitations",
    ],
    expected: [
      "Symptoms started about 3 months ago.", "Pain: outer side.", "Difficulty with lifting.", "Tried a brace or wrap, some relief.",
      "Injury date Dec 20, 2026.", "Pain: toes.", "Denies trouble with activities.",
    ],
  },
  {
    id: "sim-s1",
    kind: "Gradual onset, no injury",
    concerns: [
      {
        place: ["Right shoulder"],
        answers: [
          ["mechanism", "No injury"], ["onset", "Months ago", "2 months ago"], ["spots", "Outer side"], ["limits", "Raising the arm"],
          ["sensation", "None in the right arm"], ["treatments", "Ibuprofen"], ["response", "Some relief"],
          ["prior", "None"], ["surgery", "None"], ["seen", "Not seen"],
        ],
      },
    ],
    shorthand: ["r shoulder, no injury, 2 months ago, lateral, diff overhead, denies n/t r arm, ibu some relief, no prior problems, no surgery, not seen elsewhere"],
    expected: ["Denies injury.", "Symptoms started about 2 months ago.", "Pain: outer side.", "Tried ibuprofen, some relief."],
  },
  {
    id: "sim-k3",
    kind: "Chronic, both sides",
    concerns: [
      {
        place: ["Both knees"],
        answers: [
          ["mechanism", "No new injury"], ["onset", "Years ago", "10 years ago"], ["worse-side", "Right worse"], ["spots", "All over"],
          ["symptoms", "Stiffness"], ["limits", "Walking"], ["sensation", "None in either leg"],
          ["treatments", "Tylenol", "Brace or wrap"], ["response", "Some relief"],
          ["prior", "Prior problem"], ["surgery", "None"], ["seen", "Not seen"],
        ],
      },
    ],
    shorthand: ["both knees, denies new injury, 10 years ago, r worse than l, diffuse, stiffness, diff walking, denies n/t legs, tylenol brace some relief, prior problem, no surgery, not seen elsewhere"],
    expected: ["Denies a new injury.", "Symptoms started about 10 years ago.", "Right worse than left.", "Pain: all over."],
  },
  {
    id: "sim-w1",
    kind: "Already seen elsewhere",
    concerns: [
      {
        place: ["Confirm"],
        answers: [
          ["details", "Tripped"], ["injury-date", "Thu"], ["spots", "Thumb side"],
          ["symptoms", "Swelling", "Bruising"], ["limits", "Twisting"], ["sensation", "None in the right hand"],
          ["treatments", "Ice", "Brace or wrap"], ["response", "Some relief"], ["prior", "None"], ["surgery", "None"],
          ["seen", "Emergency room"], ["seen-date", "Thu"], ["imaging", "X-ray"], ["records", "Neither"],
        ],
        words: [["told", "Nothing broken, get it checked at home"]],
      },
    ],
    shorthand: ["r wrist, tripped and fell 12/24, thumb side, swelling bruising, diff twisting, denies n/t r hand, ice splint some relief, no prior problems, no surgery, er 12/24 xr, no records"],
    expected: ["Evaluated at an emergency room.", "Outside evaluation Dec 24, 2026.", "Images of the right wrist reported by the patient: X-ray."],
  },
  {
    id: "sim-k5",
    kind: "After surgery",
    concerns: [
      {
        place: ["Knee", "Left"],
        answers: [
          ["mechanism", "After surgery"], ["since-surgery", "None since"], ["onset", "Weeks ago", "1 week ago"], ["spots", "All over"],
          ["symptoms", "Stiffness", "Swelling"], ["limits", "Stairs"], ["sensation", "None in the left leg"],
          ["treatments", "Ice", "Therapy or exercise"], ["response:ice", "Some"], ["response:therapy", "None"],
          ["surgery", "Had surgery"], ["surgery-date:date", "11/4/2026"], ["seen", "Their surgeon"], ["imaging", "None taken"], ["records", "Neither"],
        ],
      },
    ],
    shorthand: [],
    expected: [
      "Concern after surgery.", "Denies a fall or injury since surgery.", "Tried ice (some relief) and therapy or exercise (no relief).",
      "Reports prior surgery on the left knee.", "Surgery date Nov 4, 2026.",
    ],
  },
  {
    id: "sim-w4",
    kind: "Incomplete: declines and gaps",
    concerns: [
      {
        place: ["Left wrist"],
        answers: [["mechanism", "Declined"], ["onset", "Days ago", "3 days ago"], ["spots", "Back"], ["symptoms", "Bruising"], ["limits", "Typing"]],
      },
    ],
    shorthand: [],
    expected: ["What happened: declined to answer.", "Symptoms started about 3 days ago.", "Difficulty with typing."],
  },
];

export interface Measured {
  presses: number;
  typed: number; // characters
  scrolls: number;
  scrolled: number; // pixels, by hand
  questions: number;
}

// Presses what is on the screen, and counts what it costs. Scrolling happens only when the
// next control is out of reach, by as little as needed.
export class Hand {
  count: Measured = { presses: 0, typed: 0, scrolls: 0, scrolled: 0, questions: 0 };
  constructor(private page: Page) {}

  async reach(target: Locator) {
    const by = await target.evaluate((el) => {
      if (el.closest(".body-map")) return 0; // covers the page and fits the screen, which a test checks
      const box = el.getBoundingClientRect();
      const visible = (s: string) => {
        const x = document.querySelector<HTMLElement>(s);
        return x && x.offsetParent !== null ? x.getBoundingClientRect() : null;
      };
      const rail = visible(".rail");
      const bottom = Math.min(rail && !el.closest(".rail") ? rail.top : innerHeight, innerHeight);
      const top = el.closest(".rail, .visit-review") ? 0 : (visible(".rooming-bar")?.height ?? 72) + 8;
      if (box.bottom > bottom) return Math.ceil(box.bottom - bottom + 8);
      return box.top < top && scrollY > 0 ? Math.floor(box.top - top - 8) : 0;
    });
    if (!by) return;
    const before = await this.page.evaluate(() => scrollY);
    await this.page.evaluate((y) => scrollBy({ top: y, behavior: "instant" }), by);
    const moved = Math.abs((await this.page.evaluate(() => scrollY)) - before);
    if (moved < 4) return;
    this.count.scrolls += 1;
    this.count.scrolled += moved;
  }

  async press(target: Locator) {
    await expect(target).toBeVisible();
    await this.reach(target);
    await target.click();
    this.count.presses += 1;
    await this.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }

  async type(target: Locator, text: string) {
    await this.reach(target);
    if (!(await target.evaluate((el) => el === document.activeElement))) {
      await target.click();
      this.count.presses += 1;
    }
    await this.page.keyboard.type(text);
    this.count.typed += text.length;
  }

  // Brings a question up the way a person would: the pad it is on, or the button that opens it.
  async question(id: string): Promise<Locator> {
    const row = this.page.locator(`#q-${id}`);
    if (await row.isVisible()) return row;
    const LABEL: Record<string, string> = { "seen-date": "Evaluation date", told: "What they were told", onset: "Symptom onset" };
    const PAD: Record<string, string> = {
      mechanism: "Injury", details: "Injury", "injury-date": "Injury", onset: "Injury", "since-surgery": "Injury",
      treatments: "Treatments", response: "Treatments",
    };
    const BEFORE = ["prior", "surgery", "surgery-date", "seen", "seen-date", "imaging", "records", "told"];
    const opener = LABEL[id] && this.page.locator(".tucked").getByRole("button", { name: LABEL[id], exact: true });
    if (!(opener && (await opener.isVisible())) && (await this.page.locator(".rail").isVisible())) {
      const pad = BEFORE.includes(id) ? "Prior care" : (PAD[id] ?? "Symptoms");
      const tab = this.page.locator(".rail").getByRole("button", { name: new RegExp(`^${pad}`) });
      if ((await tab.getAttribute("aria-current")) !== "step") await this.press(tab);
    }
    if (opener && !(await row.isVisible())) await this.press(opener);
    return row;
  }

  async answer(key: string, options: string[]) {
    const [id, how] = key.split(":");
    const row = await this.question(id);
    this.count.questions += 1;
    if (how === "date") {
      await this.press(row.getByRole("button", { name: "Date", exact: true }));
      return this.type(row.getByRole("textbox").first(), options[0]);
    }
    if (how) {
      const differs = row.getByRole("button", { name: "Differs" });
      if ((await differs.getAttribute("aria-expanded")) === "false") await this.press(differs);
      const NAME: Record<string, string> = { ice: "Ice", therapy: "Therapy or exercise" };
      return this.press(row.getByRole("group", { name: `Response to ${NAME[how]}` }).getByRole("button", { name: options[0] }));
    }
    for (const option of options) {
      if (["Unsure", "Declined"].includes(option)) await this.press(row.getByRole("button", { name: /^More answers/ }));
      const exact = new RegExp(`^${option.replace(".", "\\.")}( \\d+ \\w+ \\d{4})?$`);
      await this.press(row.getByRole("button", { name: exact }).first());
    }
  }

  async run(journey: Journey) {
    for (const c of journey.concerns) {
      for (const p of c.place)
        await this.press(
          p === "Add"
            ? this.page.locator(".concern-add")
            : p === "Confirm"
              ? this.page.locator(".is-confirm")
              : this.page.locator(".visit").getByRole("button", { name: new RegExp(`^${p}( Primary)?$`) }).first(),
        );
      if (c.relation) await this.press(this.page.getByRole("button", { name: c.relation, exact: true }));
      for (const [id, ...options] of c.answers) await this.answer(id, options);
      for (const [id, text] of c.words ?? []) await this.type((await this.question(id)).getByRole("textbox"), text);
    }
  }
}
