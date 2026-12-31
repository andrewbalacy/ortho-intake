import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildPreview } from "@/lib/intake/preview";
import { allQuestionsFor, questionsFor, STEPS } from "@/lib/intake/questions";
import { REGIONS } from "@/lib/intake/regions";
import { isVisit } from "@/lib/intake/store";
import { eventIn, readLine, regionsIn } from "@/lib/intake/shorthand";
import type { Answer, Group, Side, Visit } from "@/lib/intake/types";
import {
  addConcern,
  addNote,
  answerIn,
  asked,
  choose,
  chooseEach,
  concernOf,
  confirmReason,
  emptyVisit,
  markSeparate,
  needsRelation,
  openQuestions,
  questionsIn,
  relatedTo,
  removeConcern,
  setAnswer,
  setAside,
  setPlace,
  setPrimary,
  setState,
  setWhen,
  setWords,
  share,
  unshare,
} from "@/lib/intake/visit";
import { daysBefore, describeWhen, readWhen, validDate } from "@/lib/intake/when";
import { registrationOf } from "@/lib/simulation/registration";
import { SIMULATED_TODAY as TODAY } from "@/lib/simulation/today";
import type { Visit as Said } from "@/lib/simulation/visit";

// ---- Helpers that do what a press on the screen does

const start = (region = "knee", side: Side | undefined = "left") =>
  addConcern(emptyVisit("sim-k4"), { region, side }).visit;
const question = (visit: Visit, id: string, concern = "c1") => {
  const q = questionsIn(visit, concernOf(visit, concern)!).find((x) => x.id === id);
  if (!q) throw new Error(`${id} does not apply to ${concern}`);
  return q;
};
const answer = (visit: Visit, id: string, concern = "c1") =>
  answerIn(visit, concernOf(visit, concern)!, question(visit, id, concern));
const put = (visit: Visit, id: string, change: (a: Answer | undefined) => Answer | undefined, concern = "c1") => {
  const q = question(visit, id, concern);
  return setAnswer(visit, concern, q, change(answer(visit, id, concern)));
};
const press = (visit: Visit, id: string, option: string, concern = "c1", deny = false) =>
  put(visit, id, (a) => choose(question(visit, id, concern), a, option, { deny }), concern);
const type = (line: string, visit = emptyVisit("sim-k4"), concern?: string) => readLine(line, visit, concern, TODAY);
const preview = (visit: Visit) => buildPreview(visit, undefined, []);
const texts = (visit: Visit, concern = 0) => preview(visit).concerns[concern].lines.map((l) => l.text);
const topics = (visit: Visit, concern = 0) => preview(visit).concerns[concern].open.map((o) => o.topic);

const ELEANOR =
  "l knee, slipped on ice yesterday, medial, swelling, diff wb, denies n/t legs, ice tylenol ibu min relief";

describe("a new visit", () => {
  it("holds no answers and no negatives", () => {
    const visit = start();
    expect(visit.concerns[0].answers).toEqual({});
    expect(texts(visit)).toEqual([]);
    expect(topics(visit)).toContain("numbness or tingling in the legs");
    expect(JSON.stringify(preview(visit).concerns)).not.toMatch(/denies/i);
  });

  it("asks in the approved rooming order, for every region and side", () => {
    const order = STEPS.map((s) => s.id);
    for (const region of REGIONS)
      for (const side of ["left", "right", "both", undefined] as const) {
        const concern = { id: "x", region: region.id, side, answers: {}, shared: {}, notes: [] };
        const steps = questionsFor({ concern, answer: () => undefined }).map((q) => order.indexOf(q.step));
        expect(steps).toEqual([...steps].sort((a, b) => a - b));
        expect(new Set(steps).size).toBe(6);
      }
  });
});

describe("the question list", () => {
  const every = REGIONS.flatMap((r) =>
    (["left", "right", "both", undefined] as const).map((side) => ({
      id: "x", region: r.id, side, answers: {}, shared: {}, notes: [],
    })),
  );

  it("covers the ten approved regions", () => {
    expect(REGIONS.map((r) => r.id).sort()).toEqual(
      ["cervical", "elbow", "foot", "hand", "hip", "knee", "lumbar", "other", "shoulder", "wrist"],
    );
  });

  it("shares exactly the questions that say so", () => {
    for (const concern of every)
      for (const q of allQuestionsFor(concern)) {
        const groups = (["event", "care"] as Group[]).filter(
          (g) =>
            asked(
              {
                ...emptyVisit("p"),
                concerns: [
                  { ...concern, shared: { [g]: "y" } },
                  { ...concern, id: "y", answers: { mechanism: { state: "answered", picks: ["fall"] }, [q.id]: { state: "answered", picks: ["on-ice"] } } },
                ],
              },
              { ...concern, shared: { [g]: "y" } },
            ).answer(q.id) !== undefined,
        );
        expect([q.id, groups]).toEqual([q.id, q.group ? [q.group] : []]);
      }
  });

  it("names each option once in a question, and says what every negative covers", () => {
    for (const concern of every)
      for (const q of allQuestionsFor(concern)) {
        const ids = q.options.map((o) => o.id);
        expect(new Set(ids).size, `${concern.region} ${q.id}`).toBe(ids.length);
        for (const o of q.options.filter((x) => x.none)) expect(o.text, `${q.id}: ${o.id}`).toBeTruthy();
      }
  });

  it("offers no diagnosis, urgency or advice", () => {
    const words = JSON.stringify(every.flatMap(allQuestionsFor)).replace(/urgent.care/gi, "");
    const found = words.match(
      /\b(fractur\w*|sprain\w*|torn|tears?|\w*arthritis|tendin\w*|bursitis|sciatica|\w*pathy|infect\w*|cauda|red flags?|urgent|recommend\w*|should|triage|referr?\w*)\b/i,
    );
    expect(found?.[0]).toBeUndefined();
  });

  it("is the only place that knows a region: no screen names one", () => {
    const files = readdirSync("components/visit").map((f) => readFileSync(`components/visit/${f}`, "utf8"));
    const names = REGIONS.flatMap((r) => [r.id, r.noun]).filter((n) => n !== "other" && n !== "hand");
    for (const text of files)
      for (const name of names) expect(text).not.toMatch(new RegExp(`["'\`]${name}["'\`]`, "i"));
  });
});

