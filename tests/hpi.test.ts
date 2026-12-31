import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { JOURNEYS } from "@/e2e/journeys";
import type { Finding } from "@/lib/chart/briefing";
import { buildBriefing } from "@/lib/chart/briefing";
import type { Chart } from "@/lib/chart/chart";
import type { FHIRCondition } from "@/lib/fhir/types";
import { describeDiscrepancy, discrepanciesIn, levelOf, recordOutcome } from "@/lib/intake/discrepancy";
import { editHpi, gapsIn, handoffText, hpiOf, hpiText, keepHpi, resetHpi, writeHpi } from "@/lib/intake/hpi";
import { REGIONS } from "@/lib/intake/regions";
import { readLine } from "@/lib/intake/shorthand";
import { isVisit } from "@/lib/intake/store";
import type { Answer, Concern, Side, Visit } from "@/lib/intake/types";
import {
  addConcern, addNote, answerIn, choose, concernOf, emptyVisit, markSeparate, needsRelation, ownerOf, questionsIn,
  removeConcern, resetConcern, setAnswer, setAside, setPlace, setState, setWhen, setWords, share, unshare,
} from "@/lib/intake/visit";
import { SIMULATED_TODAY as TODAY } from "@/lib/simulation/today";

const typed = (...lines: string[]) =>
  lines.reduce<{ v: Visit; c?: string }>(
    ({ v, c }, line) => {
      const r = readLine(line, v, c, TODAY);
      return { v: r.visit, c: r.concernId };
    },
    { v: emptyVisit("sim-k4") },
  ).v;
const start = (region = "knee", side: Side | undefined = "left", area?: string) => addConcern(emptyVisit("sim-k4"), { region, side, area }).visit;
const put = (v: Visit, id: string, change: (a: Answer | undefined) => Answer | undefined, c = "c1") => {
  const concern = concernOf(v, c)!;
  const q = questionsIn(v, concern).find((x) => x.id === id)!;
  return setAnswer(v, c, q, change(answerIn(v, concern, q)));
};
const press = (v: Visit, id: string, option: string, c = "c1", deny = false) => {
  const q = questionsIn(v, concernOf(v, c)!).find((x) => x.id === id)!;
  return put(v, id, (a) => choose(q, a, option, { deny }), c);
};
const text = (v: Visit) => hpiText(writeHpi(v));
const ELEANOR = typed(...JOURNEYS[0].shorthand);

