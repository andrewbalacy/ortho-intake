import { describe, expect, it } from "vitest";
import { applyDraft, standingOf } from "@/lib/intake/capture/apply";
import { choose, confirmation, continues, NO_EDITS, press } from "@/lib/intake/capture/confirm";
import { readText } from "@/lib/intake/capture/read";
import { hpiText, writeHpi } from "@/lib/intake/hpi";
import { titleOf } from "@/lib/intake/questions";
import { isVisit } from "@/lib/intake/store";
import type { Visit } from "@/lib/intake/types";
import { addConcern, answerIn, choose as pick, concernOf, emptyVisit, questionsIn, setAnswer } from "@/lib/intake/visit";

const TODAY = "2026-12-30";
const EXAMPLE = "Left knee pain after slipping on ice yesterday, medial pain, swelling, difficulty bearing weight, denies numbness or tingling, tried ice and Tylenol with minimal relief.";
const read = (text: string) => readText(text, TODAY);
const say = (text: string, ask = false) => read(text).proposals.filter((p) => Boolean(p.ask) === ask).map((p) => `${p.question}:${p.deny ? "-" : ""}${p.option ?? p.state ?? (p.when && "date" in p.when ? p.when.date : "when")}`);
const places = (text: string) => read(text).places.map((p) => titleOf(p));
const unread = (text: string) => { const d = read(text); return d.unread.map((u) => text.slice(u.from, u.to)).join(" | "); };
const add = (visit: Visit, text: string, edits = NO_EDITS) => {
  const c = confirmation(visit, read(text), edits);
  return applyDraft(visit, c.draft, c.chosen, c.notes.filter((n) => n.on));
};
const answer = (visit: Visit, at: number, id: string) => answerIn(visit, visit.concerns[at], questionsIn(visit, visit.concerns[at]).find((q) => q.id === id)!);

describe("the example of the assignment", () => {
  it("becomes the structured answers, and the HPI comes from those", () => {
    expect(say(EXAMPLE)).toEqual(["mechanism:fall", "details:on-ice", "injury-date:2026-12-29", "spots:knee-inner", "symptoms:swelling", "limits:bearing-weight", "sensation:none-left-leg", "treatments:ice", "treatments:tylenol", "response:minimal"]);
    expect(say(EXAMPLE, true)).toEqual([]);
    const { visit } = add(emptyVisit("sim-k4"), EXAMPLE);
    expect(hpiText(writeHpi(visit))).toBe("The patient presents with left knee pain after a fall on ice on Dec 29, 2026. The pain is located at the medial aspect, with swelling and difficulty bearing weight. Denies numbness or tingling in the left leg. Has tried ice and Tylenol with minimal relief.");
    expect(visit.sources).toEqual([EXAMPLE]);
    expect(isVisit(JSON.parse(JSON.stringify(visit)))).toBe(true);
  });
  it("places nothing on the body map", () => {
    expect(add(emptyVisit("sim-k4"), EXAMPLE).visit.concerns[0].markers).toBeUndefined();
  });
});

describe("denials", () => {
  it.each([
    ["Right wrist pain. No swelling, bruising yes.", ["symptoms:-swelling", "symptoms:bruising"]],
    ["Left knee. Swelling none. Bruising none. Numbness negative.", ["symptoms:-swelling", "symptoms:-bruising", "sensation:none-left-leg"]],
    ["L shoulder: swelling - no, weakness - yes", ["symptoms:-swelling", "symptoms:weakness"]],
    ["swelling in left knee no bruising stairs are hard but walking is okay", ["symptoms:swelling", "symptoms:-bruising", "limits:stairs", "limits:-walking"]],
    ["R shoulder (not L), swelling, n/t down R arm", ["symptoms:swelling", "sensation:right-arm"]],
    ["Left knee, no numbness, no tingling, no swelling", ["sensation:none-left-leg", "symptoms:-swelling"]],
  ])("%s", (text, expected) => expect(say(text).filter((x) => !x.startsWith("spots"))).toEqual(expected));

  it("asks how far a denial reaches when a list leaves it open", () => {
    expect(say("Denies pain, swelling, bruising of right wrist.")).toEqual(["spots:no-pain"]);
    expect(say("Denies pain, swelling, bruising of right wrist.", true)).toEqual(["symptoms:-swelling", "symptoms:-bruising"]);
  });
  it("never takes silence for a denial", () => {
    expect(say("Left knee pain")).toEqual(["spots:one-spot"]);
    const { visit } = add(emptyVisit("x"), "Left knee pain");
    expect(Object.keys(visit.concerns[0].answers)).toEqual(["spots"]);
  });
  it("reads nothing into what is asked, hoped or not tolerated", () => {
    expect(say("Left wrist pain. Allergic to ibuprofen. Asking about a brace. Wants an MRI.")).toEqual(["spots:one-spot"]);
    expect(unread("Left wrist pain. Allergic to ibuprofen. Asking about a brace.")).toBe("Allergic to ibuprofen | Asking about a brace");
  });
});