describe("answers", () => {
  it("are taken back by a second press, which leaves the question not asked", () => {
    let visit = press(start(), "symptoms", "swelling");
    expect(texts(visit)).toEqual(["Reports swelling."]);
    visit = press(visit, "symptoms", "swelling");
    expect(answer(visit, "symptoms")).toBeUndefined();
    expect(topics(visit)).toContain("other symptoms");
  });

  it("never keep a negative beside what it contradicts", () => {
    let visit = press(start(), "limits", "no-limits");
    expect(answer(visit, "limits")?.state).toBe("denied");
    visit = press(visit, "limits", "stairs");
    expect(answer(visit, "limits")).toMatchObject({ state: "answered", picks: ["stairs"] });
    visit = press(visit, "limits", "no-limits");
    expect(answer(visit, "limits")).toMatchObject({ state: "denied", picks: ["no-limits"] });
  });

  it("record a no to one symptom without touching the others", () => {
    let visit = press(start(), "symptoms", "swelling");
    visit = press(visit, "symptoms", "buckling", "c1", true);
    expect(texts(visit)).toEqual(["Reports swelling, denies buckling."]);
    // A yes to it later takes the no away.
    visit = press(visit, "symptoms", "buckling");
    expect(texts(visit)).toEqual(["Reports swelling and buckling."]);
  });

  it("keep unsure, declined and not asked apart, with the patient's words", () => {
    let visit = put(start(), "prior", (a) => setWords(setState(a, "unsure"), "Something about arthritis once"));
    visit = put(visit, "surgery", (a) => setState(a, "declined"));
    const { lines } = preview(visit).concerns[0];
    expect(lines).toMatchObject([
      { text: expect.stringMatching(/unsure/), kind: "uncertain", words: "Something about arthritis once" },
      { text: "Prior surgery there: declined to answer.", kind: "uncertain" },
    ]);
    expect(topics(visit)).not.toContain("prior surgery there");
    expect(topics(visit)).toContain("whether evaluated elsewhere");
  });

  it("show an unsure answer to a follow-up as well", () => {
    let visit = press(start(), "mechanism", "fall");
    visit = put(visit, "details", (a) => setState(a, "unsure"));
    expect(texts(visit)).toEqual(["Fell.", "More about the injury: unsure."]);
  });

  it("can give each treatment its own response, starting from the one given for all", () => {
    let visit = start();
    for (const t of ["ice", "tylenol", "ibuprofen"]) visit = press(visit, "treatments", t);
    visit = press(visit, "response", "minimal");
    const all = ["ice", "tylenol", "ibuprofen"];
    visit = put(visit, "response", (a) => chooseEach(a, all, "ice", "good"));
    expect(texts(visit)).toEqual([
      "Tried ice (good relief), Tylenol (minimal relief) and ibuprofen (minimal relief).",
    ]);
    // One response for all replaces the separate ones.
    visit = press(visit, "response", "some");
    expect(texts(visit)).toEqual(["Tried ice, Tylenol and ibuprofen, some relief."]);
  });

  it("do not spread a response to a treatment that was not asked about", () => {
    let visit = press(press(start(), "treatments", "ice"), "treatments", "heat");
    visit = put(visit, "response", (a) => chooseEach(a, ["ice", "heat"], "ice", "good"));
    expect(texts(visit)).toEqual(["Tried ice (good relief) and heat (response not asked)."]);
  });
});

describe("numbness", () => {
  it("says which limb a no covers", () => {
    expect(texts(press(start(), "sensation", "none-left-leg"))).toEqual(["Denies numbness or tingling in the left leg."]);
    expect(texts(press(start(), "sensation", "none-either-leg"))).toEqual(["Denies numbness or tingling in either leg."]);
  });

  it("keeps its meaning when the side of the concern is corrected", () => {
    const visit = setPlace(press(start(), "sensation", "none-left-leg"), "c1", { side: "right" });
    expect(preview(visit).concerns[0].title).toBe("Right knee");
    expect(texts(visit)).toEqual(["Denies numbness or tingling in the left leg."]);
  });

  it("asks about the limb that belongs to the region", () => {
    const limb = (region: string) => question(start(region), "sensation").topic;
    expect(limb("wrist")).toContain("hands");
    expect(limb("cervical")).toContain("arms");
    expect(limb("foot")).toContain("feet");
    expect(questionsIn(start("lumbar", undefined), start("lumbar", undefined).concerns[0]).map((q) => q.id)).toContain("travels");
    expect(questionsIn(start(), start().concerns[0]).map((q) => q.id)).not.toContain("travels");
  });
});

