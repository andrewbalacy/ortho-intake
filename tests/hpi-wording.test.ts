import { describe, expect, it } from "vitest";
import { drawingOf } from "@/lib/intake/body/drawings";
import { fromBox } from "@/lib/intake/body/geometry";
import { addMarker, describeMarker, nameMarker, setTravel, toggleMove, toggleSymptom } from "@/lib/intake/body/markers";
import { editHpi, gapsIn, handoffText, hpiOf, hpiText, writeHpi } from "@/lib/intake/hpi";
import { isVisit } from "@/lib/intake/store";
import type { Side, Symptom, Visit } from "@/lib/intake/types";
import { addConcern, answerIn, choose, concernOf, conflictsIn, emptyVisit, questionsIn, setAnswer, setState, share } from "@/lib/intake/visit";

// What Andrew saw on a phone: wording that the body map made awkward, and a denial written twice.

const start = (region = "knee", side: Side | undefined = region === "lumbar" ? undefined : "left") => addConcern(emptyVisit("sim-k4"), { region, side }).visit;
const at = (view: string, zone: string) => fromBox(drawingOf(view).zones.find((z) => z.id === zone)!.at);
const point = (v: Visit, c: string, view: string, zone: string, symptoms: Symptom[], side?: "left" | "right") => {
  const placed = addMarker(v, c, { view, at: at(view, zone), ...(side ? { side } : {}) })!;
  return symptoms.reduce((next, s) => toggleSymptom(next, c, placed.id, s, zone), placed.visit);
};
const press = (v: Visit, c: string, id: string, option: string, deny = false) => {
  const q = questionsIn(v, concernOf(v, c)!).find((x) => x.id === id)!;
  return setAnswer(v, c, q, choose(q, answerIn(v, concernOf(v, c)!, q), option, { deny }));
};
const travelTo = (v: Visit, c: string, zone: string) => {
  const m = concernOf(v, c)!.markers!.at(-1)!;
  return setTravel(v, c, m.id, { view: "lumbar-legs-back", at: at("lumbar-legs-back", zone), name: zone });
};
const text = (v: Visit) => hpiText(writeHpi(v));
const count = (s: string, part: string) => s.split(part).length - 1;
// A knee and a low back, hurt in one fall.
const both = () => {
  let v = press(start(), "c1", "mechanism", "fall");
  v = addConcern(v, { region: "lumbar" }).visit;
  const back = v.concerns[1].id;
  return { v: share(v, back, "c1", ["event"]), back };
};

describe("symptoms at places on the body map", () => {
  it("join places that have the same symptoms", () => {
    const v = point(point(start(), "c1", "knee-front", "outer", ["pain", "swelling"], "left"), "c1", "knee-front", "kneecap", ["pain", "swelling"], "left");
    expect(text(v)).toBe("The patient presents with left knee pain. The patient reports pain and swelling involving the lateral and anterior aspects of the left knee.");
  });
  it("stay apart where the symptoms differ", () => {
    const v = point(point(start(), "c1", "knee-front", "outer", ["pain"], "left"), "c1", "knee-front", "kneecap", ["swelling"], "left");
    expect(text(v)).toContain("The patient reports pain involving the lateral aspect of the left knee and swelling involving the anterior aspect of the left knee.");
  });
  it("say that a place is unconfirmed, and name no aspect", () => {
    const placed = addMarker(start(), "c1", { view: "knee-front", at: at("knee-front", "inner"), side: "left" })!;
    const v = toggleSymptom(placed.visit, "c1", placed.id, "pain");
    expect(text(v)).toContain("The patient reports pain at an unconfirmed location on the front of the left knee (marked on the body map).");
    expect(text(v)).not.toMatch(/medial|lateral|anterior/);
  });
  it("are not said again by the buttons", () => {
    let v = point(start(), "c1", "knee-front", "inner", ["pain", "swelling"], "left");
    v = press(press(press(v, "c1", "spots", "knee-inner"), "c1", "symptoms", "swelling"), "c1", "limits", "walking");
    expect(text(v)).toBe("The patient presents with left knee pain. The patient reports pain and swelling involving the medial aspect of the left knee. Reports difficulty walking.");
  });
});

