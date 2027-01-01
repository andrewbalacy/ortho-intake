import type { Answer, Concern, Marker, Spot, Symptom, Visit } from "../types";
import { drawingOf, drawingsFor, SYMPTOMS, type Point, type Zone } from "./drawings";
import { isOnBody, nearestZones, offerZones, toBox } from "./geometry";

// Markers on the body map. Like every change to a visit, each one returns a new visit.
// A marker says where the patient points and what they say they feel. A place gets a name only
// from a press made while that name was on the screen.

export const SYMPTOM_IDS = Object.keys(SYMPTOMS) as Symptom[];

const edit = (visit: Visit, concernId: string, change: (markers: Marker[]) => Marker[]): Visit => ({
  ...visit,
  concerns: visit.concerns.map((c) => {
    if (c.id !== concernId) return c;
    const next = { ...c, markers: change(c.markers ?? []) };
    if (!next.markers.length) delete (next as Partial<Concern>).markers;
    return next;
  }),
});
const editOne = (visit: Visit, concernId: string, id: number, change: (m: Marker) => Marker): Visit =>
  edit(visit, concernId, (all) => all.map((m) => (m.id === id ? change(m) : m)));

// ---- Reading

// Markers in effect: on a drawing of this body part, and on a side that it is about.
export const fits = (c: Pick<Concern, "region" | "side">, m: Marker): boolean =>
  drawingsFor(c.region).some((d) => d.id === m.view) && (!m.side || c.side === "both" || m.side === c.side);
export const markersIn = (c: Concern): Marker[] => (c.markers ?? []).filter((m) => fits(c, m));
export const markersAside = (c: Concern): Marker[] => (c.markers ?? []).filter((m) => !fits(c, m));

export const zoneOf = (spot: Spot): Zone | undefined => drawingOf(spot.view).zones.find((z) => z.id === spot.name);
export const offersFor = (spot: Spot): Zone[] => offerZones(drawingOf(spot.view), toBox(spot.at));

// Whether a place is part of the body part of the concern. A mark on the calf is no knee pain.
// Without a name the nearest place decides, because then nothing more may be claimed.
const belongs = (region: string, spot: Spot): boolean => {
  const zone = zoneOf(spot) ?? nearestZones(drawingOf(spot.view), toBox(spot.at))[0];
  return !zone.only || zone.only.includes(region);
};
const feels = (m: Marker, ...symptoms: Symptom[]) => symptoms.some((s) => m.symptoms.includes(s));
const isPainHere = (c: Concern, m: Marker): boolean => feels(m, "pain") && belongs(c.region, m);
// What travels. Only one symptom can be meant without asking. Undefined if nobody has said which.
export const movesOf = (m: Marker): Symptom[] | undefined => {
  if (!m.to) return undefined;
  const moves = m.moves ?? (m.symptoms.length === 1 ? m.symptoms : []);
  return moves.length ? moves : undefined;
};
const moves = (m: Marker, ...symptoms: Symptom[]) => symptoms.some((s) => movesOf(m)?.includes(s));
const onLimb = (m: Marker): boolean => Boolean(zoneOf(m)?.limb || (m.to && moves(m, "numbness", "tingling") && zoneOf(m.to)?.limb));
const sideAt = (m: Marker, spot: Spot) => m.side ?? zoneOf(spot)?.side;
// The sides of the limb that a marker is about, for one question. Numbness is where it was marked,
// and where it travels to only if it is numbness that travels. Undefined is a side that is not known.
export function sidesOf(m: Marker, question: "travels" | "sensation"): Array<"left" | "right" | undefined> {
  const mayBe = (spot: Spot) => (spot.name ? Boolean(zoneOf(spot)?.limb) : !belongsOffLimb(spot));
  if (question === "travels") return m.to ? [sideAt(m, m.to)] : [];
  const spread = m.to && (!movesOf(m) || moves(m, "numbness", "tingling")) && mayBe(m.to);
  return [...(mayBe(m) ? [sideAt(m, m)] : []), ...(spread ? [sideAt(m, m.to!)] : [])];
}

// The markers that answer a question which is also asked with buttons, so that it is not asked
// twice. For numbness and radiating pain, only a named place on that limb counts.
export function marksFor(c: Concern, question: string): Marker[] {
  const all = markersIn(c);
  if (question === "spots") return all.filter((m) => isPainHere(c, m));
  if (question === "symptoms") return all.filter((m) => feels(m, "swelling", "bruising") && belongs(c.region, m));
  if (question === "sensation") return all.filter((m) => feels(m, "numbness", "tingling") && onLimb(m));
  if (question === "travels") return all.filter((m) => m.to && moves(m, "pain") && zoneOf(m.to)?.limb);
  return [];
}