describe("injury date and symptom onset", () => {
  it("are different questions, and neither fills the other", () => {
    const hurt = press(start(), "mechanism", "fall");
    expect(questionsIn(hurt, hurt.concerns[0]).map((q) => q.id)).toContain("injury-date");
    expect(questionsIn(hurt, hurt.concerns[0]).filter((q) => q.id === "onset")).toMatchObject([{ optional: true, tucked: true }]);
    expect(topics(hurt)).not.toContain("when symptoms started");
    const gradual = press(start(), "mechanism", "no-injury");
    expect(questionsIn(gradual, gradual.concerns[0]).map((q) => q.id)).toContain("onset");
    expect(questionsIn(gradual, gradual.concerns[0]).map((q) => q.id)).not.toContain("injury-date");
  });

  it("both stay when an injury is found after the onset was recorded", () => {
    let visit = put(start(), "onset", (a) => setWhen(a, { kind: "ago", unit: "week", count: 3 }));
    visit = press(visit, "mechanism", "fall");
    visit = put(visit, "injury-date", (a) => setWhen(a, { kind: "date", date: "2026-12-29" }));
    expect(texts(visit)).toEqual(["Fell.", "Injury date Dec 29, 2026.", "Symptoms started about 3 weeks ago."]);
  });

  it("set an injury date aside when the injury is taken back, and bring it back with it", () => {
    let visit = press(start(), "mechanism", "fall");
    visit = put(visit, "injury-date", (a) => setWhen(a, { kind: "date", date: "2026-12-29" }));
    visit = press(visit, "mechanism", "no-injury");
    expect(texts(visit).join()).not.toContain("Dec 29");
    expect(preview(visit).concerns[0].aside.map((a) => a.text).join()).toContain("Dec 29, 2026");
    visit = press(visit, "mechanism", "fall");
    expect(texts(visit)).toContain("Injury date Dec 29, 2026.");
  });
});

describe("related concerns", () => {
  const two = () => addConcern(type(ELEANOR).visit, { region: "wrist", side: "right" }).visit;

  it("share nothing until someone says that they are related", () => {
    const visit = two();
    expect(needsRelation(visit, visit.concerns[1])).toBe(true);
    expect(visit.concerns[1]).toMatchObject({ answers: {}, shared: {} });
    expect(texts(visit, 1)).toEqual([]);
    expect(preview(visit).concerns[1].unrelated).toBe(true);
  });

  it("share the fall, and the care only if that is confirmed too", () => {
    const fall = share(two(), "c2", "c1", ["event"]);
    expect(texts(fall, 1)).toEqual(["Fell, on ice.", "Injury date Dec 29, 2026."]);
    expect(topics(fall, 1)).toContain("what was tried");
    const both = share(two(), "c2", "c1", ["event", "care"]);
    expect(texts(both, 1)).toContain("Tried ice, Tylenol and ibuprofen, minimal relief.");
    // Never shared: what belongs to the knee alone.
    expect(texts(both, 1).join()).not.toMatch(/swelling|leg|inner/);
    expect(preview(both).concerns[1].sharedWith.event).toBe("Left knee");
  });

  it("follow a correction in both places, until they are answered separately", () => {
    let visit = share(two(), "c2", "c1", ["event"]);
    visit = put(visit, "injury-date", (a) => setWhen(a, { kind: "date", date: "2026-12-28" }), "c2");
    expect(texts(visit, 0)).toContain("Injury date Dec 28, 2026.");
    visit = unshare(visit, "c2", "event");
    visit = put(visit, "injury-date", (a) => setWhen(a, { kind: "date", date: "2026-12-20" }), "c2");
    expect(texts(visit, 0)).toContain("Injury date Dec 28, 2026.");
    expect(texts(visit, 1)).toContain("Injury date Dec 20, 2026.");
  });

  it("marked as separate share nothing and are not asked again", () => {
    const visit = markSeparate(two(), "c2");
    expect(needsRelation(visit, visit.concerns[1])).toBe(false);
    expect(texts(visit, 1)).toEqual([]);
  });

  it("keep the shared answers when the concern that held them is removed", () => {
    let visit = share(two(), "c2", "c1", ["event", "care"]);
    visit = addConcern(visit, { region: "shoulder", side: "right" }).visit;
    visit = share(visit, "c3", "c2", ["event"]);
    expect(relatedTo(visit, visit.concerns[2])).toHaveLength(1); // one fall, not two
    visit = removeConcern(visit, "c1");
    expect(visit.primary).toBe("c2");
    expect(texts(visit, 0)).toEqual(expect.arrayContaining(["Fell, on ice.", "Injury date Dec 29, 2026."]));
    expect(texts(visit, 1)).toEqual(["Fell, on ice.", "Injury date Dec 29, 2026."]);
    expect(visit.concerns.every((c) => Object.values(c.shared).every((id) => concernOf(visit, id!)))).toBe(true);
  });

  it("never loop when two concerns are linked in both directions", () => {
    const visit = share(share(two(), "c2", "c1", ["event"]), "c1", "c2", ["event"]);
    expect(texts(visit, 0)).toContain("Fell, on ice.");
    expect(texts(visit, 1)).toContain("Fell, on ice.");
  });

  it("list the primary concern first", () => {
    expect(preview(setPrimary(two(), "c2")).concerns.map((c) => [c.title, c.primary])).toEqual([
      ["Right wrist", true],
      ["Left knee", false],
    ]);
  });
});