describe("travel", () => {
  const back = (...symptoms: Symptom[]) => travelTo(point(start("lumbar"), "c1", "lumbar-back", "left", symptoms), "c1", "left-calf");
  const id = (v: Visit) => concernOf(v, "c1")!.markers![0].id;

  it("belongs to the only symptom there is", () => {
    expect(text(back("pain"))).toContain("The patient reports pain traveling from the left side of the low back to the left calf.");
  });
  it("is never assumed for several symptoms", () => {
    const v = back("pain", "numbness");
    expect(text(v)).toContain("pain and numbness involving the left side of the low back, traveling to the left calf (which symptom travels was not recorded).");
    expect(gapsIn(v)[0].topics).toContain("which symptom travels");
    expect(describeMarker(concernOf(v, "c1")!.markers![0])).toContain("what travels to left calf is not recorded");
    // Neither of the two questions about the legs counts as answered.
    expect(gapsIn(v)[0].topics).toEqual(expect.arrayContaining(["pain going down the legs", "numbness or tingling in the legs"]));
  });
  it("is written of the symptoms it was said of", () => {
    const v = toggleMove(back("pain", "numbness"), "c1", 2, "pain");
    expect(id(v)).toBe(2);
    expect(text(v)).toContain("The patient reports pain and numbness involving the left side of the low back, with pain traveling to the left calf.");
    expect(gapsIn(v)[0].topics).not.toContain("which symptom travels");
    expect(gapsIn(v)[0].topics).toContain("numbness or tingling in the legs");
    expect(text(toggleMove(v, "c1", 2, "numbness"))).toContain("pain and numbness traveling from the left side of the low back to the left calf.");
  });
  it("does not pass to a symptom that is added later, or that is left over", () => {
    const added = toggleSymptom(back("pain"), "c1", 2, "numbness");
    expect(text(added)).toContain("with pain traveling to the left calf");
    const left = toggleSymptom(added, "c1", 2, "pain");
    expect(text(left)).toContain("numbness involving the left side of the low back, traveling to the left calf (which symptom travels was not recorded)");
    expect(text(left)).not.toContain("numbness traveling");
  });
  it("is not repeated as radiating pain on the same side", () => {
    expect(text(press(back("pain"), "c1", "travels", "left-leg"))).not.toContain("radiates");
    expect(text(press(back("pain"), "c1", "travels", "both-legs"))).toContain("The pain radiates down both legs.");
    expect(text(press(back("pain", "numbness"), "c1", "travels", "left-leg"))).toContain("The pain radiates down the left leg.");
  });
  it("is checked before it is taken from storage", () => {
    const v = toggleMove(back("pain", "numbness"), "c1", 2, "pain");
    expect(isVisit(v)).toBe(true);
    const bad = structuredClone(v);
    bad.concerns[0].markers![0].moves = ["bruising"];
    expect(isVisit(bad)).toBe(false);
  });
});