// Beside the location stands every marker that no other question shows, so that none is out of sight.
export const markedBeside = (c: Concern, question: string): Marker[] => {
  if (question !== "spots") return marksFor(c, question);
  const elsewhere = ["symptoms", "sensation", "travels"].flatMap((q) => marksFor(c, q));
  const here = marksFor(c, "spots");
  return markersIn(c).filter((m) => here.includes(m) || !elsewhere.includes(m));
};

// The choices that a marker says as well, so that the HPI does not say them twice.
export function saidOnMap(c: Concern): Array<{ id: number; question: string; option: string }> {
  const all = markersIn(c).flatMap((m) => {
    const place = isPainHere(c, m) && !m.wide ? (zoneOf(m)?.option ?? "") : undefined;
    return [
      ...(place === undefined ? [] : [{ id: m.id, question: "spots", option: place }]),
      ...(["swelling", "bruising"] as const).filter((s) => feels(m, s) && belongs(c.region, m)).map((s) => ({ id: m.id, question: "symptoms", option: s })),
    ];
  });
  if (c.side !== "both") return all;
  // A button for both knees says more than a marker on one of them.
  const sides = (x: (typeof all)[number]) =>
    new Set(all.filter((y) => y.question === x.question && y.option === x.option).map((y) => c.markers!.find((m) => m.id === y.id)!.side));
  return all.filter((x) => sides(x).size === 2);
}

// Buttons and markers that cannot both be right. Neither is changed: someone asks again.
// "at" gives the answers in effect, because one that was set aside is about something else.
export interface Clash {
  question: string;
  text: string;
  denial?: string | true; // the recorded no that it is about: one option, or the whole answer
}
export function clashesIn(c: Concern, at: (question: string) => Answer | undefined): Clash[] {
  const all = markersIn(c);
  const found: Clash[] = [];
  const clash = (question: string, denied: string, marks: Marker[], option?: string) => {
    if (marks.length) found.push({ question, denial: option ?? true, text: `The answers say ${denied}, but the body map shows ${describeMarker(marks[0])}.` });
  };
  if (at("spots")?.picks.includes("no-pain")) clash("spots", "no pain", all.filter((m) => feels(m, "pain")));
  for (const s of ["swelling", "bruising"] as const)
    if (at("symptoms")?.denied?.includes(s)) clash("symptoms", `no ${s}`, all.filter((m) => feels(m, s)), s);
  // "None in the left leg" is only about the left leg. A place that may be on it counts as well.
  const about = (question: "travels" | "sensation", marks: Marker[]) => {
    const denial = at(question)?.picks[0];
    if (!denial?.startsWith("none-")) return [];
    return marks.filter((m) => /^none-(either|there|both)/.test(denial) || sidesOf(m, question).some((side) => !side || denial.includes(side)));
  };
  const limb = (m: Marker) => onLimb(m) || (!m.name && !belongsOffLimb(m)) || Boolean(m.to && !movesOf(m) && zoneOf(m.to)?.limb);
  const numb = about("sensation", all.filter((m) => feels(m, "numbness", "tingling") && limb(m)));
  clash("sensation", "no numbness or tingling there", numb);
  const down = about("travels", all.filter((m) => m.to && feels(m, "pain") && (!movesOf(m) || moves(m, "pain")) && (zoneOf(m.to)?.limb || !m.to.name)));
  clash("travels", "no pain going down that way", down);
  // One side with a button and only the other on the map may both be true, so it is asked as well.
  for (const [question, what] of [["sensation", "numbness or tingling"], ["travels", "radiating pain"]] as const) {
    const said = at(question)?.picks[0]?.match(/^(left|right)-/)?.[1];
    const marks = marksFor(c, question);
    if (said && marks.length && marks.every((m) => sidesOf(m, question).every((side) => side && side !== said)))
      found.push({ question, text: `The answers name the ${said} side for ${what}, but the body map shows ${describeMarker(marks[0])}.` });
  }
  return found;
}
const belongsOffLimb = (spot: Spot) => !nearestZones(drawingOf(spot.view), toBox(spot.at))[0].limb;