describe("the HPI", () => {
  it("reads Eleanor's two injuries from one fall as one paragraph", () => {
    expect(text(ELEANOR)).toBe(
      "The patient presents with left knee pain (primary) and right wrist pain (secondary) after a fall on ice on Dec 29, 2026. " +
        "The left knee pain is located at the medial aspect, with swelling and difficulty bearing weight. " +
        "Denies numbness or tingling in either leg. " +
        "The right wrist pain is associated with difficulty gripping; exact location not recorded. " +
        "Has tried ice, Tylenol and ibuprofen with minimal relief. " +
        "Reports evaluation at an urgent care clinic on Dec 29, 2026. " +
        "Reports that an X-ray of the left knee was taken. Unsure whether images of the right wrist were taken. " +
        "Brought neither a report nor a disc today.",
    );
  });

  it("says nothing about what was not asked, and lists it instead", () => {
    const v = press(start(), "mechanism", "fall");
    expect(text(v)).toBe("The patient presents with a left knee concern (primary) after a fall.".replace(" (primary)", ""));
    expect(text(v)).not.toMatch(/den(y|ies)|no |not /i);
    expect(gapsIn(v)[0].topics).toContain("numbness or tingling in the legs");
    expect(handoffText(v, [])).toContain("Not asked. The left knee:");
  });

  it("keeps unsure and declined apart from a no", () => {
    let v = put(start(), "prior", (a) => setState(a, "unsure"));
    v = put(v, "surgery", (a) => setState(a, "declined"));
    expect(text(v)).toContain("Unsure whether there were prior problems or injuries of the left knee.");
    expect(text(v)).toContain("Declined to say whether there was prior surgery on the left knee.");
    expect(text(v)).not.toContain("Denies");
  });

  it("keeps the body side of a denial as it was said, also when the concern is corrected", () => {
    const v = press(start("wrist", "right"), "sensation", "none-right-hand");
    expect(text(v)).toContain("Denies numbness or tingling in the right hand.");
    expect(text(setPlace(v, "c1", { side: "left" }))).toContain("in the right hand.");
  });

  it("denies both sides one by one, never both together", () => {
    let v = press(start("knee", "both"), "surgery", "no-surgery");
    expect(text(v)).toContain("Denies prior surgery on either knee.");
    v = press(v, "prior", "none-prior");
    expect(text(v)).toContain("Denies prior problems, injuries or surgery involving either knee.");
  });

  it("denies only the symptom that was denied, and names the concern when there are two", () => {
    const one = press(press(start(), "symptoms", "swelling"), "symptoms", "bruising", "c1", true);
    expect(text(one)).toContain("Reports swelling.");
    expect(text(one)).toContain("Denies bruising.");
    const two = press(addConcern(one, { region: "wrist", side: "right" }).visit, "symptoms", "swelling", "c2", true);
    expect(text(two)).toContain("Denies swelling."); // a paragraph of its own names the wrist
    expect(text(share(two, "c2", "c1", ["event"]))).toContain("Denies swelling at the right wrist.");
  });

  it("quotes the patient's words and notes, and changes neither", () => {
    let v = put(press(start(), "mechanism", "fall"), "mechanism", (a) => setWords(a, "I heard a pop"));
    v = addNote(v, "c1", "uses a cane");
    expect(text(v)).toContain("Asked what happened: “I heard a pop”");
    expect(text(v)).toContain("Also recorded: “uses a cane”");
  });

  it("tells separate problems in separate paragraphs, the primary first", () => {
    const v = markSeparate(typed("r elbow, no injury, 3 months ago, outer side", "l foot, stubbed 12/20, toe"), "c2");
    const [first, second] = text(v).split("\n\n");
    expect(first).toMatch(/^The patient presents with right elbow pain \(primary\), with symptom onset about 3 months ago\. Denies injury\./);
    expect(second).toMatch(/^The patient also presents with left foot pain \(secondary\) after a direct blow on Dec 20, 2026\. Reported as a separate problem\./);
  });

  it("gives each treatment its own response, and says which was not asked", () => {
    let v = press(press(start(), "treatments", "ice"), "treatments", "tylenol");
    v = put(v, "response", () => ({ state: "answered", picks: [], each: { ice: "some" } }));
    expect(text(v)).toContain("Has tried ice (some relief) and Tylenol (response not asked).");
  });

  it("writes dates only as exactly as they were given", () => {
    const at = (when: Parameters<typeof setWhen>[1]) => text(put(press(start(), "mechanism", "twist"), "injury-date", (a) => setWhen(a, when)));
    expect(at({ kind: "date", date: "2026-11" })).toContain("after a twisting injury in Nov 2026.");
    expect(at({ kind: "ago", unit: "week" })).toContain("after a twisting injury weeks ago (number not given).");
  });

  it("drops what belonged to the first mechanism when it is corrected", () => {
    const tripped = press(press(start(), "mechanism", "fall"), "details", "tripped");
    expect(text(tripped)).toContain("after a trip and fall");
    const twist = press(tripped, "mechanism", "twist");
    expect(text(twist)).toBe("The patient presents with a left knee concern after a twisting injury.");
    expect(setAside(twist, twist.concerns[0]).map((a) => a.id)).toEqual(["details"]);
    expect(text(press(press(press(start(), "mechanism", "fall"), "details", "height"), "mechanism", "lift"))).not.toContain("height");
    expect(text(press(press(press(start(), "mechanism", "fall"), "details", "work"), "mechanism", "lift"))).toContain("lifting or reaching at work");
  });

  it("never uses a word for a diagnosis, an examination or a result", () => {
    for (const j of JOURNEYS.filter((j) => j.shorthand.length))
      expect(text(typed(...j.shorthand))).not.toMatch(/fracture|sprain|strain|tear|arthritis|tender|effusion|exam|edema|suspect|likely|consistent with|radiculopathy|instability|normal|negative|positive/i);
  });

  // Whatever is recorded is in the text, and nothing is in it without an answer.
  it("states every answer in effect, for every region, side and option", () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    for (let i = 0; i < 600; i++) {
      let v = emptyVisit("sim-k4");
      for (let c = 0; c < 1 + random(3); c++) {
        const region = REGIONS[random(REGIONS.length)];
        v = addConcern(v, { region: region.id, side: ([undefined, "left", "right", "both"] as const)[region.sided ? random(4) : 0], ...(region.areas && random(2) ? { area: region.areas[random(region.areas.length)] } : {}) }).visit;
        const id = v.concerns.at(-1)!.id;
        if (c && random(3)) v = random(2) ? share(v, id, "c1", random(2) ? ["event", "care"] : ["event"]) : markSeparate(v, id);
        for (let n = 0; n < 14; n++) {
          const qs = questionsIn(v, concernOf(v, id)!);
          const q = qs[random(qs.length)];
          const how = random(10);
          if (how === 0) v = put(v, q.id, (a) => setState(a, random(2) ? "unsure" : "declined"), id);
          else if (how === 1) v = put(v, q.id, (a) => setWords(a, `word ${n}`), id);
          else if (q.kind === "when") v = put(v, q.id, (a) => setWhen(a, { kind: "date", date: "2026-12-01" }), id);
          else if (q.options.length) v = press(v, q.id, q.options[random(q.options.length)].id, id, Boolean(q.canDeny) && random(4) === 0);
        }
      }
      const sentences = writeHpi(v).flat();
      const said = new Set(sentences.flatMap((s) => s.from));
      const live = new Set(
        v.concerns.flatMap((c) => questionsIn(v, c).filter((q) => answerIn(v, c, q)).map((q) => `${ownerOf(v, c, q.group).id}:${q.id}`)),
      );
      expect([...live].filter((k) => !said.has(k)), JSON.stringify(v)).toEqual([]);
      expect([...said].filter((k) => !live.has(k)), JSON.stringify(v)).toEqual([]);
      const all = hpiText(writeHpi(v));
      expect(all).not.toMatch(/undefined|null|NaN|\[object|  |\.\.|,,| ,|\( ?\)/);
      if (!v.concerns.some((c) => Object.values(c.answers).some((a) => a.denied?.length || a.picks.some((p) => /^(no|none|not|ongoing|nothing)/.test(p))))) expect(all).not.toMatch(/\bdenies\b/i);
    }
  });
});

