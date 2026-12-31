import { beforeEach, describe, expect, it, vi } from "vitest";
import * as desk from "@/lib/intake/desk";
import { factsOf, MORE_PARTS, PARTS, partOf, pickPart, setEstablished, setEvent, setFlag, setSame, setSeen, staffItems } from "@/lib/intake/desk";
import { checkedFacts, checkOf, correct, discard, leftOpen, settleUnused, verify } from "@/lib/intake/handoff";
import { writeHpi, hpiText } from "@/lib/intake/hpi";
import { buildPreview } from "@/lib/intake/preview";
import { titleOf } from "@/lib/intake/questions";
import { isVisit } from "@/lib/intake/store";
import type { Began, Cause, DeskAnswers, DeskEntry, Visit } from "@/lib/intake/types";
import { addConcern, concernOf, emptyVisit, needsRelation, questionsIn, resetConcern, setAnswer, setAside, share } from "@/lib/intake/visit";

type Pick = [part: string, side?: "left" | "right" | "both" | "unsure"];
function answers(places: Pick[], what?: Cause, when?: Began, more: (a: DeskAnswers) => DeskAnswers = (a) => a): DeskAnswers {
  let a: DeskAnswers = { complaints: [], events: {} };
  for (const [part, side] of places) a = pickPart(a, part, side);
  if (what || when) a = setEvent(a, "all", { ...(what ? { what } : {}), ...(when ? { when } : {}) });
  return more(a);
}
const entryOf = (a: DeskAnswers): DeskEntry => ({ answers: a, at: "2026-12-30T15:42:00.000Z", readBack: "patient" });
const lines = (a: DeskAnswers) => factsOf(a).map((f) => f.text);
const hpi = (v: Visit) => hpiText(writeHpi(v));
const visit = () => emptyVisit("sim-x");
const ELEANOR = answers([["knee", "left"], ["wrist", "right"]], "fall", "yesterday", (a) => ({
  ...setSeen(setSame(a, "yes"), "yes", "urgent-care", "yesterday"),
  words: "Slipped on ice, left knee and right wrist hurt",
}));

describe("the front desk's summary", () => {
  it("reads as short plain lines", () => {
    expect(lines(ELEANOR)).toEqual([
      "Left knee and right wrist",
      "From the same incident",
      "Fall on ice",
      "Happened yesterday (Dec 29)",
      "Previously evaluated at urgent care, yesterday (Dec 29)",
      "Established with our providers: not asked",
    ]);
  });

  it("does not call a recent problem an injury", () => {
    expect(lines(answers([["knee", "right"]], "none", "week"))).toContain("New symptoms, no known injury");
    expect(lines(answers([["knee", "right"]], "none", "longer"))).toContain("No known injury");
    expect(lines(answers([["knee", "right"]], undefined, "today")).join()).not.toMatch(/injury|happened yesterday/);
  });

  it("never adds pain that nobody reported, and leaves the patient's words as they were", () => {
    for (const p of [...PARTS, ...MORE_PARTS])
      for (const side of p.both ? (["left", "both", "unsure"] as const) : [undefined])
        for (const flag of [undefined, "followup", "surgery"] as const) {
          const a = answers([[p.id, side]], "none", "week", (x) => (flag ? setFlag(x, flag, true) : x));
          expect(lines(a).join()).not.toMatch(/pain|hurt/i);
          expect(hpi(verify(visit(), entryOf(a)))).not.toMatch(/pain|hurt/i);
        }
    expect(lines(answers([["hip", "right"]]))[0]).toBe("Right hip");
    const said = entryOf({ ...answers([["hip", "right"]]), words: "Hip pain when walking" });
    expect(lines(said.answers).join()).not.toMatch(/pain/i);
    expect(verify(visit(), said) && said.answers.words).toBe("Hip pain when walking");
  });

  it("keeps unsure and not asked apart, and neither is a no", () => {
    const facts = factsOf(setSeen(answers([["knee", "unsure"]], "unsure"), "unsure"));
    expect(facts.filter((f) => f.open).map((f) => f.text)).toEqual([
      "Which knee: unsure",
      "What happened: unsure",
      "When it started: not asked",
      "Previous evaluation: unsure",
      "Established with our providers: not asked",
    ]);
  });

  it("takes ice from what was written only when that is how it happened", () => {
    const fall = answers([["knee", "left"]], "fall");
    expect(lines({ ...fall, words: "Fell yesterday, put ice on it" })).toContain("Fall");
    expect(lines({ ...fall, words: "Slipped on ice" })).toContain("Fall on ice");
    expect(lines({ ...answers([["knee", "left"]], "twist"), words: "Slipped on ice" })).toContain("Twist");
  });

  it("has foot and ankle, and hand and fingers, as places of their own", () => {
    for (const id of ["foot", "ankle", "hand", "fingers"]) expect(PARTS.map((p) => p.id)).toContain(id);
    expect(PARTS.slice(0, 4).map((p) => p.id)).toEqual(["knee", "low-back", "shoulder", "wrist"]);
    const v = verify(visit(), entryOf(answers([["foot", "left"], ["ankle", "left"], ["hand", "right"], ["fingers", "both"]])));
    expect(v.concerns.map(titleOf)).toEqual(["Left foot", "Left ankle", "Right hand", "Fingers of both hands"]);
  });
});