// ---- Words

const list = (items: string[]) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const fill = (text: string, side: string | undefined) => text.replace("{side} ", side ? `${side} ` : "");
const wordsOf = (symptoms: Symptom[]) => list(symptoms.map((s) => SYMPTOMS[s].toLowerCase()));
export const feltAt = (m: Marker) => wordsOf(m.symptoms);

// On the screen: "pain and swelling, inner side of the left knee".
const spotLabel = (spot: Spot, side: string | undefined): string => {
  const zone = zoneOf(spot);
  const label = zone && zone.label[0].toLowerCase() + zone.label.slice(1);
  return label ? (side && !zone.side ? `${label} (${side})` : label) : `a place without a name on ${surfaceOf(spot, side)}`;
};
export function describeMarker(m: Marker): string {
  const from = spotLabel(m, m.side);
  const going = movesOf(m);
  const where = !m.to
    ? from
    : !m.symptoms.length || going?.length === m.symptoms.length
      ? `${from}, traveling to ${spotLabel(m.to, m.side)}`
      : `${from}; ${going ? wordsOf(going) : "what"} travels to ${spotLabel(m.to, m.side)}${going ? "" : " is not recorded"}`;
  return `${feltAt(m) || "nothing chosen yet"}, ${m.wide ? "a wider area around " : ""}${where.replace(" travels ", going && going.length > 1 ? " travel " : " travels ")}`;
}

const surfaceOf = (spot: Spot, side: string | undefined) => {
  const { on, halves } = drawingOf(spot.view);
  return halves ? halves[spot.at[0] < 0.5 ? 0 : 1] : fill(on, side);
};
// "area" says that it is one, so that a wider area is never written as one spot.
const inHpi = (spot: Spot, side: string | undefined, wide = false): string => {
  const zone = zoneOf(spot);
  const around = wide ? "a wider area around " : "";
  return zone ? around + fill(zone.hpi, side) : `an unconfirmed ${wide ? "wider area" : "location"} on ${surfaceOf(spot, side)}`;
};
const DRAWN = " (marked on the body map)";
// In the HPI. Always what the patient says or shows, never what someone found. Location, spread
// and travel have words of their own: "involving", "a wider area around" and "traveling to".
export interface MarkerSentence {
  text: string;
  ids: number[];
}
export function writeMarkers(c: Concern): MarkerSentence[] {
  const marked = markersIn(c).filter((m) => m.symptoms.length);
  const out: MarkerSentence[] = [];
  for (const m of marked.filter((x) => x.to)) {
    const from = inHpi(m, m.side, m.wide);
    const to = inHpi(m.to!, m.side);
    const drawn = m.name && m.to!.name ? "" : DRAWN;
    const going = movesOf(m);
    // Several symptoms at one place do not share a path unless someone said so.
    const text =
      going?.length === m.symptoms.length
        ? `${feltAt(m)} traveling from ${from} to ${to}`
        : `${feltAt(m)} involving ${from}, ${going ? `with ${wordsOf(going)} traveling to ${to}` : `traveling to ${to} (which symptom travels was not recorded)`}`;
    out.push({ ids: [m.id], text: `the patient reports ${text}${drawn}` });
  }
  // Places with the same symptoms read as one phrase, and all phrases as one sentence.
  const spots = marked.filter((m) => !m.to);
  const named = spots.filter((m) => m.name);
  const phrases = [...new Set(named.map(feltAt))].map((felt) => {
    const same = named.filter((m) => feltAt(m) === felt);
    const places = (wide: boolean) => together([...new Set(same.filter((m) => Boolean(m.wide) === wide).map((m) => inHpi(m, m.side)))]);
    // Exact places first, so that "wider area" is only about the one it was said of.
    return `${felt} involving ${list([...places(false), ...places(true).map((p) => `a wider area around ${p}`)])}`;
  });
  // "numbness involving the index finger and the thumb, and pain involving the palm"
  const nested = phrases.some((p) => / and /.test(p));
  const all = !nested ? list(phrases) : phrases.length > 2 ? phrases.join("; ") : phrases.join(", and ");
  if (phrases.length) out.push({ ids: named.map((m) => m.id), text: `the patient reports ${all}` });
  // Two places without a name are two places, even in the same words.
  const rest = new Map<string, Marker[]>();
  for (const m of spots.filter((x) => !x.name)) {
    const key = `${feltAt(m)}|${inHpi(m, m.side, m.wide)}`;
    rest.set(key, [...(rest.get(key) ?? []), m]);
  }
  for (const [key, ms] of rest) {
    const [felt, place] = key.split("|");
    const many = place.replace(/^an unconfirmed (location|wider area)/, `${ms.length} unconfirmed $1s`);
    out.push({ ids: ms.map((m) => m.id), text: `the patient reports ${felt} at ${ms.length > 1 ? many : place}${DRAWN}` });
  }
  return out;
}
// "the lateral and anterior aspects of the left knee", "the left thumb, index finger and ring finger"
function together(places: string[]): string[] {
  const out: string[] = [];
  const done = new Set<string>();
  for (const p of places) {
    if (done.has(p)) continue;
    const aspect = p.match(/^the (\S+) aspect( of the .+)$/);
    const same = aspect ? places.filter((x) => x.match(/^the \S+ aspect( of the .+)$/)?.[1] === aspect[2]) : [p];
    same.forEach((x) => done.add(x));
    out.push(aspect && same.length > 1 ? `the ${list(same.map((x) => x.split(" ")[1]))} aspects${aspect[2]}` : p);
  }
  const digit = /^the (left|right) ((?:index |middle |ring |little )?(?:finger|thumb))$/;
  const sides = new Set(out.map((p) => p.match(digit)?.[1]));
  return sides.size === 1 && !sides.has(undefined) ? out.map((p, i) => (i ? p.replace(digit, "$2") : p)) : out;
}

