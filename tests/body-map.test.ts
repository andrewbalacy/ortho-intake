import { describe, expect, it } from "vitest";
import { DRAWINGS, drawingOf, drawingsFor, type Point } from "@/lib/intake/body/drawings";
import { fromBox, isMirrored, isOnBody, mirrorX, nearBody, nearestZones, offerZones, toBox } from "@/lib/intake/body/geometry";
import {
  addMarker, clearMarkers, marksFor, markersAside, markersIn, moveMarker, nameMarker, offersFor, removeMarker, setTravel, toggleSymptom, toggleWide,
} from "@/lib/intake/body/markers";
import { editHpi, gapsIn, handoffText, hpiOf, hpiText, writeHpi } from "@/lib/intake/hpi";
import { buildPreview } from "@/lib/intake/preview";
import { REGIONS } from "@/lib/intake/regions";
import { changeVisit, isVisit, readVisit, undo } from "@/lib/intake/store";
import type { Side, Symptom, Visit } from "@/lib/intake/types";
import { addConcern, choose, concernOf, conflictsIn, countOf, emptyVisit, openQuestions, questionsIn, removeConcern, resetConcern, answerIn, setAnswer, setPlace, share } from "@/lib/intake/visit";

const start = (region = "knee", side: Side | undefined = region === "lumbar" ? undefined : "left") => addConcern(emptyVisit("sim-k4"), { region, ...(side ? { side } : {}) }).visit;
const text = (v: Visit) => hpiText(writeHpi(v));
const at = (view: string, zone: string) => fromBox(drawingOf(view).zones.find((z) => z.id === zone)!.at);
// Points at a place and says what is felt there, as on the screen.
const point = (v: Visit, view: string, where: string | Point, symptoms: Symptom[], side: "left" | "right" | undefined = "left", c = "c1") => {
  const placed = addMarker(v, c, { view, at: typeof where === "string" ? at(view, where) : fromBox(where), ...(drawingOf(view).mirror ? { side } : {}) })!;
  const offers = offersFor(concernOf(placed.visit, c)!.markers!.at(-1)!);
  return symptoms.reduce((next, s) => toggleSymptom(next, c, placed.id, s, offers.length === 1 ? offers[0].id : undefined), placed.visit);
};
const travel = (v: Visit, view: string, zone: string, named = true) => {
  const m = concernOf(v, "c1")!.markers!.at(-1)!;
  const next = setTravel(v, "c1", m.id, { view, at: at(view, zone) });
  return named ? nameMarker(next, "c1", m.id, "to", zone) : next;
};
const press = (v: Visit, question: string, option: string, deny = false, c = "c1") => {
  const concern = concernOf(v, c)!;
  const q = questionsIn(v, concern).find((x) => x.id === question)!;
  return setAnswer(v, c, q, choose(q, answerIn(v, concern, q), option, { deny }));
};
const clashOf = (v: Visit) => conflictsIn(v, concernOf(v, "c1")!);
const marks = (v: Visit, c = "c1") => markersIn(concernOf(v, c)!);

describe("the drawings", () => {
  for (const d of DRAWINGS)
    it(`${d.id}: documented, and every place is on the body and has its own name`, () => {
      expect(d.source.author).toBeTruthy();
      expect(d.source.made).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(d.source.licence).toBeTruthy();
      expect(typeof d.source.clinicianReviewed).toBe("boolean");
      expect(new Set(d.zones.map((z) => z.id)).size).toBe(d.zones.length);
      for (const z of d.zones)
        for (const p of [z.at, z.to ?? z.at]) {
          expect(isOnBody(d, toBox(fromBox(p))), z.id).toBe(true);
          expect(offerZones(d, p).map((x) => x.id), z.id).toEqual([z.id]);
        }
    });

  it("has the same choices as the buttons, in the same terms", () => {
    for (const region of ["knee", "shoulder", "lumbar", "wrist", "hand"]) {
      const spots = REGIONS.find((r) => r.id === region)!.spots;
      const zones = drawingsFor(region).flatMap((d) => d.zones).filter((z) => z.option && (!z.only || z.only.includes(region)));
      expect(new Set(zones.map((z) => z.option))).toEqual(new Set(spots.map((s) => s.id)));
      for (const z of zones) {
        const term = spots.find((s) => s.id === z.option)!.hpi;
        if (term) expect(z.hpi, z.id).toContain(term);
      }
    }
  });

  it("names no structure, finding or diagnosis", () => {
    const words = DRAWINGS.flatMap((d) => d.zones.flatMap((z) => [z.label, z.hpi])).join(" ").toLowerCase();
    expect(words).not.toMatch(/menisc|ligament|tendon|cuff|joint line|effusion|sprain|tear|fracture|arthritis|radicul|sciatic|dermatom|l[45]|s1|nerve|bursa|snuffbox|tender/);
  });
});