describe("changing the pre-intake", () => {
  it("one press gives a part and its side, another moves it, the same press takes it back", () => {
    let a = pickPart(answers([]), "knee", "left");
    a = pickPart(a, "knee", "right");
    expect(a.complaints).toEqual([{ id: "d1", part: "knee", side: "right" }]);
    expect(pickPart(a, "knee", "right").complaints).toEqual([]);
  });

  it("asks again about one incident when a complaint is added", () => {
    const two = setSame(answers([["knee", "left"], ["wrist", "left"]], "fall"), "yes");
    const three = pickPart(two, "neck");
    expect(three.same).toBeUndefined();
    expect(three.events.all).toEqual({ what: "fall" });
  });

  it("does not spread one event over separate problems, or keep the wrong one when they join", () => {
    const two = answers([["elbow", "right"], ["foot", "left"]], "fall", "today");
    const apart = setSame(two, "no");
    expect(apart.events).toEqual({});
    const told = setEvent(setEvent(apart, "d1", { what: "none", when: "week" }), "d2", { what: "impact", when: "week" });
    expect(setSame(told, "yes").events).toEqual({ all: { when: "week" } });
    // The one that is left keeps its own.
    expect(pickPart(told, "elbow", "right").events).toEqual({ all: { what: "impact", when: "week" } });
  });

  it("goes one step at a time, waits for the optional details, and lets every step be skipped", () => {
    let d = desk.NEW_DRAFT;
    const seen: string[] = [];
    for (let i = 0; desk.stepNow(d); i++) {
      seen.push(desk.stepNow(d)!);
      d = desk.skip(d, desk.stepNow(d)!);
      if (i > 9) throw new Error("does not end");
    }
    expect(seen).toEqual(["where", "what:all", "when:all", "seen", "established"]);
    expect(factsOf(d.answers).every((f) => f.open)).toBe(true);
    const yes = desk.answerStep({ ...d, passed: ["where", "what:all", "when:all"] }, "seen", setSeen(d.answers, "yes"), true);
    expect(desk.stepNow(yes)).toBe("seen");
    expect(desk.stepNow(desk.pass(yes, "seen"))).toBe("established");
  });
});