describe("an edited HPI", () => {
  const edited = editHpi(ELEANOR, `${text(ELEANOR)} Uses a cane.`);

  it("changes no answer, and can go back to the generated text", () => {
    expect(hpiOf(edited)).toMatchObject({ edited: true, added: [], dropped: [] });
    expect(edited.concerns).toBe(ELEANOR.concerns);
    expect(hpiOf(resetHpi(edited)).text).toBe(text(ELEANOR));
    expect(editHpi(ELEANOR, text(ELEANOR))).toBe(ELEANOR); // looking is not editing
  });

  it("is never replaced or left stale in silence when an answer changes", () => {
    const later = press(edited, "symptoms", "stiffness");
    const hpi = hpiOf(later);
    expect(hpi.text).toBe(edited.hpi!.text);
    expect(hpi.added.join()).toContain("stiffness");
    expect(hpi.dropped).toHaveLength(1);
    expect(handoffText(later, [])).toContain("Recorded after this text was edited.");
    expect(hpiOf(keepHpi(later))).toMatchObject({ text: edited.hpi!.text, added: [], dropped: [] });
  });

  it("notices when one of two equal sentences is no longer true", () => {
    let v = markSeparate(addConcern(start(), { region: "wrist", side: "right" }).visit, "c2");
    v = press(press(v, "treatments", "ice"), "treatments", "ice", "c2");
    v = press(editHpi(v, "Ice for both."), "treatments", "ice", "c2");
    expect(hpiOf(v).dropped).toEqual(["Has tried ice."]);
    v = markSeparate(addConcern(start(), { region: "wrist", side: "right" }).visit, "c2");
    v = editHpi(press(v, "treatments", "ice"), "Ice for the knee.");
    v = press(press(v, "treatments", "ice"), "treatments", "ice", "c2"); // moved to the wrist
    expect(hpiOf(v)).toMatchObject({ added: ["Has tried ice."], dropped: ["Has tried ice."] });
  });

  it("is saved with the visit, and a damaged one is refused", () => {
    expect(isVisit(JSON.parse(JSON.stringify(edited)))).toBe(true);
    expect(isVisit({ ...edited, hpi: { text: 3, from: [] } })).toBe(false);
    expect(isVisit({ ...edited, hpi: { text: "x" } })).toBe(false);
  });
});