describe("which side and which person", () => {
  it.each([
    ["twisted the left no sorry the right knee on sunday", ["Right knee"]],
    ["The patient denies left shoulder pain. Right shoulder is painful.", ["Right shoulder"]],
    ["Left wrist pain after a fall. Right wrist is fine.", ["Left wrist"]],
    ["Right wrist pain. The left wrist was broken years ago.", ["Right wrist"]],
    ["Her mom has bad knees. Left hip aches.", ["Left hip"]],
    ["R shoulder pain after a fall, denies neck pain, no elbow pain", ["Right shoulder"]],
    ["Neck pain, radiates to R shoulder", ["Neck"]],
    ["left knee and right wrist pain", ["Left knee", "Right wrist"]],
    ["s/p L TKA 10/14/26", ["Left knee"]],
  ])("%s", (text, expected) => expect(places(text)).toEqual(expected));

  it("does not give the patient the operation of someone else or of the other side", () => {
    expect(say("Right groin pain. Mother had both hips replaced.").some((x) => x.startsWith("surgery"))).toBe(false);
    expect(say("right knee pain, had left knee replaced 2020, right knee no surgery")).toContain("surgery:no-surgery");
    expect(say("right knee pain, had left knee replaced 2020, right knee no surgery")).not.toContain("surgery:had-surgery");
  });
  it("leaves the side open if it is not said", () => {
    const c = confirmation(emptyVisit("x"), read("knee pain and swelling, no numbness"), NO_EDITS);
    expect(c.toCheck).toBe(2);
    expect(c.places[0].place.side).toBeUndefined();
  });
});

describe("what is open is asked", () => {
  it.each([
    ["Left knee pain. Maybe some swelling.", "symptoms:swelling"],
    ["Left knee was swollen at first, gone now.", "symptoms:swelling"],
    ["Left knee pain. Ice helps.", "response:some"],
    ["Right wrist pain. Slipped. No injury.", "mechanism:no-injury"],
    ["Right ankle swelling laterally", "spots:ankle-outer"],
    ["Left knee pain, pain with stairs", "limits:stairs"],
  ])("%s", (text, expected) => {
    expect(say(text, true)).toContain(expected);
    expect(say(text)).not.toContain(expected);
  });
  it("is not recorded unless someone chooses it, and its words are kept", () => {
    const { visit } = add(emptyVisit("x"), "Left knee pain. Maybe some swelling.");
    expect(visit.concerns[0].answers.symptoms).toBeUndefined();
    expect(visit.concerns[0].notes.map((n) => n.text)).toEqual(["Maybe some swelling"]);
  });
});