describe("one leg, asked about for two concerns", () => {
  it("is denied once, in the same words or in wider ones", () => {
    const { v, back } = both();
    const same = press(press(v, "c1", "sensation", "none-either-leg"), back, "sensation", "none-either-leg");
    expect(count(text(same), "numbness or tingling")).toBe(1);
    const wider = press(press(v, "c1", "sensation", "none-left-leg"), back, "sensation", "none-either-leg");
    expect(count(text(wider), "numbness or tingling")).toBe(1);
    expect(text(wider)).toContain("Denies numbness or tingling in either leg.");
    // Both answers stand behind the one sentence.
    const from = writeHpi(wider).flat().find((s) => s.text.includes("numbness"))!.from;
    expect(from).toEqual(expect.arrayContaining(["c1:sensation", `${back}:sensation`]));
  });
  it("is denied for two sides if they were said one by one", () => {
    let v = addConcern(start("knee", "left"), { region: "hip", side: "right" }).visit;
    v = press(press(v, "c1", "sensation", "none-left-leg"), v.concerns[1].id, "sensation", "none-right-leg");
    expect(text(v)).toContain("in the left leg.");
    expect(text(v)).toContain("in the right leg.");
  });
  it("keeps other limbs apart", () => {
    let v = addConcern(start("knee", "left"), { region: "shoulder", side: "left" }).visit;
    v = press(press(v, "c1", "sensation", "none-either-leg"), v.concerns[1].id, "sensation", "none-either-arm");
    expect(text(v)).toContain("either leg");
    expect(text(v)).toContain("either arm");
  });
  it("keeps the denial when one of the two answers is taken back", () => {
    const { v, back } = both();
    const two = press(press(v, "c1", "sensation", "none-either-leg"), back, "sensation", "none-either-leg");
    expect(text(press(two, "c1", "sensation", "none-either-leg"))).toContain("Denies numbness or tingling in either leg.");
    expect(text(press(two, back, "sensation", "none-either-leg"))).toContain("Denies numbness or tingling in either leg.");
  });
  it("leaves a question open for the concern where it was not asked", () => {
    const { v, back } = both();
    const one = press(v, back, "sensation", "none-either-leg");
    expect(gapsIn(one).find((g) => g.concern === "the left knee")!.topics).toContain("numbness or tingling in the legs");
  });
  it("is not settled where the two answers disagree", () => {
    const { v, back } = both();
    const clash = press(press(v, "c1", "sensation", "left-leg"), back, "sensation", "none-either-leg");
    expect(text(clash)).toContain("Reports numbness or tingling in the left leg.");
    expect(text(clash)).toContain("Answers conflict and need to be clarified: denies numbness or tingling in either leg.");
    expect(conflictsIn(clash, concernOf(clash, back)!).map((x) => x.question)).toEqual(["sensation"]);
    expect(handoffText(clash, [])).toContain("no numbness or tingling in the left leg, but it is recorded for the left knee");
    const right = press(press(v, "c1", "sensation", "left-leg"), back, "sensation", "none-right-leg");
    expect(right.concerns.flatMap((c) => conflictsIn(right, c))).toEqual([]);
  });
});

describe("found by the second independent review", () => {
  it("numbness at one spot does not stand for the whole leg", () => {
    let v = press(point(start(), "c1", "knee-front", "kneecap", ["numbness"], "left"), "c1", "sensation", "left-leg");
    expect(text(v)).toContain("Reports numbness or tingling in the left leg.");
    v = addConcern(v, { region: "lumbar" }).visit;
    const back = v.concerns[1].id;
    v = press(share(v, back, "c1", ["event"]), back, "sensation", "left-leg");
    expect(count(text(v), "Reports numbness or tingling in the left leg.")).toBe(1);
  });
  it("numbness that stays on the left is not on the side that the pain travels to", () => {
    const calf = travelTo(point(start("lumbar"), "c1", "lumbar-legs-back", "left-calf", ["pain", "numbness"]), "c1", "right-calf");
    const v = toggleMove(calf, "c1", 2, "pain");
    const after = (option: string) => press(v, "c1", "sensation", option);
    const clashes = (x: Visit) => conflictsIn(x, concernOf(x, "c1")!).length;
    expect(["right-leg", "left-leg", "none-left-leg", "none-right-leg", "none-either-leg"].map((o) => clashes(after(o)))).toEqual([1, 0, 1, 0, 1]);
    expect(text(after("right-leg"))).toContain("Reports numbness or tingling in the right leg.");
  });
  it("a conflict names only the side that was denied", () => {
    const { v, back } = both();
    const clash = press(press(v, "c1", "sensation", "none-left-leg"), back, "sensation", "both-legs");
    expect(conflictsIn(clash, concernOf(clash, "c1")!)[0].text).toBe("The answers here say no numbness or tingling in the left leg, but it is recorded for the low back.");
  });
  it("separates symptoms at several places with more than an and", () => {
    let v = start("hand");
    for (const [zone, s] of [["index", "numbness"], ["ring", "numbness"], ["thumb", "pain"]] as const) v = point(v, "c1", "hand-palm", drawingOf("hand-palm").zones.find((z) => z.id.includes(zone))!.id, [s], "left");
    expect(text(v)).toContain("numbness involving the left index finger and ring finger, and pain involving the base of the left thumb.");
  });
});