describe("from the front desk to the visit", () => {
  it("puts nothing in the visit until it is verified, corrections included", () => {
    const entry = entryOf(ELEANOR);
    const v = correct(visit(), entry, "what:all", setEvent(ELEANOR, "all", { what: "twist" }));
    expect(v.concerns).toEqual([]);
    expect(hpi(v)).toBe("");
    expect(buildPreview(v).answered).toBe(0);
    expect(isVisit(JSON.parse(JSON.stringify(v)))).toBe(true);
  });

  it("verifies every line with one press, and shares only what is from the same incident", () => {
    const v = verify(visit(), entryOf(ELEANOR));
    expect(v.concerns.map(titleOf)).toEqual(["Left knee", "Right wrist"]);
    expect(v.concerns[1].shared).toEqual({ event: "c1", care: "c1" });
    expect(hpi(v)).toBe(
      "The patient presents with a left knee concern (primary) and a right wrist concern (secondary) after a fall on ice on Dec 29, 2026. Reports evaluation at an urgent care clinic on Dec 29, 2026.",
    );
    expect(Object.values(v.concerns[0].answers).every((a) => a.confirmed)).toBe(true);
    expect(leftOpen(v).map((l) => l.text)).toEqual(["established provider"]);
    expect(isVisit(JSON.parse(JSON.stringify(v)))).toBe(true);
  });

  it("writes “no known injury”, never “denies injury”", () => {
    const text = hpi(verify(visit(), entryOf(answers([["knee", "right"]], "none", "week"))));
    expect(text).toContain("Reports no known injury.");
    expect(text).toContain("symptom onset within the past week");
    expect(text).not.toMatch(/denies/i);
  });

  it.each<[Cause, Began, RegExp]>([
    ["jam", "yesterday", /after a jamming injury on Dec 29, 2026/],
    ["impact", "today", /after a direct blow on Dec 30, 2026/],
    ["other", "longer", /after an injury \(type not recorded\) more than a week ago/],
    ["vehicle", "week", /after a vehicle accident within the past week/],
    ["lift", "chronic", /after lifting or reaching\. Symptoms began some time ago, ongoing or long-term/],
    ["none", "chronic", /with symptom onset some time ago, ongoing or long-term\. Reports no known injury/],
  ])("keeps %s, %s as rough as it was given", (what, when, text) => {
    expect(hpi(verify(visit(), entryOf(answers([["fingers", "right"]], what, when))))).toMatch(text);
  });

  it("leaves what was unsure or not asked as open questions", () => {
    const v = verify(visit(), entryOf(setSeen(answers([["neck"], ["knee", "unsure"]], "unsure"), "unsure")));
    expect(v.concerns.every((c) => !Object.keys(c.answers).length)).toBe(true);
    expect(leftOpen(v).map((l) => l.text)).toEqual([
      "which side, knee", "whether they are related", "what happened", "when it started", "previous evaluation", "established provider",
    ]);
    expect(hpi(v)).not.toMatch(/denies|unsure/i);
  });

  it("does not guess which of two separate problems was evaluated elsewhere", () => {
    const a = setSame(answers([["elbow", "right"], ["foot", "left"]]), "no");
    const yes = verify(visit(), entryOf(setSeen(a, "yes", "emergency")));
    expect(yes.concerns.every((c) => c.separate || c.id === "c1")).toBe(true);
    expect(hpi(yes)).not.toContain("emergency");
    expect(leftOpen(yes).some((l) => l.key === "seen")).toBe(true);
    const no = verify(visit(), entryOf(setSeen(a, "no")));
    expect(no.concerns.map((c) => c.answers.seen?.picks)).toEqual([["not-seen"], ["not-seen"]]);
    expect(leftOpen(no).some((l) => l.key === "seen")).toBe(false);
  });

  it("keeps a concern after surgery open for whether anything happened since", () => {
    const v = verify(visit(), entryOf(setFlag(answers([["knee", "left"]], "none", "week"), "surgery", true)));
    expect(hpi(v)).toContain("after surgery");
    const open = questionsIn(v, v.concerns[0]).find((q) => q.id === "since-surgery");
    expect(open && v.concerns[0].answers["since-surgery"]).toBeUndefined();
  });

  it("marks what was corrected and what was asked, and never touches the entry", () => {
    const entry = entryOf(ELEANOR);
    const before = JSON.stringify(entry);
    let v = correct(visit(), entry, "where", pickPart(ELEANOR, "knee", "right"));
    v = correct(v, entry, "established", setEstablished(checkOf(v, entry).answers, "yes", "Dr. Hale"));
    v = verify(v, entry);
    const facts = checkedFacts(checkOf(v, entry), entry);
    expect(facts.find((f) => f.key === "where")).toMatchObject({ text: "Right knee and right wrist", status: "corrected", wrote: "Left knee and right wrist" });
    expect(facts.find((f) => f.key === "established")?.status).toBe("asked");
    expect(facts.find((f) => f.key === "what:all")?.status).toBe("verified");
    expect(JSON.stringify(entry)).toBe(before);
    v = correct(v, entry, "where", ELEANOR); // back to what it was
    expect(checkedFacts(checkOf(v, entry), entry).find((f) => f.key === "where")?.status).toBe("verified");
  });

  it("does not say the front desk confirmed what rooming corrected", () => {
    const entry = entryOf(ELEANOR);
    const v = verify(correct(visit(), entry, "what:all", setEvent(ELEANOR, "all", { what: "twist" })), entry);
    expect(v.concerns[0].answers.mechanism).toEqual({ state: "answered", picks: ["twist"] });
    expect(v.concerns[0].answers["injury-date"].confirmed).toBe(true);
  });

  it("does not give an added complaint the registered event", () => {
    const entry = entryOf(answers([["knee", "left"]], "fall", "today"));
    const v = verify(correct(visit(), entry, "places", pickPart(entry.answers, "shoulder", "left", true)), entry);
    expect(v.concerns.map(titleOf)).toEqual(["Left knee", "Left shoulder"]);
    expect(needsRelation(v, v.concerns[1])).toBe(true);
    expect(v.concerns[1].answers).toEqual({});
  });

  it("adds to a visit that has begun, and replaces nothing", () => {
    const begun = addConcern(visit(), { region: "wrist", side: "right" });
    const mechanism = questionsIn(begun.visit, begun.visit.concerns[0]).find((q) => q.id === "mechanism")!;
    let v = setAnswer(begun.visit, begun.id, mechanism, { state: "answered", picks: ["twist"] });
    v = verify(v, entryOf(ELEANOR));
    expect(v.concerns.map(titleOf)).toEqual(["Right wrist", "Left knee"]);
    expect(concernOf(v, "c1")!.answers.mechanism.picks).toEqual(["twist"]);
    expect(v.primary).toBe("c1");
    const again = verify(v, entryOf(ELEANOR));
    expect(again.concerns.length).toBe(2);
  });

  it("starts from nothing after a discard", () => {
    const v = discard(verify(visit(), entryOf(ELEANOR)));
    expect(v.concerns).toEqual([]);
    expect(hpi(v)).toBe("");
    expect(v.desk?.state).toBe("discarded");
    expect(leftOpen(v)).toEqual([]);
  });

  it("lists what a complaint reset cleared as open again, and keeps the other's answers", () => {
    const v = verify(visit(), entryOf(ELEANOR));
    const reset = resetConcern(v, "c1");
    expect(concernOf(reset, "c2")!.answers.mechanism.picks).toEqual(["fall"]);
    const one = resetConcern(verify(visit(), entryOf(answers([["knee", "left"]], "fall", "today"))), "c1");
    expect(leftOpen(one).map((l) => l.key)).toEqual(expect.arrayContaining(["what:all", "when:all"]));
  });

  it("holds for every part, cause and time: valid, and nothing denied that was not a no", () => {
    for (const p of [...PARTS, ...MORE_PARTS])
      for (const side of p.both ? (["left", "right", "both", "unsure"] as const) : [undefined])
        for (const { id: what } of desk.CAUSES)
          for (const { id: when } of desk.BEGAN) {
            const v = verify(visit(), entryOf(answers([[p.id, side]], what, when)));
            expect(isVisit(JSON.parse(JSON.stringify(v)))).toBe(true);
            expect(hpi(v)).not.toMatch(/denies|undefined/i);
          }
  });
});