// Where each edge is on the screen, for each side of the body.
describe("laterality", () => {
  const SCREEN: Array<[view: string, zone: string, side: "left" | "right", half: "left" | "right"]> = [
    // From the front, the inner side of the patient's left knee is on the viewer's left.
    ["knee-front", "inner", "left", "left"], ["knee-front", "outer", "left", "right"],
    ["knee-front", "inner", "right", "right"], ["knee-front", "outer", "right", "left"],
    ["knee-back", "back-inner", "left", "right"], ["knee-back", "back-outer", "left", "left"],
    ["knee-back", "back-inner", "right", "left"], ["knee-back", "back-outer", "right", "right"],
    // The inner side of a left knee is seen from the patient's right, so its front points right.
    ["knee-inner", "kneecap", "left", "right"], ["knee-inner", "kneecap", "right", "left"],
    ["knee-outer", "kneecap", "left", "left"], ["knee-outer", "kneecap", "right", "right"],
    ["shoulder-front", "outer", "left", "right"], ["shoulder-front", "outer", "right", "left"],
    ["shoulder-back", "outer", "left", "left"], ["shoulder-back", "outer", "right", "right"],
    ["shoulder-arm", "arm-thumb", "left", "right"], ["shoulder-arm", "arm-thumb", "right", "left"],
    // The back of a left hand with the fingers up has its thumb on the right.
    ["hand-back", "thumb", "left", "right"], ["hand-back", "thumb", "right", "left"],
    ["hand-palm", "thumb", "left", "left"], ["hand-palm", "thumb", "right", "right"],
  ];
  for (const [view, zone, side, half] of SCREEN)
    it(`${view}, ${side}: "${zone}" is on the ${half} of the screen`, () => {
      const d = drawingOf(view);
      const x = mirrorX(d.zones.find((z) => z.id === zone)!.at[0], isMirrored(d, side));
      expect(x < 150 ? "left" : "right").toBe(half);
    });

  it("puts the edge names where the places are", () => {
    for (const d of DRAWINGS.filter((d) => d.mirror)) {
      const first = d.edges[0].toLowerCase();
      const near = nearestZones(d, [0, 200])[0];
      const words: Record<string, RegExp> = { "inner side": /inner|arm/, "thumb side": /thumb/, front: /kneecap/, "toward the neck": /chest|neck/, "toward the spine": /between|blade/ };
      expect(near.id, d.id).toMatch(words[first]);
    }
  });

  it("keeps left and right apart on drawings that show both", () => {
    for (const d of DRAWINGS.filter((d) => !d.mirror))
      for (const z of d.zones.filter((z) => z.side)) {
        const fromBehind = d.id !== "lumbar-legs-front";
        expect(z.at[0] < 150, `${d.id} ${z.id}`).toBe((z.side === "left") === fromBehind);
        expect(z.label.toLowerCase()).toContain(z.side);
        expect(z.hpi).toContain(z.side);
      }
  });

  it("writes the side of each marker, also when both knees hurt", () => {
    let v = point(start("knee", "both"), "knee-front", "inner", ["pain"], "right");
    v = point(v, "knee-front", "outer", ["pain"], "left");
    expect(text(v)).toContain("The patient reports pain involving the medial aspect of the right knee and the lateral aspect of the left knee.");
  });

  it("follows a corrected side, and sets aside what is about the other side only", () => {
    const v = point(start(), "knee-front", "inner", ["pain"]);
    const right = setPlace(v, "c1", { side: "right" });
    expect(marks(right)[0]).toMatchObject({ side: "right", at: marks(v)[0].at });
    expect(text(right)).toContain("the medial aspect of the right knee");
    expect(text(right)).not.toContain("left");
    const both = point(setPlace(v, "c1", { side: "both" }), "knee-front", "inner", ["swelling"], "right");
    expect(marks(both).map((m) => m.side)).toEqual(["left", "right"]);
    const one = setPlace(both, "c1", { side: "right" });
    expect(marks(one).map((m) => m.side)).toEqual(["right"]);
    expect(buildPreview(one).concerns[0].aside.map((a) => a.text)).toEqual(["on the body map, pain, inner side (left)"]);
    expect(text(one)).not.toMatch(/pain|left/);
  });

  it("needs a side before anything can be placed on a mirrored drawing", () => {
    expect(addMarker(setPlace(start(), "c1", { side: undefined }), "c1", { view: "knee-front", at: [0.5, 0.5] })).toBeUndefined();
    expect(addMarker(start("lumbar"), "c1", { view: "lumbar-back", at: [0.5, 0.5], side: "left" })).toBeUndefined();
  });
});