describe("one event for two places", () => {
  it("is shared if one sentence says so", () => {
    const { visit } = add(emptyVisit("x"), "Slipped on ice yesterday, left knee and right wrist pain. Ice, no relief.");
    expect(answer(visit, 1, "mechanism")?.picks).toEqual(["fall"]);
    expect(visit.concerns[1].shared.event).toBe("c1");
  });
  it("is asked if it does not", () => {
    const c = confirmation(emptyVisit("x"), read("rt knee - fell on ice yesterday. lt wrist too."), NO_EDITS);
    expect(c.places[1].link).toMatchObject({ on: undefined, ask: "Did the same event hurt both?" });
    const yes = add(emptyVisit("x"), "rt knee - fell on ice yesterday. lt wrist too.", { ...NO_EDITS, link: { [c.places[1].id]: true } });
    expect(yes.visit.concerns[1].shared.event).toBe("c1");
  });
  it("is not assumed for a separate complaint", () => {
    const d = read("R elbow pain x 3 mos, no injury. Also L big toe, stubbed 12/20, sore.");
    expect(d.links).toEqual([]);
    expect(d.proposals.filter((p) => p.question === "mechanism").map((p) => [p.place, p.option])).toEqual([["p1", "no-injury"], ["p2", "hit"]]);
  });
});

describe("what is recorded already", () => {
  const start = () => {
    const a = addConcern(emptyVisit("x"), { region: "knee", side: "left" });
    const q = questionsIn(a.visit, concernOf(a.visit, a.id)!).find((x) => x.id === "symptoms")!;
    return setAnswer(a.visit, a.id, q, pick(q, undefined, "swelling", { deny: true })!);
  };
  it("is never replaced without a press", () => {
    const before = start();
    const d = read("Left knee swelling and stiffness");
    expect(d.proposals.map((p) => standingOf(before, d, p).standing)).toEqual(["differs", "new"]);
    const after = add(before, "Left knee swelling and stiffness").visit;
    expect(answer(after, 0, "symptoms")).toMatchObject({ picks: ["stiffness"], denied: ["swelling"] });
    const c = confirmation(before, d, NO_EDITS);
    const changed = add(before, "Left knee swelling and stiffness", press(NO_EDITS, c.places[0].rows[0].check[0])).visit;
    expect(answer(changed, 0, "symptoms")?.picks.sort()).toEqual(["stiffness", "swelling"]);
    expect(answer(changed, 0, "symptoms")?.denied).toBeUndefined();
  });
  it("is not asked about when it is the same", () => {
    const d = read("Left knee, no swelling");
    expect(standingOf(start(), d, d.proposals[0]).standing).toBe("same");
    expect(confirmation(start(), d, NO_EDITS).count).toBe(0);
  });
  it("joins the open concern if no body part is named", () => {
    const before = start();
    const d = readText("stiff, worse since Monday, no numbness", TODAY, before.concerns);
    expect(d.places).toMatchObject([{ region: "knee", side: "left" }]);
    expect(applyDraft(before, d, new Set(d.proposals.map((p) => p.id))).visit.concerns).toHaveLength(1);
  });
  it("opens another concern for another side", () => {
    expect(add(start(), "Right knee pain").visit.concerns.map(titleOf)).toEqual(["Left knee", "Right knee"]);
  });
});

describe("corrections before adding", () => {
  const view = (text: string, edits = NO_EDITS) => confirmation(emptyVisit("x"), read(text), edits);
  it("moves the numbness with the side", () => {
    const text = "Left knee pain, no numbness";
    const { visit } = add(emptyVisit("x"), text, { ...NO_EDITS, side: { [view(text).places[0].id]: "right" } });
    expect(titleOf(visit.concerns[0])).toBe("Right knee");
    expect(answer(visit, 0, "sensation")?.picks).toEqual(["none-right-leg"]);
  });
  it("replaces one answer, and takes it back", () => {
    const v = view("Left knee pain. Twisted it.");
    const row = v.places[0].rows.find((r) => r.q.id === "mechanism")!;
    const edits = choose(NO_EDITS, v.places[0].id, row, "fall");
    expect(answer(add(emptyVisit("x"), "Left knee pain. Twisted it.", edits).visit, 0, "mechanism")?.picks).toEqual(["fall"]);
  });
  it("gives the degree of relief that someone chose", () => {
    const text = "Left knee pain. Ice and Tylenol help.";
    const v = view(text);
    const row = v.places[0].rows.find((r) => r.q.id === "response")!;
    expect(row.settled).toBe(false);
    const edits = choose(NO_EDITS, v.places[0].id, row, "good");
    expect(view(text, edits).toCheck).toBe(0);
    expect(answer(add(emptyVisit("x"), text, edits).visit, 0, "response")?.picks).toEqual(["good"]);
  });
  it("leaves out a body part that was read wrongly, and keeps its words", () => {
    const text = "Left knee pain. Right hip sore.";
    const edits = { ...NO_EDITS, dropped: [view(text).places[1].id] };
    const { visit } = add(emptyVisit("x"), text, edits);
    expect(visit.concerns).toHaveLength(1);
    expect(visit.concerns[0].notes.map((n) => n.text)).toEqual(["Right hip sore"]);
  });
});