// Each of these was found in review.
describe("what must not go wrong on the way into the visit", () => {
  const rooming = (v: Visit, id: string, question: string, pick: string) => {
    const q = questionsIn(v, concernOf(v, id)!).find((x) => x.id === question)!;
    return setAnswer(v, id, q, { state: q.options.find((o) => o.id === pick)?.none ? "denied" : "answered", picks: [pick] });
  };
  const keys = (v: Visit) => leftOpen(v).map((l) => l.key);

  it.each(["remove first", "add first"])("keeps what happened when the only place was the wrong one: %s", (order) => {
    const entry = entryOf(answers([["wrist", "right"]], "fall", "yesterday", (a) => setSeen(a, "yes", "urgent-care")));
    const steps = [(a: DeskAnswers) => pickPart(a, "wrist", "right"), (a: DeskAnswers) => pickPart(a, "hand", "right", true)];
    let v = visit();
    for (const step of order === "add first" ? steps.reverse() : steps) v = correct(v, entry, "places", step(checkOf(v, entry).answers));
    expect(checkedFacts(checkOf(v, entry), entry)[0]).toMatchObject({ text: "Right hand", status: "corrected", wrote: "Right wrist" });
    expect(hpi(verify(v, entry))).toBe("The patient presents with a right hand concern after a fall on Dec 29, 2026. Reports evaluation at an urgent care clinic.");
  });

  it("waits for a place before verifying what has none", () => {
    const entry = entryOf(setSeen(answers([], "fall", "yesterday"), "yes", "emergency"));
    const v = verify(visit(), entry);
    expect(v).toEqual(visit());
    const placed = verify(correct(v, entry, "places", pickPart(entry.answers, "knee", "left")), entry);
    expect(hpi(placed)).toMatch(/left knee concern after a fall.*emergency room/);
    expect(desk.needsPlace(setEstablished(answers([]), "yes"))).toBe(false);
  });

  it("does not write a surgery onto each of several separate problems", () => {
    let a = setSame(answers([["knee", "left"], ["elbow", "right"]]), "no");
    a = setFlag(setEvent(setEvent(a, "d1", { what: "none" }), "d2", { what: "none" }), "surgery", true);
    const v = verify(visit(), entryOf(a));
    expect(hpi(v)).not.toContain("surgery");
    expect(v.concerns.map((c) => c.answers.mechanism?.picks)).toEqual([["no-known-injury"], ["no-known-injury"]]);
    expect(keys(v)).toContain("surgery");
  });

  it("does not replace what rooming recorded for one of two by sharing the other's", () => {
    const one = addConcern(visit(), { region: "wrist", side: "right" });
    const two = addConcern(rooming(rooming(one.visit, one.id, "mechanism", "twist"), one.id, "seen", "not-seen"), { region: "knee", side: "left" });
    const begun = rooming(rooming(two.visit, two.id, "mechanism", "no-injury"), two.id, "seen", "emergency");
    const v = verify(begun, entryOf(ELEANOR));
    for (const id of [one.id, two.id])
      for (const q of ["mechanism", "seen"]) expect(concernOf(v, id)!.answers[q]).toEqual(concernOf(begun, id)!.answers[q]);
    expect(concernOf(v, two.id)!.shared).toEqual({});
    expect(keys(v)).toEqual(expect.arrayContaining(["same", "what:all", "when:all", "seen"]));
    expect(v.desk!.marks).not.toHaveProperty("same");
  });

  it("shares an event but not an evaluation when only the evaluations differ", () => {
    const one = addConcern(visit(), { region: "knee", side: "left" });
    const two = addConcern(rooming(one.visit, one.id, "seen", "not-seen"), { region: "wrist", side: "right" });
    const v = verify(rooming(two.visit, two.id, "seen", "emergency"), entryOf(ELEANOR));
    expect(concernOf(v, two.id)!.shared).toEqual({ event: one.id });
    expect(concernOf(v, two.id)!.answers.seen.picks).toEqual(["emergency"]);
  });

  it("adds no date or detail to a different answer, and lists the line as left out", () => {
    const begun = addConcern(visit(), { region: "knee", side: "left" });
    const entry = entryOf({ ...setSeen(answers([["knee", "left"]], "fall", "yesterday"), "yes", "urgent-care", "yesterday"), words: "Slipped on ice" });
    const v = verify(rooming(rooming(begun.visit, begun.id, "mechanism", "no-injury"), begun.id, "seen", "emergency"), entry);
    expect(hpi(v)).not.toMatch(/Dec 29|ice|fall/);
    expect(Object.keys(v.concerns[0].answers).sort()).toEqual(["mechanism", "seen"]);
    expect(leftOpen(v).filter((l) => l.unused).map((l) => l.text)).toEqual([
      "registration says “Fall on ice”",
      "registration says “Happened yesterday (Dec 29)”",
      "registration says “Previously evaluated at urgent care, yesterday (Dec 29)”",
    ]);
    expect(v.desk!.marks).not.toHaveProperty("what:all");
    expect(isVisit(JSON.parse(JSON.stringify(v)))).toBe(true);
    expect(leftOpen(settleUnused(v, "seen")).filter((l) => l.unused).length).toBe(2);
    const agrees = verify(rooming(begun.visit, begun.id, "mechanism", "fall"), entry);
    expect(agrees.desk!.unused).toBeUndefined();
    expect(hpi(agrees)).toContain("fall on ice on Dec 29, 2026");
  });

  it("keeps a relation that rooming settled the other way, and says so", () => {
    const one = addConcern(visit(), { region: "knee", side: "left" });
    const two = addConcern(rooming(one.visit, one.id, "mechanism", "twist"), { region: "wrist", side: "right" });
    const v = verify(share(two.visit, two.id, one.id, ["event"]), entryOf(setSame(ELEANOR, "no")));
    expect(concernOf(v, two.id)!.shared.event).toBe(one.id);
    expect(keys(v)).toContain("same");
  });

  it("marks a place changed through “Add or remove complaints” as corrected, and an addition as asked", () => {
    const entry = entryOf(ELEANOR);
    const status = (v: Visit) => checkedFacts(checkOf(v, entry), entry).map((f) => [f.key, f.status]);
    expect(status(correct(visit(), entry, "places", pickPart(ELEANOR, "knee", "right")))[0]).toEqual(["where", "corrected"]);
    expect(status(correct(visit(), entry, "places", pickPart(ELEANOR, "wrist", "right")))[0]).toEqual(["where", "corrected"]);
    const added = status(correct(visit(), entry, "places", pickPart(ELEANOR, "neck", undefined, true)));
    expect(added.slice(0, 2)).toEqual([["where", "unverified"], ["added:d3", "asked"]]);
  });

  it.each([undefined, "unsure"] as const)("gives a fall to neither of two complaints while same incident is %s", (same) => {
    const a = setSeen(answers([["wrist", "right"], ["knee", "left"]], "fall", "yesterday", (x) => (same ? setSame(x, same) : x)), "no");
    expect(lines(a)).toContain("Fall, for which problem not recorded");
    const v = verify(visit(), entryOf(a));
    expect(hpi(v)).not.toMatch(/fall|Dec 29/);
    expect(keys(v)).toEqual(expect.arrayContaining(["same", "what:all", "when:all"]));
  });

  it("shows what the front desk had beside a changed line that is still unclear", () => {
    const entry = entryOf(answers([["wrist", "right"], ["knee", "left"]], "fall", "yesterday"));
    const v = correct(visit(), entry, "what:all", setEvent(entry.answers, "all", { what: "twist" }));
    expect(checkedFacts(checkOf(v, entry), entry).find((f) => f.key === "what:all")).toMatchObject({
      status: "open", text: "Twist, for which problem not recorded", wrote: "Fall, for which problem not recorded",
    });
  });

  it("still marks as corrected what was changed before it was clear which problem it was about", () => {
    const entry = entryOf(answers([["wrist", "right"], ["knee", "left"]], "fall", "yesterday", (a) => setSeen(setSame(a, "unsure"), "yes", "clinic")));
    let v = correct(visit(), entry, "what:all", setEvent(entry.answers, "all", { what: "twist" }));
    v = correct(v, entry, "when:all", setEvent(checkOf(v, entry).answers, "all", { when: "today" }));
    v = correct(v, entry, "seen", setSeen(checkOf(v, entry).answers, "yes", "emergency"));
    v = verify(correct(v, entry, "same", setSame(checkOf(v, entry).answers, "yes")), entry);
    const facts = checkedFacts(checkOf(v, entry), entry);
    for (const [key, had] of [["what:all", "Fall"], ["when:all", "yesterday"], ["seen", "another clinic"]])
      expect(facts.find((f) => f.key === key)).toMatchObject({ status: "corrected", wrote: expect.stringContaining(had) });
    expect(v.concerns[0].answers.mechanism).toEqual({ state: "answered", picks: ["twist"] });
    // Left alone, the same lines are the front desk's.
    const kept = verify(correct(visit(), entry, "same", setSame(entry.answers, "yes")), entry);
    expect(["what:all", "when:all", "seen", "same"].map((k) => kept.desk!.marks[k])).toEqual(["verified", "verified", "verified", "asked"]);
  });

  it("keeps a correction to one of two separate problems when the other is removed", () => {
    let a = setSame(answers([["elbow", "right"], ["foot", "left"]]), "no");
    a = setEvent(setEvent(a, "d1", { what: "fall", when: "today" }), "d2", { what: "impact", when: "week" });
    const entry = entryOf(a);
    let v = correct(visit(), entry, "what:d1", setEvent(a, "d1", { what: "twist" }));
    v = correct(v, entry, "places", pickPart(checkOf(v, entry).answers, "foot", "left"));
    const facts = checkedFacts(checkOf(v, entry), entry);
    expect(facts.find((f) => f.key === "what:all")).toMatchObject({ text: "Twist", status: "corrected", wrote: "Right elbow: fall" });
    expect(facts.find((f) => f.key === "when:all")?.status).toBe("unverified");
  });

  // One rule for every line about an event: "verified" is what the front desk recorded for each
  // of the complaints it is about. Anything else that rooming chose is corrected or asked.
  const three = (what: Array<Cause | undefined>) => {
    let a = setSame(answers([["hand", "left"], ["knee", "left"], ["neck"]]), "no");
    what.forEach((w, i) => w && (a = setEvent(a, `d${i + 1}`, { what: w })));
    return entryOf(a);
  };
  const edit = (v: Visit, entry: DeskEntry, key: string, change: (a: DeskAnswers) => DeskAnswers) => correct(v, entry, key, change(checkOf(v, entry).answers));
  const line = (v: Visit, entry: DeskEntry, key: string) => checkedFacts(checkOf(v, entry), entry).find((f) => f.key === key);

  it("does not call a choice for joined complaints verified when it was recorded for only one of them", () => {
    const entry = three(["twist", undefined, "none"]);
    let v = edit(visit(), entry, "same", (a) => setSame(a, "yes"));
    v = edit(v, entry, "what:all", (a) => setEvent(a, "all", { what: "twist" }));
    v = verify(edit(v, entry, "places", (a) => pickPart(a, "neck")), entry);
    expect(line(v, entry, "what:all")).toMatchObject({ text: "Twist", status: "corrected", wrote: "Left hand: twist" });
  });

  it("does not call an untouched line corrected after every registered place was replaced", () => {
    const entry = three(["none", undefined, "twist"]);
    let v = edit(visit(), entry, "places", (a) => pickPart(a, "knee", "left"));
    v = edit(v, entry, "places", (a) => pickPart(a, "neck"));
    v = edit(v, entry, "places", (a) => pickPart(a, "hip", "right", true)); // may be given the neck's number
    v = edit(v, entry, "places", (a) => pickPart(a, "hand", "left"));
    expect(line(v, entry, "what:all")).toMatchObject({ text: "No known injury", status: "unverified" });
    expect(line(verify(v, entry), entry, "what:all")?.status).toBe("verified");
  });

  it("does not compare a new place with the registered one whose number it took", () => {
    const entry = three(["fall", undefined, "twist"]);
    let v = edit(visit(), entry, "places", (a) => pickPart(a, "neck"));
    v = edit(v, entry, "places", (a) => pickPart(a, "hip", "right"));
    v = edit(v, entry, "what:d3", (a) => setEvent(a, "d3", { what: "impact" }));
    expect(checkOf(v, entry).answers.complaints.at(-1)).toMatchObject({ id: "d3", part: "hip" });
    expect(line(v, entry, "what:d3")).toMatchObject({ status: "asked" });
  });

  it("holds the rule through random edits, joins, removals and additions", () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const one = <T,>(list: readonly T[]) => list[random(list.length)];
    const parts = ["hand", "knee", "neck", "wrist"] as const;
    const press = (a: DeskAnswers, part: string, extra?: true) => pickPart(a, part, part === "neck" ? undefined : "left", extra);
    const whats = ["fall", "twist", "none", "unsure"] as const;
    let compared = 0;
    for (let run = 0; run < 3000; run++) {
      let a: DeskAnswers = { complaints: [], events: {} };
      for (const p of parts.slice(0, 1 + random(3))) a = press(a, p);
      if (a.complaints.length > 1) a = setSame(a, one(["yes", "no", "unsure"]));
      for (const s of desk.scopesOf(a)) if (random(5)) a = setEvent(a, s, { what: one(whats) });
      const entry = entryOf(a);
      const said = (part: string) => {
        const c = a.complaints.find((x) => x.part === part);
        return c && (a.same === "no" && a.complaints.length > 1 ? a.events[c.id]?.what : a.events.all?.what);
      };
      let v = visit();
      let chose = false; // whether rooming has chosen any cause at all
      for (let i = 0; i < 6; i++) {
        const now = checkOf(v, entry).answers;
        const kind = random(3);
        if (kind === 0 && desk.mainOf(now).length > 1) v = edit(v, entry, "same", (x) => setSame(x, one(["yes", "no", "unsure"])));
        else if (kind === 1 && desk.mainOf(now).length) {
          const scope = one(desk.scopesOf(now));
          v = edit(v, entry, `what:${scope}`, (x) => setEvent(x, scope, { what: one(whats) }));
          chose = true;
        } else {
          const part = one(parts);
          v = edit(v, entry, "places", (x) => press(x, part, a.complaints.some((c) => c.part === part) ? undefined : true));
        }
      }
      const { answers: end } = checkOf(v, entry);
      for (const f of checkedFacts(checkOf(v, entry), entry).filter((x) => x.key.startsWith("what:") && !x.open)) {
        const scope = f.key.slice(5);
        const about = desk.mainOf(end).filter((c) => scope === "all" || c.id === scope).map((c) => said(c.part));
        const { what } = end.events[scope];
        // One event was recorded for the whole visit, or one for each complaint.
        const recorded = (scope === "all" && a.events.all?.what === what) || (about.length > 0 && about.every((x) => x === what));
        const plain = f.status === "verified" || f.status === "unverified";
        compared++;
        if (plain && chose && end.events[scope].rooming?.includes("what")) expect(recorded).toBe(true);
        if (!chose && about.every((x) => x === undefined || x === what)) expect(f.status === "corrected" && recorded).toBe(false);
        if (f.status === "corrected") expect(f.wrote).not.toBe("nothing about this");
      }
      expect(isVisit(JSON.parse(JSON.stringify(v)))).toBe(true);
    }
    expect(compared).toBeGreaterThan(1000);
  });

  it("does not call a place that was removed and added again a correction", () => {
    const entry = entryOf(ELEANOR);
    let v = correct(visit(), entry, "places", pickPart(ELEANOR, "knee", "left"));
    v = correct(v, entry, "places", pickPart(checkOf(v, entry).answers, "knee", "left"));
    expect(checkedFacts(checkOf(v, entry), entry)[0]).toMatchObject({ text: "Right wrist and left knee", status: "verified" });
  });

  it("lets a line be corrected to unsure, and keeps what the front desk had", () => {
    const entry = entryOf(ELEANOR);
    const v = correct(visit(), entry, "what:all", setEvent(ELEANOR, "all", { what: "unsure" }));
    expect(checkedFacts(checkOf(v, entry), entry).find((f) => f.key === "what:all")).toMatchObject({ status: "open", wrote: "Fall on ice" });
    expect(verify(v, entry).concerns[0].answers.mechanism).toBeUndefined();
  });

  it("finds “foot or ankle” again, and sets aside none of its answers", () => {
    const one = addConcern(visit(), { region: "foot", side: "left" });
    const begun = rooming(rooming(one.visit, one.id, "prior", "none-prior"), one.id, "surgery", "no-surgery");
    const v = verify(begun, entryOf(answers([["foot", "left"]])));
    expect(v.concerns.map(titleOf)).toEqual(["Left foot or ankle"]);
    expect(setAside(v, v.concerns[0])).toEqual([]);
    expect(hpi(v)).toBe(hpi(begun));
    expect(hpi(v)).toMatch(/denies/i);
  });

  it("does not say “no known injury” of one of two complaints that may not be related", () => {
    const v = verify(visit(), entryOf(answers([["wrist", "right"], ["knee", "left"]], "none", "yesterday")));
    expect(v.concerns.every((c) => !Object.keys(c.answers).length)).toBe(true);
    expect(leftOpen(v).map((l) => l.key)).toEqual(expect.arrayContaining(["same", "what:all", "when:all"]));
  });
});