describe("states that are not the same", () => {
  it("not asked, denied, unsure, declined and reported read differently", () => {
    const say = (change: (v: Visit) => Visit) => text(change(start()));
    const state = (s: "unsure" | "declined") => (v: Visit) => {
      const q = questionsIn(v, concernOf(v, "c1")!).find((x) => x.id === "sensation")!;
      return setAnswer(v, "c1", q, setState(undefined, s));
    };
    const texts = [say((v) => v), say((v) => press(v, "c1", "sensation", "none-left-leg")), say(state("unsure")), say(state("declined")), say((v) => press(v, "c1", "sensation", "left-leg"))];
    expect(new Set(texts).size).toBe(5);
    expect(texts[0]).not.toContain("numbness");
    expect(texts.filter((t) => /denies/i.test(t))).toEqual([texts[1]]);
  });
  it("denies one symptom plainly and the contradicted one as open", () => {
    let v = point(start(), "c1", "knee-front", "inner", ["swelling"], "left");
    v = press(press(v, "c1", "symptoms", "swelling", true), "c1", "symptoms", "bruising", true);
    expect(text(v)).toContain("Denies bruising. Answers conflict and need to be clarified: denies swelling.");
  });
});

describe("edits", () => {
  it("list only what changed after the wording was edited", () => {
    const v = editHpi(point(start(), "c1", "knee-front", "outer", ["pain"], "left"), "My words.");
    const after = hpiOf(point(v, "c1", "knee-front", "kneecap", ["pain"], "left"));
    expect(after.text).toBe("My words.");
    expect(after.added).toEqual(["The patient reports pain involving the lateral and anterior aspects of the left knee."]);
    expect(after.dropped).toEqual(["The patient reports pain involving the lateral aspect of the left knee."]);
  });
  it("follow a place that is given another name", () => {
    const v = point(start(), "c1", "knee-front", "outer", ["pain"], "left");
    expect(text(nameMarker(v, "c1", 2, "at", null))).toContain("an unconfirmed location");
    expect(text(nameMarker(v, "c1", 2, "at", "kneecap"))).toContain("the anterior aspect");
  });
});

it("never writes a sentence twice, or a symptom nobody reported", () => {
  const options = { sensation: ["none-left-leg", "none-either-leg", "left-leg", "both-legs"], travels: ["none-either-leg", "left-leg"] } as const;
  for (const a of options.sensation)
    for (const b of options.sensation)
      for (const t of options.travels)
        for (const mark of [[], ["pain"], ["pain", "numbness"]] as Symptom[][]) {
          const two = both();
          let v = press(press(press(two.v, "c1", "sensation", a), two.back, "sensation", b), two.back, "travels", t);
          if (mark.length) v = travelTo(point(v, two.back, "lumbar-back", "left", mark), two.back, "left-calf");
          const sentences = writeHpi(v).flat().map((s) => s.text);
          expect(new Set(sentences).size, sentences.join(" ")).toBe(sentences.length);
          const denied = sentences.flatMap((s) => s.match(/denies [^;.]+/gi) ?? []).map((s) => s.toLowerCase());
          expect(new Set(denied).size, sentences.join(" ")).toBe(denied.length);
          expect(sentences.join(" ")).not.toMatch(/swelling|bruising/);
          if (!mark.includes("numbness") && a.startsWith("none") && b.startsWith("none")) expect(sentences.join(" ")).not.toMatch(/reports numbness/i);
        }
});