describe("a marker", () => {
  it("records what is said there, and accepts the one name on offer with the first symptom", () => {
    const v = point(start(), "knee-front", "inner", ["pain", "swelling"]);
    expect(marks(v)).toEqual([{ id: 2, view: "knee-front", at: at("knee-front", "inner"), side: "left", name: "inner", symptoms: ["pain", "swelling"], drawing: 1 }]);
    expect(text(v)).toBe("The patient presents with left knee pain. The patient reports pain and swelling involving the medial aspect of the left knee.");
  });

  it("names nothing near a border until someone chooses", () => {
    const d = drawingOf("knee-front");
    const [a, b] = [d.zones.find((z) => z.id === "inner")!.at, d.zones.find((z) => z.id === "kneecap")!.at];
    const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    expect(offerZones(d, middle).map((z) => z.id).sort()).toEqual(["inner", "kneecap"]);
    const v = point(start(), "knee-front", middle, ["pain"]);
    expect(marks(v)[0].name).toBeUndefined();
    expect(text(v)).toContain("The patient reports pain at an unconfirmed location on the front of the left knee (marked on the body map).");
    expect(text(v)).not.toMatch(/medial|anterior/);
    expect(text(nameMarker(v, "c1", 2, "at", "inner"))).toContain("pain involving the medial aspect of the left knee.");
  });

  it("stays without a name if someone says so", () => {
    let v = point(start(), "knee-front", "inner", []);
    v = toggleSymptom(nameMarker(v, "c1", 2, "at", null), "c1", 2, "pain");
    expect(marks(v)[0]).toMatchObject({ unnamed: true });
    expect(text(v)).toContain("pain at an unconfirmed location on the front of the left knee (marked on the body map)");
  });

  it("says nothing until something is felt there, and is listed as a gap", () => {
    const v = point(start(), "knee-front", "inner", []);
    expect(text(v)).toBe("The patient presents with a left knee concern.");
    expect(gapsIn(v)[0].topics).toContain("what is felt at a place marked on the body map");
    expect(openQuestions(v, concernOf(v, "c1")!).map((q) => q.id)).toContain("spots");
  });

  it("never says pain unless pain was chosen for that place", () => {
    const v = point(start(), "knee-front", "inner", ["swelling", "bruising"]);
    expect(text(v)).toBe("The patient presents with a left knee concern. The patient reports swelling and bruising involving the medial aspect of the left knee.");
    const calf = point(start(), "knee-back", "calf", ["pain"]);
    expect(text(calf)).toBe("The patient presents with a left knee concern. The patient reports pain involving the upper left calf.");
    expect(marksFor(concernOf(calf, "c1")!, "spots")).toEqual([]);
  });

  it("loses its name when it is moved out of the place, and keeps it within", () => {
    const v = point(start(), "knee-front", "inner", ["pain"]);
    const [x, y] = marks(v)[0].at;
    expect(marks(moveMarker(v, "c1", 2, "at", [x, y + 0.01]))[0]).toMatchObject({ name: "inner", at: [x, y + 0.01] });
    const moved = moveMarker(v, "c1", 2, "at", at("knee-front", "outer"));
    expect(marks(moved)[0].name).toBeUndefined();
    expect(text(moved)).not.toMatch(/medial|lateral/);
  });

  it("cannot leave the body or be placed beside it", () => {
    expect(addMarker(start(), "c1", { view: "knee-front", at: [0.02, 0.5], side: "left" })).toBeUndefined();
    const v = point(start(), "knee-front", "inner", ["pain"]);
    expect(moveMarker(v, "c1", 2, "at", [0.02, 0.5])).toEqual(v);
  });

  it("stays in the box where the body goes on beside it", () => {
    const d = drawingOf("shoulder-front");
    const at = fromBox(nearBody(d, [-6, 250])!);
    expect(at[0]).toBeGreaterThanOrEqual(0);
    expect(isVisit(point(start("shoulder"), "shoulder-front", toBox(at), ["pain"]))).toBe(true);
    expect(nearBody(d, [-40, 250])).toBeUndefined();
  });

  it("can be a wider area, and can travel to another drawing", () => {
    const wide = toggleWide(point(start("shoulder", "right"), "shoulder-front", "upper-arm", ["bruising"], "right"), "c1", 2);
    expect(text(wide)).toContain("reports bruising involving a wider area around the right upper arm.");
    expect(marks(toggleWide(wide, "c1", 2))[0]).not.toHaveProperty("wide");

    const from = point(start("lumbar"), "lumbar-back", "left-buttock", ["pain"]);
    const v = travel(from, "lumbar-legs-back", "left-calf");
    expect(text(v)).toBe("The patient presents with low back pain. The patient reports pain traveling from the left buttock to the left calf.");
    const open = travel(from, "lumbar-legs-back", "left-calf", false);
    expect(text(open)).toContain("reports pain traveling from the left buttock to an unconfirmed location on the back of the left leg (marked on the body map).");
    expect(marks(setTravel(v, "c1", 2, undefined))[0]).not.toHaveProperty("to");
  });

  it("counts places without a name one by one", () => {
    const d = drawingOf("knee-front");
    const border: Point = [128, 200];
    expect(offerZones(d, border)).toHaveLength(2);
    const v = point(point(start(), "knee-front", border, ["pain"]), "knee-front", [172, 200], ["pain"]);
    expect(text(v)).toContain("The patient reports pain at 2 unconfirmed locations on the front of the left knee (marked on the body map).");
  });
});