// ---- Reset

const plain = (c: Concern | undefined) => c && { ...c, kept: undefined };
describe("resetting one complaint", () => {
  it("leaves the shared fall and care with the other one", () => {
    const v = resetConcern(ELEANOR, "c1"); // the knee holds them
    const [wrist, knee] = v.concerns;
    expect(knee).toEqual({ id: "c1", region: "knee", side: "left", answers: {}, shared: {}, notes: [] });
    expect(v.primary).toBe("c1");
    expect(wrist.answers.mechanism).toEqual(ELEANOR.concerns[0].answers.mechanism);
    expect(wrist.answers.treatments).toEqual(ELEANOR.concerns[0].answers.treatments);
    expect(text(v)).toContain("right wrist pain (secondary) after a fall on ice on Dec 29, 2026.");
    expect(text(v)).not.toMatch(/medial|swelling|either leg|X-ray/);
    // The knee is asked how it is related. The wrist is not asked anything again.
    expect(v.concerns.map((c) => needsRelation(v, c))).toEqual([false, true]);
    expect(isVisit(v)).toBe(true);
  });

  it("leaves the one it shared from untouched", () => {
    const v = resetConcern(ELEANOR, "c2");
    expect(concernOf(v, "c1")).toEqual(ELEANOR.concerns[0]);
    expect(text(v)).not.toContain("gripping");
  });

  it("leaves a third, unrelated complaint exactly as it was", () => {
    const three = addNote(markSeparate(typed(...JOURNEYS[0].shorthand, "l foot, stubbed 12/20, toe"), "c3"), "c3", "new shoes");
    for (const id of ["c1", "c2"]) {
      const v = resetConcern(three, id);
      expect(concernOf(v, "c3")).toEqual(concernOf(three, "c3"));
      expect(v.concerns.filter((c) => c.id !== id).every((c) => !needsRelation(v, c))).toBe(true);
    }
    const v = resetConcern(three, "c3");
    expect([concernOf(v, "c1"), concernOf(v, "c2")].map(plain)).toEqual([concernOf(three, "c1"), concernOf(three, "c2")].map(plain));
  });

  it("does not call an answer lost and new when another concern takes it over", () => {
    let v = press(press(start(), "mechanism", "fall"), "treatments", "ice");
    v = share(addConcern(v, { region: "wrist", side: "right" }).visit, "c2", "c1", ["event", "care"]);
    const left = hpiOf(removeConcern(editHpi(v, "My words."), "c1"));
    expect(left.added.filter((s) => left.dropped.includes(s))).toEqual([]);
    expect([...left.added, ...left.dropped].join(" ")).not.toContain("ice");

    let w = addConcern(start(), { region: "wrist", side: "right" }).visit;
    w = editHpi(press(w, "treatments", "ice", "c2"), "My words.");
    const linked = hpiOf(share(w, "c2", "c1", ["event", "care"]));
    expect(linked.added.filter((s) => linked.dropped.includes(s))).toEqual([]);
  });

  it("keeps an answer that sharing once moved, whatever is shared and split later", () => {
    let v = press(start(), "mechanism", "twist");
    v = markSeparate(addConcern(v, { region: "elbow", side: "left" }).visit, "c2");
    v = press(addConcern(v, { region: "wrist", side: "left" }).visit, "mechanism", "fall", "c3");
    v = resetConcern(share(v, "c3", "c2", ["event"]), "c2");
    expect(concernOf(v, "c3")!.answers.mechanism.picks).toEqual(["fall"]);
    v = unshare(share(v, "c3", "c1", ["event"]), "c3", "event");
    expect(concernOf(v, "c1")!.answers.mechanism.picks).toEqual(["twist"]);
  });

  it("never claims a relation nobody gave, and keeps an open one open", () => {
    let v = press(start(), "mechanism", "fall");
    v = addConcern(v, { region: "wrist", side: "right" }).visit; // not asked yet
    v = share(addConcern(v, { region: "elbow", side: "right" }).visit, "c3", "c1", ["event"]);
    for (const next of [resetConcern(v, "c1"), removeConcern(v, "c1")]) {
      expect(text(next)).not.toContain("separate");
      expect(needsRelation(next, concernOf(next, "c2")!)).toBe(true);
      expect(needsRelation(next, concernOf(next, "c3")!)).toBe(false);
    }
  });

  it("does not ask the others again how they are related", () => {
    let v = press(start(), "mechanism", "fall");
    v = markSeparate(addConcern(v, { region: "wrist", side: "right" }).visit, "c2");
    v = share(addConcern(v, { region: "elbow", side: "left" }).visit, "c3", "c1", ["event"]);
    v = resetConcern(v, "c1");
    expect(["c2", "c3", "c1"].map((id) => needsRelation(v, concernOf(v, id)!))).toEqual([false, false, true]);
  });

  it("never leaves documentation about what was cleared", () => {
    const edited = editHpi(ELEANOR, "Left knee pain with swelling.");
    expect(resetConcern(edited, "c1").hpi).toBeUndefined();
    expect(removeConcern(removeConcern(edited, "c1"), "c2").hpi).toBeUndefined();
    let v = press(start(), "prior", "none-prior");
    v = recordOutcome(v, "c1", "prior", "stands");
    expect(resetConcern(v, "c1").concerns[0].checked).toBeUndefined();
  });
});