describe("times", () => {
  it.each([
    ["l shoulder pain x3wks after fall off ladder", "injury-date:when"],
    ["Right hip pain for about a year. Steroid shot gave good relief for a month.", "onset:when"],
    ["R shoulder pain, saw pcp 12/10, xrays neg", "seen-date:2026-12-10"],
    ["low back pain started Monday. Couldn't sleep last night.", "onset:2026-12-28"],
  ])("%s", (text, expected) => expect(say(text).filter((x) => /date|onset/.test(x))).toEqual([expected]));
});

describe("sentences that were read wrongly once", () => {
  it.each([
    ["the patient says her left knee is okay, it's the right one that hurts", ["Right knee"], ["spots:one-spot"]],
    ["L wrist pain, + swelling, - bruising", ["Left wrist"], ["spots:one-spot", "symptoms:swelling", "symptoms:-bruising"]],
    ["Pt is a 52 y/o F with R knee pain s/p MVC. Heat, no relief, Aleve doesn't help.", ["Right knee"], ["spots:one-spot", "mechanism:vehicle", "treatments:heat", "response:no-relief", "treatments:naproxen", "response:no-relief"]],
    ["Right knee pain. Brace. Percocet helps.", ["Right knee"], ["spots:one-spot", "treatments:brace"]],
    ["Neck stiff. Can't turn head to the left. No arm pain numbness or weakness.", ["Neck"], ["symptoms:stiffness", "limits:turning-head", "sensation:none-either-arm"]],
    ["low back pain, left foot feels numb", ["Low back"], ["spots:one-spot"]],
    ["Left ankle pain. Urgent care: xrays negative.", ["Left ankle"], ["spots:one-spot", "seen:urgent-care", "imaging:xray"]],
    ["Right knee swelling. No fall.", ["Right knee"], ["symptoms:swelling"]],
  ])("%s", (text, where, answers) => {
    expect(places(text)).toEqual(where);
    expect(say(text)).toEqual(answers);
  });
  it("keeps what it recognized but could not use", () => {
    expect(unread("Right knee swelling. No fall. Took colchicine.")).toBe("No fall | Took colchicine");
  });
});