export const unfelt = (c: Concern): Marker[] => markersIn(c).filter((m) => !m.symptoms.length);
// Several symptoms and a path, and nobody has said which of them takes it.
export const unclearTravel = (c: Concern): Marker[] => markersIn(c).filter((m) => m.to && m.symptoms.length && !movesOf(m));

// ---- Changing

// Undefined if nothing may be placed there: off the body, or a side that nobody chose yet.
export function addMarker(
  visit: Visit,
  concernId: string,
  spot: { view: string; at: [number, number]; side?: "left" | "right"; name?: string },
): { visit: Visit; id: number } | undefined {
  const drawing = drawingOf(spot.view);
  if (!isOnBody(drawing, toBox(spot.at)) || Boolean(drawing.mirror) !== Boolean(spot.side)) return undefined;
  const id = visit.next;
  const { name, side, view, at } = spot;
  const both = side && visit.concerns.find((c) => c.id === concernId)?.side === "both";
  const marker: Marker = { id, view, at, ...(name ? { name } : {}), ...(side ? { side } : {}), ...(both ? { own: true as const } : {}), symptoms: [], drawing: drawing.version };
  return { id, visit: edit({ ...visit, next: id + 1 }, concernId, (all) => [...all, marker]) };
}
export const removeMarker = (visit: Visit, concernId: string, id: number): Visit => edit(visit, concernId, (all) => all.filter((m) => m.id !== id));
// Only what can be seen. Markers that are set aside stay listed as such.
export const clearMarkers = (visit: Visit, c: Concern): Visit => edit(visit, c.id, (all) => all.filter((m) => !fits(c, m)));

// A press on a symptom also accepts the name that stands above the symptoms at that moment. "shown"
// is that name, and there is none while the screen asks for one or is about another place.
export const toggleSymptom = (visit: Visit, concernId: string, id: number, symptom: Symptom, shown?: string): Visit =>
  editOne(visit, concernId, id, (m) => {
    const on = !m.symptoms.includes(symptom);
    const accepts = on && shown && !m.symptoms.length && !m.name && !m.unnamed;
    return {
      ...m,
      symptoms: SYMPTOM_IDS.filter((s) => (s === symptom ? on : m.symptoms.includes(s))),
      // What was added later is not said to travel, and nothing takes the place of what was removed.
      ...(m.to ? { moves: m.symptoms.length ? (movesOf(m) ?? []).filter((s) => on || s !== symptom) : [symptom] } : {}),
      ...(accepts ? { name: shown } : {}),
    };
  });

export type End = "at" | "to";
const changeEnd = (m: Marker, end: End, change: <T extends Spot>(s: T) => T): Marker => (end === "to" ? (m.to ? { ...m, to: change(m.to) } : m) : change(m));
const rename = <T extends Spot>(spot: T, name: string | undefined, unnamed = false): T => {
  const next = { ...spot };
  delete next.name;
  delete next.unnamed;
  return { ...next, ...(name ? { name } : unnamed ? { unnamed: true as const } : {}) };
};
// null leaves the place without a name.
export const nameMarker = (visit: Visit, concernId: string, id: number, end: End, name: string | null): Visit =>
  editOne(visit, concernId, id, (m) => changeEnd(m, end, (s) => rename(s, name ?? undefined, name === null)));