// ---- Differences with the chart

const finding = (name: string, more: Partial<FHIRCondition> = {}, group: Finding["group"] = "active"): Finding => ({
  index: 0, name, orthopedic: true, group,
  condition: { resourceType: "Condition", verificationStatus: { coding: [{ code: "confirmed" }] }, ...more },
});
const status = () => "status active";
const compare = (v: Visit, ...findings: Finding[]) => discrepanciesIn(v, findings, status);
const DENIED = press(start(), "prior", "none-prior");

describe("differences between today and the chart", () => {
  it("finds the denied knee problem that Eleanor's chart lists, and keeps both", () => {
    const bundle = JSON.parse(readFileSync("data/simulation/v1/charts/k4.json", "utf8"));
    const Condition = bundle.entry.map((e: { resource: { resourceType: string } }) => e.resource).filter((r: { resourceType: string }) => r.resourceType === "Condition");
    const before = JSON.stringify(Condition);
    const { orthopedic } = buildBriefing({ records: { Condition } } as unknown as Chart);
    const [d] = compare(DENIED, ...orthopedic);
    expect(d).toMatchObject({ concernId: "c1", question: "prior", today: "denies prior problems or injuries of the left knee" });
    expect(d.records[0]).toMatchObject({ name: "Osteoarthritis of left knee", sideRecorded: true, confirmed: true });
    expect(levelOf(d)).toBe("Possible discrepancy");
    expect(JSON.stringify(Condition)).toBe(before);
    expect(text(DENIED)).not.toContain("arthritis"); // chart history stays out of today's history
    expect(handoffText(DENIED, [describeDiscrepancy(d)])).toMatch(/From the chart, not from today\. Possible discrepancy: .* Not clarified yet\./);
  });

  it("is a confirmed contradiction only after the patient was asked again, and can be taken back", () => {
    const osteo = finding("Osteoarthritis of left knee");
    const v = recordOutcome(DENIED, "c1", "prior", "stands");
    expect(levelOf(compare(v, osteo)[0])).toBe("Confirmed contradiction");
    expect(levelOf(compare(recordOutcome(DENIED, "c1", "prior", "unsure"), osteo)[0])).toBe("Discrepancy not resolved");
    expect(recordOutcome(v, "c1", "prior", undefined)).toEqual(DENIED);
    expect(answerIn(v, v.concerns[0], { id: "prior" })).toEqual(answerIn(DENIED, DENIED.concerns[0], { id: "prior" }));
    // A new answer or place was not asked about yet.
    const again = press(press(v, "prior", "prior-problem"), "prior", "none-prior");
    expect(compare(again, osteo)[0].outcome).toBeUndefined();
    expect(setPlace(v, "c1", { side: "right" }).concerns[0].checked).toBeUndefined();
    expect(isVisit(JSON.parse(JSON.stringify(v)))).toBe(true);
    expect(isVisit({ ...v, concerns: [{ ...v.concerns[0], checked: { prior: "resolved" } }] })).toBe(false);
  });

  it.each([
    "Osteoarthritis of right knee", "Osteoarthritis of left hip", "Fracture of left wrist", "High blood pressure",
    "No fracture of left knee", "Negative for left knee fracture", "Osteoarthritis of knee, father", "Awaiting left knee replacement",
    "Family history of left knee arthritis", "Suspected meniscus tear of left knee", "No history of knee injury", "Screening for osteoporosis",
  ])("is not raised by another side, another place or no history: %s", (name) => {
    expect(compare(DENIED, finding(name))).toEqual([]);
  });

  it.each([
    ["cervical", undefined, "Closed fracture of neck of left femur"], ["cervical", undefined, "Fracture of neck of humerus"], ["cervical", undefined, "Humeral neck fracture"], ["cervical", undefined, "Fracture of femur, neck"], ["cervical", undefined, "Fibular neck fracture"], ["cervical", undefined, "Mass of neck of pancreas"],
    ["cervical", undefined, "Fracture of femoral neck"], ["cervical", undefined, "Cervical dysplasia"], ["foot", "left", "Hand, foot and mouth disease"],
    ["lumbar", undefined, "Upper back pain"], ["hand", "left", "Osteoarthritis of right hand"],
  ] as const)("does not take a word for the wrong place: %s, %s, %s", (region, side, name) => {
    expect(compare(press(start(region, side), "prior", "none-prior"), finding(name))).toEqual([]);
  });

  it.each([
    ["wrist", "left", "Closed fracture of distal end of left radius"], ["cervical", undefined, "Degeneration of cervical intervertebral disc"],
    ["cervical", undefined, "Neck pain"], ["cervical", undefined, "Cervicalgia"], ["wrist", "left", "Colles fracture of left radius"], ["wrist", "left", "Fracture of lower end of left radius"],
    ["knee", "left", "Osteoarthritis of left knee, awaiting replacement"], ["knee", "left", "Injury of anterior cruciate ligament"], ["knee", "left", "Localized primary osteoarthritis of left knee"],
  ] as const)("finds the place in longer names: %s, %s, %s", (region, side, name) => {
    expect(compare(press(start(region, side), "prior", "none-prior"), finding(name))).toHaveLength(1);
  });

  it("is not raised without a denial", () => {
    const osteo = finding("Osteoarthritis of left knee");
    expect(compare(start(), osteo)).toEqual([]);
    expect(compare(press(start(), "prior", "prior-problem"), osteo)).toEqual([]);
    for (const s of ["unsure", "declined"] as const) expect(compare(put(start(), "prior", (a) => setState(a, s)), osteo)).toEqual([]);
    expect(compare(press(start(), "surgery", "no-surgery"), osteo)).toEqual([]); // arthritis is no operation
  });

  it("is not raised by a chart that lists nothing, which is only incomplete", () => {
    expect(compare(DENIED)).toEqual([]);
    expect(compare(press(start(), "prior", "prior-problem"))).toEqual([]);
  });

  it("says when the chart gives no side, no status or no confirmation", () => {
    const [d] = compare(DENIED, finding("Knee pain", { verificationStatus: undefined }));
    expect(describeDiscrepancy(d)).toContain("side not given, not recorded as confirmed");
  });

  it("takes a condition recorded with today's injury as today's problem", () => {
    const v = put(press(DENIED, "mechanism", "fall"), "injury-date", (a) => setWhen(a, { kind: "date", date: "2026-12-29" }));
    expect(compare(v, finding("Sprain of left knee", { onsetDateTime: "2026-12-29" }))).toEqual([]);
    expect(compare(v, finding("Sprain of left knee", { onsetDateTime: "2024-02" }))).toHaveLength(1);
    const about = put(press(DENIED, "mechanism", "fall"), "injury-date", (a) => setWhen(a, { kind: "ago", unit: "week", count: 2 }));
    expect(compare(about, finding("Sprain of left knee", { onsetDateTime: "2026-12-14" }))).toEqual([]);
    expect(compare(about, finding("Sprain of left knee", { onsetDateTime: "2026-11-01" }))).toHaveLength(1);
  });

  it("compares denied surgery with recorded operations only", () => {
    const v = press(start(), "surgery", "no-surgery");
    expect(compare(v, finding("History of left knee replacement"))[0]).toMatchObject({ question: "surgery" });
    for (const name of ["Left knee ACL repair", "Presence of artificial left knee joint", "Left knee replacement, declined physical therapy", "Unicompartmental prosthesis of left knee"]) expect(compare(v, finding(name))).toHaveLength(1);
    for (const name of ["History of right knee replacement", "Candidate for left knee surgery", "Left knee replacement planned", "Left knee arthroscopy scheduled", "Osteoarthritis of left knee, awaiting replacement", "Fracture of left knee, surgery not required"]) expect(compare(v, finding(name))).toEqual([]);
  });

  it("never hides a recorded operation because the symptoms are older", () => {
    const v = put(press(start(), "surgery", "no-surgery"), "onset", (a) => setWhen(a, { kind: "ago", unit: "month", count: 3 }));
    expect(compare(v, finding("History of left knee replacement", { onsetDateTime: "2026-10-14" }))).toHaveLength(1);
  });

  it("compares a single denial with that kind of record only", () => {
    const v = press(start(), "prior", "prior-injury", "c1", true);
    expect(compare(v, finding("Osteoarthritis of left knee"))).toEqual([]);
    expect(compare(v, finding("Sprain of left knee"))).toHaveLength(1);
    const both = press(v, "prior", "prior-problem", "c1", true);
    expect(compare(both, finding("Sprain of left knee"), finding("Osteoarthritis of left knee"))[0].records).toHaveLength(2);
    // An injury they do report does not hide a problem they deny.
    const mixed = press(press(start(), "prior", "prior-injury"), "prior", "prior-problem", "c1", true);
    expect(compare(mixed, finding("Osteoarthritis of left knee"))).toHaveLength(1);
  });

  it("still counts resolved conditions, because the question is about the past", () => {
    expect(compare(DENIED, finding("Fracture of left knee", {}, "other"))).toHaveLength(1);
  });
});