describe("typed shorthand", () => {
  it("records Eleanor's knee from one line", () => {
    const { visit, kept } = type(ELEANOR);
    expect(kept).toEqual([]);
    expect(preview(visit).concerns[0].title).toBe("Left knee");
    expect(texts(visit)).toEqual([
      "Fell, on ice.",
      "Injury date Dec 29, 2026.",
      "Pain: inner side.",
      "Reports swelling.",
      "Difficulty with bearing weight.",
      "Denies numbness or tingling in either leg.",
      "Tried ice, Tylenol and ibuprofen, minimal relief.",
    ]);
    // Only what was typed. The gaps stay gaps.
    expect(topics(visit)).toEqual(["prior problems or injuries there", "prior surgery there", "whether evaluated elsewhere"]);
  });

  it("stores the same answers as pressing them", () => {
    let pressed = start();
    pressed = press(pressed, "mechanism", "fall");
    pressed = press(pressed, "details", "on-ice");
    pressed = put(pressed, "injury-date", (a) => setWhen(a, { kind: "date", date: daysBefore(TODAY, 1) }));
    pressed = press(pressed, "spots", "knee-inner");
    pressed = press(pressed, "symptoms", "swelling");
    pressed = press(pressed, "limits", "bearing-weight");
    pressed = press(pressed, "sensation", "none-either-leg");
    for (const t of ["ice", "tylenol", "ibuprofen"]) pressed = press(pressed, "treatments", t);
    pressed = press(pressed, "response", "minimal");
    const typed = JSON.parse(JSON.stringify(type(ELEANOR).visit), (k, v) => (k === "line" ? undefined : v));
    expect(typed.concerns).toEqual(pressed.concerns);
  });

  it("keeps the line behind each answer", () => {
    expect(preview(type(ELEANOR).visit).concerns[0].lines[0].typed).toContain("slipped on ice yesterday");
  });

  it.each([
    ["l knee, swelling gone now", "swelling"],
    ["r ankle, can walk with a limp", "walking"],
    ["l knee, husband has arthritis", "arthritis"],
    ["l knee, xyzzy", "xyzzy"],
  ])("keeps what it is not sure of as a note: %s", (line) => {
    const { visit, kept } = type(line);
    expect(kept.length).toBeGreaterThan(0);
    const reported = preview(visit).concerns[0].lines.map((l) => l.text).join();
    expect(reported).not.toMatch(/swelling|walking|arthritis|xyzzy/i);
    expect(preview(visit).concerns[0].notes.length).toBeGreaterThan(0);
  });

  it("does not turn a no into a yes", () => {
    const { visit } = type("l knee, no swelling, denies buckling, no injury");
    expect(texts(visit).join()).toMatch(/denies swelling|swelling or buckling/i);
    expect(texts(visit).join()).not.toMatch(/reports/i);
  });

  it("does not read laterality into a region that has none, or guess a side", () => {
    expect(type("low back").visit.concerns[0].side).toBeUndefined();
    const { visit } = type("knee, swelling");
    expect(visit.concerns[0].side).toBeUndefined();
    expect(preview(visit).concerns[0].noSide).toBe(true);
  });

  it("shares the fall and the care only when both are typed", () => {
    const knee = type(ELEANOR);
    const fall = type("r wrist, same fall, diff gripping", knee.visit, knee.concernId).visit;
    expect(texts(fall, 1)).toEqual(["Fell, on ice.", "Injury date Dec 29, 2026.", "Difficulty with gripping."]);
    const both = type("r wrist, same fall, same care", knee.visit, knee.concernId).visit;
    expect(texts(both, 1)).toContain("Tried ice, Tylenol and ibuprofen, minimal relief.");
    const care = type("r wrist, same care", knee.visit, knee.concernId);
    expect(texts(care.visit, 1)).toEqual([]);
    expect(care.kept).toHaveLength(1);
  });

  it("only offers what the front desk wrote, region and side", () => {
    expect(regionsIn("Slipped on ice, left knee and right wrist hurt")).toMatchObject([
      { region: "knee", side: "left" },
      { region: "wrist", side: "right" },
    ]);
  });
});