describe("for qualified staff", () => {
  it("only repeats what was written, and finds body parts that were left out", () => {
    const a = { ...answers([["wrist", "left"], ["chest", "left"]], "fall"), words: "Slipped in the shower, hit my head and hurt my wrist and ribs", surgery: true as const };
    const texts = staffItems(["The lights bother them"], entryOf(a)).map((i) => i.text);
    expect(texts).toEqual([
      "Front desk noted: “The lights bother them”",
      "The patient says this is after a surgery.",
      "Outside the usual body parts: left ribs or chest.",
      "The written reason mentions “head”, which was not recorded as a complaint.",
    ]);
    expect(texts.join()).not.toMatch(/urgent|emergency|severe/i);
  });
  it("raises nothing for a shin written as a lower leg", () => {
    const a = { ...answers([["lower-leg", "left"]]), words: "Hit my shin" };
    expect(staffItems([], entryOf(a)).map((i) => i.id)).toEqual(["other:lower-leg"]);
    expect(partOf({ part: "lower-leg" }).label).toBe("Lower leg");
  });
});

describe("the store of the front desk", () => {
  const saved = new Map<string, string>();
  beforeEach(() => {
    vi.resetModules();
    saved.clear();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => saved.get(k) ?? null,
      setItem: (k: string, v: string) => void saved.set(k, v),
      removeItem: (k: string) => void saved.delete(k),
    });
  });
  const load = () => import("@/lib/intake/deskStore");

  it("keeps patients apart, survives a reload, and refuses another patient's or a damaged entry", async () => {
    let s = await load();
    s.changeDraft("a", (d) => ({ ...d, answers: ELEANOR }));
    expect(s.readDesk("b").draft.answers.complaints).toEqual([]);
    saved.set("orthointake-desk:b", saved.get("orthointake-desk:a")!);
    saved.set("orthointake-desk:c", saved.get("orthointake-desk:a")!.replaceAll('"a"', '"c"').replace("knee", "tail"));
    vi.resetModules();
    s = await load();
    expect(s.readDesk("a").draft.answers).toEqual(ELEANOR);
    expect(s.readDesk("b").draft.answers.complaints).toEqual([]);
    expect(s.readDesk("c").draft.answers.complaints).toEqual([]);
  });

  it("undoes one change at a time, typing as one, and a reset as well", async () => {
    const s = await load();
    s.changeDraft("a", (d) => ({ ...d, answers: ELEANOR }));
    for (const words of ["h", "hu", "hurt"]) s.changeDraft("a", (d) => ({ ...d, answers: { ...d.answers, words } }), "words");
    s.changeDraft("a", () => desk.NEW_DRAFT);
    s.undoDraft("a");
    expect(s.readDesk("a").draft.answers.words).toBe("hurt");
    s.undoDraft("a");
    expect(s.readDesk("a").draft.answers).toEqual(ELEANOR);
  });

  it("locks a completed entry for good once rooming has used it", async () => {
    const s = await load();
    s.changeDraft("a", (d) => ({ ...d, answers: ELEANOR }));
    s.complete("a", " Slipped ", "patient");
    const { entry } = s.readDesk("a");
    expect(entry!.answers.words).toBe("Slipped");
    expect(() => ((entry!.answers.complaints[0] as { part: string }).part = "neck")).toThrow();
    s.changeDraft("a", () => desk.NEW_DRAFT);
    s.undoDraft("a");
    expect(s.readDesk("a").entry).toBe(entry);
    s.reopen("a");
    expect(s.readDesk("a").entry).toBeUndefined();
    s.complete("a", "", undefined);
    s.markUsed("a");
    s.reopen("a");
    expect(s.readDesk("a").entry).toBeDefined();
  });

  it("asks for a new review once a completed entry is reopened, but not of the notes", async () => {
    const s = await load();
    s.addAsk("a", "Looks pale");
    s.changeDraft("a", (d) => ({ ...d, answers: setFlag(ELEANOR, "surgery", true) }));
    s.complete("a", "", undefined);
    s.review("a", "surgery", "reviewed");
    s.review("a", "ask:0", "told");
    s.reopen("a");
    expect(s.readDesk("a").reviewed).toEqual({ "ask:0": "told" });
  });

  it("keeps notes for clinical staff through a reset", async () => {
    const s = await load();
    s.addAsk("a", "Looks pale");
    s.addAsk("a", "  ");
    s.changeDraft("a", (d) => ({ ...d, answers: ELEANOR }));
    s.changeDraft("a", () => desk.NEW_DRAFT);
    expect(s.readDesk("a").asks).toEqual(["Looks pale"]);
  });
});