describe("markers and the buttons", () => {
  it("answer the same question once", () => {
    const open = (v: Visit) => openQuestions(v, concernOf(v, "c1")!).map((q) => q.id);
    const v = point(start(), "knee-front", "inner", ["pain", "swelling"]);
    expect(open(start())).toEqual(expect.arrayContaining(["spots", "symptoms", "sensation"]));
    expect(open(v)).not.toContain("spots");
    expect(open(v)).not.toContain("symptoms");
    expect(open(v)).toContain("sensation");
    // The same said with buttons as well is not written twice.
    const twice = press(press(press(v, "spots", "knee-inner"), "symptoms", "swelling"), "symptoms", "stiffness");
    expect(text(twice)).toBe("The patient presents with left knee pain. The patient reports pain and swelling involving the medial aspect of the left knee. Reports stiffness.");
    expect(text(press(v, "spots", "knee-outer"))).toContain("Pain is also reported at the lateral aspect.");
  });

  it("numbness on the back says nothing about the legs", () => {
    const open = (v: Visit) => openQuestions(v, concernOf(v, "c1")!).map((q) => q.id);
    expect(open(point(start("lumbar"), "lumbar-back", "left", ["numbness"]))).toContain("sensation");
    expect(open(point(start("lumbar"), "lumbar-legs-back", "left-calf", ["numbness"]))).not.toContain("sensation");
    expect(open(travel(point(start("lumbar"), "lumbar-back", "middle", ["pain"]), "lumbar-legs-back", "right-calf"))).not.toContain("travels");
  });

  it("that contradict each other are shown, and neither is changed", () => {
    const clash = (v: Visit) => clashOf(v).map((x) => x.question);
    const knee = point(start(), "knee-front", "inner", ["pain", "swelling", "numbness"]);
    const all = press(press(press(knee, "spots", "no-pain"), "symptoms", "swelling", true), "sensation", "none-left-leg");
    expect(clash(all)).toEqual(["spots", "symptoms", "sensation"]);
    expect(handoffText(all, [])).toContain("To clarify with the patient. The left knee: the answers say no pain, but the body map shows pain, swelling and numbness, inner side (left).");
    expect(marks(all)).toHaveLength(1);

    const back = point(start("lumbar"), "lumbar-legs-back", "left-calf", ["tingling"]);
    expect(clash(press(back, "sensation", "none-right-leg"))).toEqual([]);
    expect(clash(press(back, "sensation", "none-left-leg"))).toEqual(["sensation"]);
    expect(clash(press(back, "sensation", "none-either-leg"))).toEqual(["sensation"]);
    expect(clash(press(point(start("lumbar"), "lumbar-back", "middle", ["numbness"]), "sensation", "none-either-leg"))).toEqual([]);
  });

  it("never add a denial", () => {
    let v = start("lumbar");
    for (const d of drawingsFor("lumbar")) for (const z of d.zones) v = point(v, d.id, z.id, ["pain"]);
    expect(text(v)).not.toMatch(/den(y|ies)|without|not /i);
  });
});