// Each of these once recorded something that was not said, or the wrong side.
describe("lessons from texts that were new to the reader", () => {
  const read = (text: string) => [places(text).join(" + "), ...say(text)];
  it.each<[string, string[]]>([
    ["tripped on a curb and put his hand out its the right wrist, he broke the left one when he was a kid", ["Right wrist", "mechanism:fall", "details:tripped"]],
    ["He had right shoulder surgery in June and is doing well. Now his left shoulder bothers him.", ["Left shoulder"]],
    ["hip pain right side no wait left side", ["Left hip", "spots:one-spot"]],
    ["left heel pain stretching didnt do anything", ["Left heel", "spots:foot-heel", "treatments:therapy", "response:no-relief"]],
    ["left hand numbness, a wrist brace at night helps some", ["Left hand", "sensation:left-hand", "treatments:brace", "response:some"]],
    ["R hand dominant. L wrist pain", ["Left wrist", "spots:one-spot"]],
    ["Left knee pain. Calf isn't swollen.", ["Left knee", "spots:one-spot"]],
    ["L wrist pain. Elbow fine.", ["Left wrist", "spots:one-spot"]],
    ["R shoulder pain. Neck stiff initially. Heat some relief.", ["Right shoulder", "spots:one-spot", "treatments:heat", "response:some"]],
    ["Right wrist is sore on the back side", ["Right wrist", "spots:wrist-back"]],
    ["LBP. Neg n/t BLE.", ["Low back", "sensation:none-either-leg"]],
    ["neck is stiff nothing happened its hard to turn his head", ["Neck", "symptoms:stiffness", "mechanism:no-injury", "limits:turning-head"]],
    ["low back pain radiating down the left leg to the calf", ["Low back", "travels:left-leg"]],
    ["The appointment says left shoulder, but he told me it's the right.", ["Right shoulder"]],
    ["Left knee pain. He's not up for surgery.", ["Left knee", "spots:one-spot"]],
    ["Left knee pain. Considering an injection.", ["Left knee", "spots:one-spot"]],
    ["It's not her shoulder, it's her neck. Neck pain.", ["Neck", "spots:one-spot"]],
    ["Groin pain on the right. Left hip was replaced in 2018 and is fine.", ["Right hip", "spots:hip-groin"]],
    ["right ring finger pain at the middle joint", ["Right ring finger", "spots:one-spot"]],
    ["low back pain stiff in the morning his wife has the list of his pills", ["Low back", "spots:one-spot", "symptoms:stiffness"]],
    ["low back pain he did therapy last year", ["Low back", "spots:one-spot"]],
    ["Wrist pain, the left. Her right wrist has an old plate in it, and that one's fine.", ["Left wrist", "spots:one-spot"]],
    ["Left wrist pain. No deformity, swelling, or discoloration.", ["Left wrist", "spots:one-spot", "symptoms:-swelling"]],
    ["A three-month history of pain in the right elbow.", ["Right elbow", "onset:when", "spots:one-spot"]],
    ["Came down on somebody's foot and the right ankle is swollen.", ["Right ankle", "symptoms:swelling"]],
    ["right ankle hurts swollen yes bruised no numb no", ["Right ankle", "spots:one-spot", "symptoms:swelling", "symptoms:-bruising", "sensation:none-right-foot"]],
    ["He planted his foot and the right knee hurts.", ["Right knee", "spots:one-spot"]],
    ["right shoulder pain, denies neck sx", ["Right shoulder", "spots:one-spot"]],
    ["left knee pain. She does her exercises and ices it, and the ice gives some relief.", ["Left knee", "spots:one-spot", "treatments:therapy", "treatments:ice", "response:some"]],
    ["low back pain, scheduled to start therapy next week", ["Low back", "spots:one-spot"]],
    ["left knee pain hasnt been seen anywhere", ["Left knee", "spots:one-spot", "seen:not-seen"]],
  ])("%s", (text, expected) => {
    expect(read(text).sort()).toEqual([...expected].sort());
  });
  it("gives each complaint its own event", () => {
    const d = readText("1) R knee pain x 3 mo. 2) L shoulder pain x 1 wk after lifting a box.", TODAY);
    expect(d.proposals.filter((p) => p.place === "p1").map((p) => p.question)).toEqual(["spots", "onset"]);
    expect(d.proposals.filter((p) => p.place === "p2").map((p) => p.question).sort()).toEqual(["injury-date", "mechanism", "spots"]);
  });
  it("asks when the text says that there was no fall", () => {
    expect(say("He slipped on the ice but didn't fall. Right groin pain.", true)).toContain("mechanism:fall");
  });
  it("quotes the words as they were typed, also where it read them in full", () => {
    const text = "L knee pain, no prior surg, hasnt tried anything";
    const d = readText(text, TODAY);
    expect(d.text).toBe(text);
    expect(d.proposals.map((p) => text.slice(p.from, p.to))).toEqual(["pain", "no prior surg", "hasnt tried anything"]);
  });
});