// A name holds for the place it was given to. Moved clearly within that place it stays, else it
// has to be confirmed again.
export const moveMarker = (visit: Visit, concernId: string, id: number, end: End, at: [number, number]): Visit =>
  editOne(visit, concernId, id, (m) =>
    changeEnd(m, end, (s) => {
      if (!isOnBody(drawingOf(s.view), toBox(at as Point))) return s;
      const moved = { ...s, at };
      const offers = offersFor(moved);
      return s.name && (offers.length > 1 || offers[0].id !== s.name) ? rename(moved, undefined) : moved;
    }),
  );
export const toggleWide = (visit: Visit, concernId: string, id: number): Visit =>
  editOne(visit, concernId, id, (m) => {
    const next = { ...m, wide: true as const };
    if (m.wide) delete (next as Partial<Marker>).wide;
    return next;
  });
// Where it travels to, or nothing if it does not.
export const setTravel = (visit: Visit, concernId: string, id: number, to: Spot | undefined): Visit =>
  editOne(visit, concernId, id, (m) => {
    if (to && !isOnBody(drawingOf(to.view), toBox(to.at))) return m;
    const next = { ...m, to };
    if (!to) {
      delete next.to;
      delete next.moves;
    } else if (!m.to) next.moves = m.symptoms.length === 1 ? m.symptoms : [];
    return next;
  });
export const toggleMove = (visit: Visit, concernId: string, id: number, symptom: Symptom): Visit =>
  editOne(visit, concernId, id, (m) => {
    if (!m.to || !m.symptoms.includes(symptom)) return m;
    const now = movesOf(m) ?? [];
    return { ...m, moves: SYMPTOM_IDS.filter((s) => (s === symptom ? !now.includes(s) : now.includes(s))) };
  });

// Correcting the side of a concern corrects its markers too, like "inner side" chosen with a
// button: the drawing is mirrored and the marker is at the same place of the other knee. A marker
// that was placed on one of two knees, or whose knee became one of two, stays on its own side.
export const correctSide = (markers: Marker[] | undefined, from: Concern["side"], to: Concern["side"]): Marker[] | undefined =>
  markers && to === "both"
    ? markers.map((m) => (m.side ? { ...m, own: true as const } : m))
    : markers && (from === "left" || from === "right") && (to === "left" || to === "right") && from !== to
    ? markers.map((m) => (m.side === from && !m.own ? { ...m, side: to } : m))
    : markers;

// ---- What storage may hold

export function isMarker(x: unknown, next: number): x is Marker {
  const isSpot = (s: unknown): boolean => {
    if (typeof s !== "object" || s === null) return false;
    const { view, at, name, unnamed } = s as Partial<Spot>;
    if (typeof view !== "string" || !Array.isArray(at) || at.length !== 2 || !at.every((n) => typeof n === "number" && n >= 0 && n <= 1)) return false;
    try {
      const drawing = drawingOf(view);
      return isOnBody(drawing, toBox(at)) && (name === undefined || drawing.zones.some((z) => z.id === name)) && (unnamed === undefined || (unnamed === true && !name));
    } catch {
      return false;
    }
  };
  if (!isSpot(x)) return false;
  const m = x as Marker;
  return (
    Number.isInteger(m.id) && m.id < next &&
    drawingOf(m.view).version === m.drawing &&
    Boolean(drawingOf(m.view).mirror) === (m.side === "left" || m.side === "right") &&
    (m.side === undefined || Boolean(drawingOf(m.view).mirror)) &&
    Array.isArray(m.symptoms) && m.symptoms.every((s) => SYMPTOM_IDS.includes(s)) && new Set(m.symptoms).size === m.symptoms.length &&
    (m.own === undefined || (m.own === true && Boolean(m.side))) &&
    (m.wide === undefined || m.wide === true) &&
    (m.to === undefined || isSpot(m.to)) &&
    (m.moves === undefined || (m.to !== undefined && Array.isArray(m.moves) && m.moves.every((s) => m.symptoms.includes(s)) && new Set(m.moves).size === m.moves.length))
  );
}