describe("several concerns, corrections and resets", () => {
  const two = () => point(addConcern(point(start(), "knee-front", "inner", ["pain"]), { region: "wrist", side: "right" }).visit, "hand-back", "wrist-thumb", ["swelling"], "right", "c3");

  it("keeps each marker with its own concern", () => {
    const v = share(two(), "c3", "c1", ["event", "care"]);
    expect(text(v)).toContain("The patient presents with left knee pain (primary) and a right wrist concern (secondary).");
    expect(text(v)).toContain("The patient reports pain involving the medial aspect of the left knee.");
    expect(text(v)).toContain("The patient reports swelling involving the radial aspect of the right wrist.");
    expect(new Set(v.concerns.flatMap((c) => c.markers!.map((m) => m.id))).size).toBe(2);
  });

  it("resets or removes only the concern that was chosen", () => {
    const v = two();
    expect(countOf(v)).toMatchObject({ markers: 2 });
    const reset = resetConcern(v, "c1");
    expect(concernOf(reset, "c1")!.markers).toBeUndefined();
    expect(marks(reset, "c3")).toEqual(marks(v, "c3"));
    expect(text(removeConcern(v, "c3"))).not.toContain("wrist");
  });

  it("clears and removes markers one concern at a time", () => {
    const v = two();
    expect(removeMarker(v, "c1", 2).concerns[0]).not.toHaveProperty("markers");
    const cleared = clearMarkers(v, concernOf(v, "c1")!);
    expect(marks(cleared)).toEqual([]);
    expect(marks(cleared, "c3")).toHaveLength(1);
  });

  it("sets markers aside when the body part is corrected, and shares the hand and wrist drawings", () => {
    const v = setPlace(two(), "c1", { region: "shoulder" });
    expect(markersAside(concernOf(v, "c1")!)).toHaveLength(1);
    expect(text(v)).not.toContain("medial");
    expect(marks(setPlace(v, "c1", { region: "knee" }))).toHaveLength(1);
    const hand = setPlace(v, "c3", { region: "hand" });
    expect(text(hand)).toContain("The patient reports swelling involving the radial aspect of the right wrist.");
  });

  it("lists a change after the HPI was edited", () => {
    const v = editHpi(two(), "My own words.");
    const after = hpiOf(toggleSymptom(v, "c1", 2, "bruising"));
    expect(after.text).toBe("My own words.");
    expect(after.added).toEqual(["The patient reports pain and bruising involving the medial aspect of the left knee."]);
    expect(after.dropped).toEqual(["The patient reports pain involving the medial aspect of the left knee."]);
  });

  it("is undone press by press, and one drag at once", () => {
    const id = "sim-undo";
    changeVisit(id, () => ({ ...point(start(), "knee-front", "inner", ["pain"]), patientId: id }));
    const before = readVisit(id);
    for (const y of [0.52, 0.53, 0.54]) changeVisit(id, (v) => moveMarker(v, "c1", 2, "at", [0.35, y]), "move:2");
    expect(marks(readVisit(id))[0].at).toEqual([0.35, 0.54]);
    undo(id);
    expect(readVisit(id)).toEqual(before);
  });
});