describe("a description beside what is recorded already", () => {
  const visitWith = (...texts: string[]) => texts.reduce((v, t) => add(v, t).visit, emptyVisit("x"));
  const open = (visit: Visit, text: string, edits = NO_EDITS) => confirmation(visit, read(text), edits);
  const hpi = (visit: Visit) => hpiText(writeHpi(visit));

  it("does not give the day and details of one event to another", () => {
    const before = visitWith("Left knee pain, twisted it");
    const text = "Left knee pain, fell on ice yesterday";
    const after = add(before, text).visit;
    expect(hpi(after)).toContain("twisting");
    expect(hpi(after)).not.toMatch(/Dec 29|on ice on/);
    expect(answer(after, 0, "injury-date")).toBeUndefined();
    // Once the fall is chosen, its day and the ice come with it.
    const row = open(before, text).places[0].rows.find((r) => r.q.id === "mechanism")!;
    const chosen = add(before, text, press(NO_EDITS, row.check[0])).visit;
    expect(hpi(chosen)).toMatch(/fall on ice on Dec 29, 2026/);
  });
  it("does not give what was done at one visit to another", () => {
    const before = visitWith("Left knee pain, seen at urgent care");
    const after = add(before, "Left knee pain, went to the ER 12/28 and had an MRI").visit;
    expect(answer(after, 0, "seen")?.picks).toEqual(["urgent-care"]);
    expect(answer(after, 0, "seen-date")).toBeUndefined();
    expect(answer(after, 0, "imaging")).toBeUndefined();
  });
  it("asks before a link replaces what a place has of its own", () => {
    const before = visitWith("Left knee pain after a fall", "Right wrist pain, twisted it");
    const text = "Left knee and right wrist pain after slipping on ice yesterday.";
    const c = open(before, text);
    expect(c.places[1].link?.on).toBeUndefined();
    expect(c.places[1].link?.ask).toMatch(/has answers of its own/);
    expect(c.toCheck).toBeGreaterThan(0);
    const after = add(before, text).visit;
    expect(answer(after, 1, "mechanism")?.picks).toEqual(answer(before, 1, "mechanism")?.picks);
  });
  it("adds nothing to a knee when it is not said which", () => {
    const before = visitWith("Left knee pain", "Right knee pain");
    const c = open(before, "knee bruising");
    expect(c.places[0].why).toMatch(/side is not said/);
    expect([c.count, c.draft.places.length, c.notes.length]).toEqual([0, 0, 0]);
    expect(add(before, "knee bruising").visit).toEqual(before);
    const after = add(before, "knee bruising", { ...NO_EDITS, side: { [c.places[0].id]: "right" } }).visit;
    expect(answer(after, 0, "symptoms")).toBeUndefined();
    expect(answer(after, 1, "symptoms")?.picks).toEqual(["bruising"]);
  });
  it("asks whether one side belongs to both, and both to one side", () => {
    for (const [one, two] of [["Both knees pain and swelling", "Left knee no swelling, bruising"], ["Left knee pain", "Both knees swelling"]]) {
      const before = visitWith(one);
      const c = open(before, two);
      expect(c.places[0].why).toMatch(/Recorded now/);
      expect(add(before, two).visit).toEqual(before);
    }
    const before = visitWith("Both knees pain and swelling");
    const c = open(before, "Left knee no swelling, bruising", { ...NO_EDITS, side: { [open(before, "Left knee no swelling, bruising").places[0].id]: "both" } });
    expect(c.places[0].rows.flatMap((r) => r.check.map((x) => x.standing))).toContain("differs");
  });
  it("keeps the same words once", () => {
    const text = "Left knee pain, feels like a zipper";
    const visit = visitWith(text, text);
    expect(visit.sources).toEqual([text]);
    expect(visit.concerns[0].notes).toHaveLength(1);
  });
});