describe("what the front desk wrote", () => {
  const confirm = (id: string) => {
    const { reason } = registrationOf(id)!;
    return confirmReason(emptyVisit(id), regionsIn(reason), eventIn(reason)).visit;
  };

  it("can be confirmed in one press, and still asks whether two places are related", () => {
    const visit = confirm("sim-k4");
    expect(preview(visit).concerns.map((c) => c.title)).toEqual(["Left knee", "Right wrist"]);
    expect(texts(visit, 0)).toEqual(["Fell, on ice."]);
    expect(texts(visit, 1)).toEqual([]);
    expect(preview(visit).concerns[1].unrelated).toBe(true);
    expect(preview(visit).concerns[0].lines[0]).toMatchObject({ confirmed: true });
    // A correction is the person's own answer.
    expect(answer(press(visit, "mechanism", "twist"), "mechanism")).not.toHaveProperty("confirmed");
  });

  it("offers a cause only when it names exactly one and denies nothing", () => {
    expect(eventIn("Rolled my ankle at practice").map((e) => e.option)).toEqual(["twist"]);
    expect(eventIn("Slipped in the shower, hit my head and hurt my wrist")).toEqual([]);
    expect(eventIn("Did not fall, knee hurts")).toEqual([]);
    expect(eventIn("Maybe twisted it")).toEqual([]);
    expect(eventIn("Left knee has been hurting for months")).toEqual([]);
  });

  it("does not take every word for a body part", () => {
    expect(regionsIn("Shoulder popped out again, back in now").map((r) => r.region)).toEqual(["shoulder"]);
    expect(regionsIn("Threw my back out").map((r) => r.region)).toEqual(["lumbar"]);
  });
});

describe("times", () => {
  it("stay as exact or as approximate as they were given", () => {
    expect(describeWhen({ kind: "ago", unit: "month", count: 4 })).toBe("about 4 months ago");
    expect(describeWhen({ kind: "ago", unit: "year" })).toBe("years ago, number not given");
    expect(readWhen(["yesterday"], TODAY)?.when).toEqual({ kind: "date", date: "2026-12-29" });
    expect(readWhen(["3", "weeks", "ago"], TODAY)?.when).toEqual({ kind: "ago", unit: "week", count: 3 });
    expect(readWhen(["since", "2021"], TODAY)?.when).toEqual({ kind: "date", date: "2021" });
  });
  it("refuse impossible and future dates", () => {
    for (const date of ["2026-02-30", "2026-12-31", "2027"]) expect(validDate(date, TODAY)).toBeUndefined();
    expect(readWhen(["2", "weeks"], TODAY)).toBeNull(); // may be how long something lasted
  });
});

describe("the review", () => {
  it("changes the moment an answer does", () => {
    let visit = type(ELEANOR).visit;
    visit = press(visit, "spots", "knee-inner");
    visit = press(visit, "spots", "knee-outer");
    expect(texts(visit)).toContain("Pain: outer side.");
    expect(texts(visit).join()).not.toContain("inner");
  });

  it("points every line at an answer that exists", () => {
    let visit = addConcern(type(`${ELEANOR}, uc yesterday xr`).visit, { region: "wrist", side: "right" }).visit;
    visit = share(visit, "c2", "c1", ["event", "care"]);
    for (const c of preview(visit).concerns)
      for (const line of c.lines) expect(answer(visit, line.question, c.id)).toBeDefined();
  });

  it("keeps the front desk's side beside the patient's when they differ", () => {
    const reg = registrationOf("sim-s4")!;
    expect(reg).toMatchObject({ reason: "Left shoulder pain", side: "left", by: "front-desk" });
    const { visit } = addConcern(emptyVisit("sim-s4"), { region: "shoulder", side: "right" });
    const [c] = buildPreview(visit, reg, ["shoulder"]).concerns;
    expect(c.title).toBe("Right shoulder");
    expect(c.sideConflict).toMatch(/left/i);
  });

  it("lists notes as notes, and in a removed concern no longer", () => {
    const visit = addNote(start(), "c1", "Uses a cane");
    expect(preview(visit).concerns[0].notes).toMatchObject([{ text: "Uses a cane" }]);
    expect(preview(removeConcern(visit, "c1")).concerns).toEqual([]);
  });
});