describe("found by the independent review", () => {
  const both = () => start("knee", "both");
  it("no pain and a pain marker are both stated, and flagged", () => {
    const t = text(press(point(start(), "knee-front", "inner", ["pain"]), "spots", "no-pain"));
    expect(t).toContain("reports pain involving the medial aspect of the left knee. Answers conflict and need to be clarified: denies pain.");
    expect(t).not.toContain("located at");
  });
  it("the first symptom accepts only the name that was on the screen", () => {
    const v = toggleSymptom(point(start(), "knee-front", "kneecap", []), "c1", 2, "pain");
    expect(marks(v)[0].name).toBeUndefined();
  });
  it("a marker for one of two knees never moves to the other", () => {
    const side = (v: Visit, ...sides: Side[]) => sides.reduce((next, s) => setPlace(next, "c1", { side: s }), v);
    let v = point(both(), "knee-front", "inner", ["pain"], "left");
    v = point(v, "knee-front", "outer", ["swelling"], "right");
    expect(text(side(v, "left", "right"))).toBe(text(side(v, "right")));
    expect(text(side(v, "left", "right", "both"))).toBe(text(v));
    const one = side(point(start(), "knee-front", "inner", ["pain"]), "both", "right");
    expect(marks(one)).toEqual([]);
    expect(markersAside(concernOf(one, "c1")!)).toHaveLength(1);
  });
  it("a button that says more than a marker stays in the HPI", () => {
    const pressed = press(press(both(), "spots", "knee-inner"), "symptoms", "swelling");
    const one = point(pressed, "knee-front", "inner", ["pain", "swelling"], "left");
    expect(text(one)).toContain("The pain in both knees is located at the medial aspect, with swelling.");
    expect(text(point(one, "knee-front", "inner", ["pain", "swelling"], "right"))).not.toContain("located at");
    expect(text(point(press(start(), "symptoms", "swelling"), "knee-front", "shin", ["swelling"]))).toContain("Reports swelling.");
  });
  it("the palm above the creases is not the wrist", () => {
    for (const view of ["hand-palm", "hand-back"])
      for (const p of [[105, 280], [200, 280], [150, 285], [110, 260]] as Point[])
        expect(offerZones(drawingOf(view), p).map((z) => z.id).join(), `${view} ${p}`).not.toMatch(/wrist/);
  });
  it("a wider area is only what it was said of", () => {
    const v = point(toggleWide(point(start(), "knee-front", "inner", ["pain"]), "c1", 2), "knee-front", "outer", ["pain"]);
    expect(text(v)).toContain("reports pain involving the lateral aspect of the left knee and a wider area around the medial aspect of the left knee.");
  });
  it("an answer that was set aside contradicts nothing", () => {
    const v = point(setPlace(press(start("shoulder"), "spots", "no-pain"), "c1", { region: "knee" }), "knee-front", "inner", ["pain"]);
    expect(clashOf(v)).toEqual([]);
    const back = setPlace(press(start("lumbar"), "travels", "right-leg"), "c1", { region: "knee", side: "left" });
    expect(clashOf(travel(point(back, "knee-front", "kneecap", ["pain"]), "knee-front", "shin"))).toEqual([]);
  });
  it("no exact spot holds only for the knee that was not shown", () => {
    const vague = press(both(), "spots", "one-spot");
    const one = point(vague, "knee-front", "inner", ["pain"], "left");
    expect(text(one)).toContain("The exact location of the pain on the right side was not recorded.");
    expect(text(press(press(one, "symptoms", "swelling"), "limits", "walking"))).toContain(
      "involving the medial aspect of the left knee. Reports swelling and difficulty walking. The exact location of the pain on the right side was not recorded.",
    );
    expect(text(point(one, "knee-front", "outer", ["pain"], "right"))).not.toContain("not recorded");
  });
  it("asks again if the buttons name one leg and the map only the other", () => {
    const v = travel(point(start("lumbar"), "lumbar-back", "left", ["pain"]), "lumbar-legs-back", "left-calf");
    expect(clashOf(press(v, "travels", "right-leg")).map((x) => x.question)).toEqual(["travels"]);
    expect(clashOf(press(v, "travels", "left-leg"))).toEqual([]);
    expect(clashOf(press(v, "travels", "both-legs"))).toEqual([]);
  });
});

it("storage takes a whole marker and refuses a damaged one", () => {
  const v = travel(point(start("lumbar"), "lumbar-back", "middle", ["pain"]), "lumbar-legs-front", "right-shin");
  expect(isVisit(JSON.parse(JSON.stringify(v)))).toBe(true);
  const knee = point(start(), "knee-front", "inner", ["pain"]);
  const damaged = (change: object, from = knee) => isVisit({ ...from, concerns: from.concerns.map((c) => ({ ...c, markers: c.markers!.map((m) => ({ ...m, ...change })) })) });
  expect(damaged({})).toBe(true);
  for (const change of [
    { view: "elbow" }, { at: [2, 0.5] }, { at: [0.01, 0.01] }, { at: [0.5] }, { name: "acl" }, { side: undefined }, { side: "both" }, { symptoms: ["fracture"] },
    { symptoms: ["pain", "pain"] }, { id: 99 }, { drawing: 2 }, { wide: "yes" }, { to: { view: "knee-front", at: [0, 0] } }, { unnamed: true },
  ])
    expect(damaged(change), JSON.stringify(change)).toBe(false);
  expect(damaged({ side: "left" }, v)).toBe(false);
});