describe("words and sides that belong somewhere", () => {
  it("keeps a note with the body part it was said about, and lets that be corrected", () => {
    const text = "Left knee pain and swelling. Right wrist pain, maybe some bruising.";
    const { visit } = add(emptyVisit("x"), text);
    expect(visit.concerns.map((c) => c.notes.map((n) => n.text))).toEqual([[], ["maybe some bruising"]]);
    const knee = confirmation(emptyVisit("x"), read(text), NO_EDITS).places[0].id;
    const moved = add(emptyVisit("x"), text, { ...NO_EDITS, about: { "maybe some bruising": knee } }).visit;
    expect(moved.concerns.map((c) => c.notes.length)).toEqual([1, 0]);
  });
  it.each(["L knee pain, n/t BLE", "Left knee pain, no numbness in the legs"])("keeps both legs when the side of the knee is corrected: %s", (text) => {
    const option = (edits = NO_EDITS) => confirmation(emptyVisit("x"), read(text), edits).places[0].rows.find((r) => r.q.id === "sensation")!.ready[0].p.option;
    const id = confirmation(emptyVisit("x"), read(text), NO_EDITS).places[0].id;
    expect(option()).toMatch(/both|either/);
    expect(option({ ...NO_EDITS, side: { [id]: "right" } })).toBe(option());
  });
  it("makes two complaints of two sides in sentences of their own, and no complaint of a denied one", () => {
    expect(places("Left knee is swollen and painful. Right shoulder pain. Right knee hurts, no swelling.")).toEqual(["Left knee", "Right shoulder", "Right knee"]);
    expect(places("Right shoulder pain. She denies weakness, stiffness, neck pain and paresthesias.")).toEqual(["Right shoulder"]);
    expect(places("Denies left knee pain.")).toEqual([]);
    expect(say("R groin pain x3-4 mo", true)).toEqual(["onset:when"]);
    expect(places("left knee pain and left wrist no right wrist pain she fell on the ice yesterday")).toEqual(["Left knee", "Right wrist"]);
    expect(say("Low back pain, worse on the left. No symptoms on the right.")).not.toContain("spots:lumbar-right");
    expect(say("left knee pain. She has not tried any medication.")).not.toContain("treatments:nothing");
  });
});

describe("what belongs to another event, text or body part", () => {
  const visitWith = (...texts: string[]) => texts.reduce((v, t) => add(v, t).visit, emptyVisit("x"));
  it("holds the details of the same kind of event on another day", () => {
    const fall = add(visitWith("Left knee pain after a fall on 12/1"), "Left knee pain, fell on ice yesterday").visit;
    expect(answer(fall, 0, "injury-date")?.when).toEqual({ kind: "date", date: "2026-12-01" });
    expect(answer(fall, 0, "details")).toBeUndefined();
    const seen = add(visitWith("Left knee pain, went to urgent care 12/1"), "Left knee pain, went to urgent care 12/28 and had an MRI").visit;
    expect(answer(seen, 0, "imaging")).toBeUndefined();
  });
  it("still adds details of the event that is recorded", () => {
    const { visit } = add(visitWith("Left knee pain after a fall yesterday"), "Left knee pain, fell on ice yesterday");
    expect(answer(visit, 0, "details")?.picks).toEqual(["on-ice"]);
  });
  it("names the body part in a note if nobody confirmed it", () => {
    const { visit } = add(emptyVisit("x"), "Left knee is swollen and painful. Right knee hurts, no swelling.");
    expect(visit.concerns).toHaveLength(1);
    expect(visit.concerns[0].notes.length).toBeGreaterThan(0);
    expect(visit.concerns[0].notes.every((n) => n.text.startsWith("Right knee: "))).toBe(true);
  });
  it("says that a link waits for a side", () => {
    const c = confirmation(visitWith("Left knee pain"), read("Knee and right wrist pain after a fall yesterday"), NO_EDITS);
    expect(c.places[1].link).toMatchObject({ on: undefined, ask: expect.stringMatching(/First choose the side/) });
  });
  it("knows an edited text from a new one", () => {
    expect(continues("left knee pain and swelling", "left knee pain and some swelling, tried ice")).toBe(true);
    expect(continues("", "left knee")).toBe(true);
    expect(continues("left knee pain and swelling", "")).toBe(false);
    expect(continues("left knee pain and swelling", "Left knee bruising after a fall")).toBe(false);
  });
});