// The prepared visits are the answer key. Only this test reads them. It enters each one the
// way a person would, and checks that nothing said is lost and nothing unsaid appears.
describe("all 24 prepared visits", () => {
  const DIR = "data/simulation/v1/visits";
  const files = readdirSync(DIR);
  const said = files.map((f): Said => JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")));
  const REGION: Record<string, string> = {
    "lumbar spine": "lumbar", "cervical spine": "cervical", ankle: "foot", thumb: "hand", finger: "hand", fingers: "hand",
  };
  const QUESTION: Record<string, string> = {
    mechanism: "mechanism", onset: "onset", location: "spots", symptoms: "symptoms", function: "limits",
    "numbness-tingling": "sensation", "prior-problems": "prior", "prior-surgery": "surgery",
  };

  it("are 24", () => expect(files).toHaveLength(24));

  it.each(said)("$patientId can be recorded in full", (key) => {
    let visit = emptyVisit(key.patientId);
    for (const c of key.concerns) {
      const region = REGION[c.region] ?? (REGIONS.some((r) => r.id === c.region) ? c.region : "other");
      const added = addConcern(visit, { region, side: c.side, ...(region === c.region ? {} : { area: c.region }) });
      visit = added.visit;
      for (const a of c.answers) {
        if (a.state === "not-asked") continue;
        const id = QUESTION[a.question];
        const q = question(visit, id, added.id);
        const none = q.options.find((o) => o.none);
        const words = a.words ?? a.value ?? a.scope;
        visit = put(
          visit,
          id,
          () =>
            setWords(
              a.state === "denied" && none
                ? choose(q, undefined, none.id)
                : a.state === "unsure" || a.state === "declined"
                  ? setState(undefined, a.state)
                  : undefined,
              words ?? "",
            ),
          added.id,
        );
      }
      const seen = preview(visit).concerns.find((x) => x.id === added.id)!;
      const open = openQuestions(visit, concernOf(visit, added.id)!).map((q) => q.id);
      for (const a of c.answers) {
        const line = seen.lines.find((l) => l.question === QUESTION[a.question]);
        if (a.state === "not-asked") {
          expect(line).toBeUndefined();
          expect(open).toContain(QUESTION[a.question]);
        } else {
          expect(line?.words ?? line?.text).toContain(a.words ?? a.value ?? a.scope ?? "");
          expect(line?.kind).toBe(
            a.state === "denied" ? "denied" : a.state === "answered" ? "reported" : "uncertain",
          );
        }
      }
      expect(setAside(visit, concernOf(visit, added.id)!)).toEqual([]);
    }
    expect(visit.concerns).toHaveLength(key.concerns.length);
  });

  it("give the app nothing but what the front desk wrote", () => {
    const given = JSON.parse(readFileSync("data/simulation/v1/registrations.json", "utf8"));
    expect(given).toEqual(Object.fromEntries(said.map((v) => [v.patientId, v.registration])));
  });
});

describe("a corrected place", () => {
  it("sets aside what was said about the first place, and brings it back with it", () => {
    let visit = press(start(), "spots", "knee-inner");
    visit = press(visit, "surgery", "no-surgery");
    visit = press(visit, "prior", "none-prior");
    const right = setPlace(visit, "c1", { side: "right" });
    expect(texts(right)).toEqual(["Pain: inner side."]);
    expect(topics(right).join()).toMatch(/surger/);
    const aside = preview(right).concerns[0].aside.map((a) => a.text).join();
    expect(aside).toMatch(/left knee/);
    expect(aside).not.toMatch(/right knee/);
    const hip = setPlace(visit, "c1", { region: "hip" });
    expect(texts(hip)).toEqual([]);
    expect(preview(hip).concerns[0].aside.map((a) => a.text).join()).toMatch(/inner side/i);
    expect(texts(setPlace(right, "c1", { side: "left" }))).toEqual(texts(visit));
  });
});

describe("a concern's own answers", () => {
  const both = () => {
    let visit = press(start(), "mechanism", "fall");
    visit = addConcern(visit, { region: "wrist", side: "right" }).visit;
    visit = press(visit, "mechanism", "twist", "c2");
    return share(visit, "c2", "c1", ["event"]);
  };
  it("are in effect again when it is answered separately", () => {
    expect(texts(both(), 1)).toEqual(["Fell."]);
    expect(texts(unshare(both(), "c2", "event"), 1)).toEqual(["Twisted it."]);
  });
  it("are still listed when it takes over the shared ones", () => {
    const left = preview(removeConcern(both(), "c1")).concerns[0];
    expect(left.lines.map((l) => l.text)).toEqual(["Fell."]);
    expect(left.aside.map((a) => a.text)).toEqual(["Twisted it"]);
  });
});

it("completes a place without setting its answers aside", () => {
  const visit = press(start("knee", undefined), "surgery", "no-surgery");
  const unnamed = { ...visit, concerns: visit.concerns.map((c) => ({ ...c, side: undefined })) };
  const open = press({ ...unnamed, concerns: unnamed.concerns.map((c) => ({ ...c, answers: {} })) }, "surgery", "no-surgery");
  expect(texts(setPlace(open, "c1", { side: "left" }))).toEqual(["Denies prior surgery on the left knee."]);
});

it("keeps an answer that was set aside when the question is answered again", () => {
  let visit = setPlace(press(start(), "surgery", "no-surgery"), "c1", { side: "right" });
  visit = press(visit, "surgery", "had-surgery");
  expect(preview(visit).concerns[0].aside.map((a) => a.text).join()).toMatch(/left knee/);
  expect(texts(visit)).toEqual(["Reports prior surgery on the right knee."]);
});

it("moves the event to the concern it is shared with, if only the later one has it", () => {
  const first = type("l knee, r wrist", undefined).visit;
  const shared = share(press(first, "mechanism", "fall", "c2"), "c2", "c1", ["event"]);
  expect([texts(shared, 0), texts(shared, 1)]).toEqual([["Fell."], ["Fell."]]);
  // And it goes back if that was a mistake.
  const apart = unshare(shared, "c2", "event");
  expect([texts(apart, 0), texts(apart, 1)]).toEqual([[], ["Fell."]]);
});

it("does not carry a response over to another treatment", () => {
  let visit = press(press(start(), "treatments", "tylenol"), "response", "no-relief");
  visit = press(press(visit, "treatments", "tylenol"), "treatments", "ice");
  expect(texts(visit)).toEqual(["Tried ice."]);
  expect(topics(visit)).toContain("whether treatment helped");
  expect(texts(press(press(visit, "treatments", "ice"), "treatments", "tylenol"))).toEqual(["Tried Tylenol (no relief)."]);
});

it("does not extend a response to a treatment added later", () => {
  let visit = press(press(start(), "treatments", "ice"), "response", "good");
  visit = press(visit, "treatments", "injection");
  expect(texts(visit)).toEqual(["Tried ice (good relief) and injection (response not asked)."]);
});

describe("shorthand that is not fully understood", () => {
  const read = (line: string) => {
    const { visit, kept, items } = type(line);
    return { said: texts(visit), kept: kept.map((k) => k.text), items };
  };

  // Each of these once recorded something nobody said.
  it.each([
    "l knee, pain not from a fall",
    "l knee, almost fell",
    "l knee, brother fell yesterday",
    "l knee, fell asleep on it",
    "l knee, slipped disc",
    "l knee, twisted r knee",
    "l knee, no swelling and buckling",
    "l knee, swelling no buckling",
    "l knee, denies locking",
    "l knee, no pain medial",
    "l knee, chronic pain",
    "l knee, ongoing pain x 3 years",
    "l knee, pain 7/10",
    "l knee, 7/10",
    "l knee, no surgery 2015",
    "l knee, seen 12/20",
    "l knee, mri last week",
    "l knee, tried pt",
    "l knee, pain with twisting",
    "l knee, pain with lifting",
    "l knee, pain at rest",
    "l knee, worse after surgery",
    "l knee, swelling?",
    "l knee, mom has arthritis",
    "l knee, denies r knee pain",
    "l knee, stairs",
    "l knee, no relief",
    "low back, radiates down left leg to foot",
    "neck, no neck stiffness",
  ])("keeps the words and records nothing: %s", (line) => {
    expect(read(line)).toMatchObject({ said: [], kept: [line.split(", ")[1]], items: [{ question: "Concern" }] });
  });

  // What each line may say, and nothing more.
  it.each<[string, string[]]>([
    ["l knee, denies fevers, chills, swelling, bruising", []],
    ["l knee, denies swelling, stiffness, bruising", ["Denies swelling."]],
    ["l knee, denies locking, swelling", []],
    ["l knee, denies injury, surgery", ["Denies injury."]],
    ["l knee, denies surgery, injections", ["Denies prior surgery on the left knee."]],
    ["l knee, has not tried ice, tylenol", []],
    ["l knee, denies fall, mva", []],
    ["l knee, no er, uc", []],
    ["l knee, seen at uc and er", []],
    ["low back, pain down r leg and l leg", []],
    ["l knee, no swelling with bruising", []],
    ["l knee, fell yesterday, twisted knee", ["Fell.", "Injury date Dec 29, 2026."]],
    ["l knee, slipped, hit knee", ["Fell."]],
    ["l knee, twisted ankle", []],
    ["l knee, rolled car yesterday", []],
    ["r shoulder, slipped out of place", []],
    ["l knee, fell at store went to dr yesterday", ["Fell."]],
    ["l knee, fell skiing now 8/10", ["Fell."]],
    ["l knee, fell getting off work", ["Fell."]],
    ["l knee, saw dr smith, 12/20", []],
    ["l knee, pain today", []],
    ["l knee, s/p surgery 12/1", []],
    ["l knee, seen at uc, mri 2020", ["Evaluated at an urgent care clinic."]],
    ["l knee, has pcp", []],
    ["l knee, has surgery 1/15", []],
    ["l knee, declined surgery", []],
    ["l knee, fell, on ice", ["Fell, on ice."]],
    ["l knee, at rest", []],
    ["l elbow, no hard lifting", []],
    ["r hand, a little swelling", []],
    ["l calf, tingling l foot", []],
    ["l knee, sore back", []],
    ["l knee, pain in back of knee", []],
    ["l knee, toe touch weight bearing", []],
    ["r hip, back to work", []],
    ["l shoulder, back in, sling, swelling", []],
    ["l knee, seen at uc, no disc", ["Evaluated at an urgent care clinic."]],
    ["l foot, outer", ["Pain: outer side of the foot or ankle."]],
    ["l knee, denies hip pain, back pain", []],
    ["l knee, hasn't had swelling, bruising", []],
    ["l knee, allergic to ibuprofen, tylenol", []],
    ["l knee, told to rest, ice, brace", []],
    ["l knee, considering injections, surgery", []],
    ["l knee, ice good relief, massage, no relief", ["Tried ice, good relief."]],
    ["r shoulder, r hand dominant", []],
    ["l knee, denies weakness, numbness, difficulty walking", []],
    ["l knee, fell, swelling, since yesterday", ["Fell.", "Symptoms started Dec 29, 2026.", "Reports swelling."]],
    ["l knee, fell, x 3 days", ["Fell."]],
    ["l knee, no swelling, yesterday", ["Denies swelling."]],
    ["l knee, ice, nothing tried", ["Tried ice."]],
    // Still read, because they can mean one thing.
    ["l knee, denies swelling, reports bruising", ["Reports bruising, denies swelling."]],
    ["l knee, no injury, lateral, swelling", ["Denies injury.", "Pain: outer side.", "Reports swelling."]],
    ["l knee, trouble with stairs", ["Difficulty with stairs."]],
    ["l knee, pt fell yesterday", ["Fell.", "Injury date Dec 29, 2026."]],
  ])("reads no more than was said: %s", (line, said) => {
    const { visit, kept } = type(line);
    expect(visit.concerns).toHaveLength(1);
    expect(texts(visit)).toEqual(said);
    // Every clause is either in the review or kept.
    if (!said.length) expect(kept).toHaveLength(line.split(", ").length - 1);
  });

  it("reads one finger as a concern", () => {
    const { visit, kept } = type("l middle finger, jammed yesterday, swelling");
    expect(preview(visit).concerns.map((c) => c.title)).toEqual(["Left middle finger"]);
    expect(kept).toEqual([]);
  });

  it("opens a knee beside a back", () => {
    const { visit } = type("lbp, l knee pain, stiff");
    expect(visit.concerns.map((c) => c.region)).toEqual(["lumbar", "knee"]);
    expect(texts(visit, 0).join()).not.toMatch(/stiff/);
  });

  it("applies one event to every place named with it, and leaves the rest open", () => {
    const { visit, kept } = type("l knee and r wrist, fell yesterday, swelling");
    for (const i of [0, 1]) expect(texts(visit, i)).toEqual(["Fell.", "Injury date Dec 29, 2026."]);
    expect(needsRelation(visit, visit.concerns[1])).toBe(true);
    expect(kept.map((k) => k.text)).toEqual(["swelling"]);
  });

  it("asks which knee when both are open", () => {
    const { visit } = type("l knee, swelling, r knee, bruising");
    expect(type("knee stiffness", visit).kept.map((k) => k.text)).toEqual(["knee stiffness"]);
    expect(texts(type("l knee pain and r wrist pain").visit, 1)).toEqual(["Pain: exact spot not recorded."]);
  });

  it("does not decide what follows a denial", () => {
    expect(read("l knee, no swelling, buckling")).toMatchObject({ said: ["Denies swelling."], kept: ["buckling"] });
    expect(read("l knee, no swelling or buckling").said).toEqual(["Denies swelling or buckling."]);
  });

  it("puts each time with what it is said about", () => {
    expect(read("l knee, fell 12/20, surgery 2015, pain x 3 weeks").said).toEqual([
      "Fell.",
      "Injury date Dec 20, 2026.",
      "Symptoms started about 3 weeks ago.",
      "Pain: exact spot not recorded.",
      "Reports prior surgery on the left knee.",
      "Surgery date 2015.",
    ]);
    expect(read("l knee, ice, helped yesterday")).toMatchObject({ said: ["Tried ice."], kept: ["helped yesterday"] });
  });

  it("gives each treatment only its own response", () => {
    expect(read("l knee, tylenol no relief, ice good relief").said).toEqual(["Tried Tylenol (no relief) and ice (good relief)."]);
    expect(read("l knee, ice, tylenol no relief").said).toEqual(["Tried ice (response not asked) and Tylenol (no relief)."]);
  });

  it("does not lose a more exact place", () => {
    expect(read("r foot, heel pain").said.join()).toMatch(/heel/);
    expect(read("r foot pain, r heel pain").kept).toEqual(["r heel pain"]);
    expect(read("low back, pain radiates to r leg").said.join()).toMatch(/right leg/);
  });

  it("says when an answer counts for another concern too", () => {
    const { visit } = type("l knee fell yesterday, r wrist same fall");
    const { items } = type("fell on ice", visit, "c2");
    expect(items.map((i) => i.text).join()).toMatch(/for left knee too/);
  });

  it("offers a cause only from a sentence that starts with it", () => {
    for (const text of ["Daughter fell; left knee pain", "Left knee pain, fell asleep on couch", "Slipped disc years ago", "Fell, denies hitting head"])
      expect(eventIn(text)).toEqual([]);
    expect(eventIn("Slipped and fell on ice").map((e) => e.option)).toEqual(["fall", "on-ice"]);
  });
});

describe("a damaged saved visit", () => {
  const good = press(start(), "mechanism", "fall");
  it("is recognized, whatever is wrong with it", () => {
    expect(isVisit(JSON.parse(JSON.stringify(type(ELEANOR).visit)))).toBe(true);
    const [c] = good.concerns;
    for (const concerns of [
      [null],
      [{ ...c, region: "tail" }],
      [{ ...c, answers: { mechanism: { state: "answered" } } }],
      [{ ...c, answers: { mechanism: { state: "answered", picks: ["unknown"] } } }],
      [{ ...c, answers: { surprise: { state: "answered", picks: [] } } }],
      [{ ...c, answers: { onset: { state: "answered", picks: [], when: { kind: "date", date: 5 } } } }],
      [{ ...c, shared: { event: "c9" } }],
      [{ ...c, notes: [{ text: "x" }] }],
      [c, c],
      [{ ...c, region: "other", side: undefined, area: "" }],
      [{ ...c, answers: { mechanism: { state: "answered", picks: [] } } }],
      [{ ...c, answers: { mechanism: { state: "answered", picks: ["ice"] } } }],
      [{ ...c, answers: { onset: { state: "answered", picks: [], when: { kind: "date", date: "2026-99-99" } } } }],
      [{ ...c, answers: { onset: { state: "answered", picks: [], when: { kind: "date", date: "2027-01-01" } } } }],
      [{ ...c, id: "c7" }],
      [{ ...c, shared: { event: "c1" } }],
    ])
      expect(isVisit({ ...good, concerns })).toBe(false);
    expect(isVisit({ ...good, next: "2" })).toBe(false);
  });
});
