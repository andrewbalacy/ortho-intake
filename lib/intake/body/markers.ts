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
const onLimb = (m: Marker): boolean => Boolean(zoneOf(m)?.limb || (m.to && zoneOf(m.to)?.limb));
const sideOf = (m: Marker) => m.side ?? (m.to && zoneOf(m.to)?.side) ?? zoneOf(m)?.side;

// The markers that answer a question which is also asked with buttons, so that it is not asked
// twice. For numbness and radiating pain, only a named place on that limb counts.
export function marksFor(c: Concern, question: string): Marker[] {
  const all = markersIn(c);
  if (question === "spots") return all.filter((m) => isPainHere(c, m));
  if (question === "symptoms") return all.filter((m) => feels(m, "swelling", "bruising") && belongs(c.region, m));
  if (question === "sensation") return all.filter((m) => feels(m, "numbness", "tingling") && onLimb(m));
  if (question === "travels") return all.filter((m) => m.to && feels(m, "pain") && zoneOf(m.to)?.limb);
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
export function clashesIn(c: Concern, at: (question: string) => Answer | undefined): Array<{ question: string; text: string }> {
  const all = markersIn(c);
  const found: Array<{ question: string; text: string }> = [];
  const clash = (question: string, denied: string, marks: Marker[]) => {
    if (marks.length) found.push({ question, text: `The answers say ${denied}, but the body map shows ${describeMarker(marks[0])}.` });
  };
  if (at("spots")?.picks.includes("no-pain")) clash("spots", "no pain", all.filter((m) => feels(m, "pain")));
  for (const s of ["swelling", "bruising"] as const)
    if (at("symptoms")?.denied?.includes(s)) clash("symptoms", `no ${s}`, all.filter((m) => feels(m, s)));
  // "None in the left leg" is only about the left leg. A place that may be on it counts as well.
  const about = (denial: string | undefined, marks: Marker[]) => {
    if (!denial?.startsWith("none-")) return [];
    return marks.filter((m) => {
      const side = sideOf(m);
      return /^none-(either|there|both)/.test(denial) || !side || denial.includes(side);
    });
  };
  const limb = (m: Marker) => onLimb(m) || (!m.name && !belongsOffLimb(m));
  const numb = about(at("sensation")?.picks[0], all.filter((m) => feels(m, "numbness", "tingling") && limb(m)));
  clash("sensation", "no numbness or tingling there", numb);
  const down = about(at("travels")?.picks[0], all.filter((m) => m.to && feels(m, "pain") && (zoneOf(m.to)?.limb || !m.to.name)));
  clash("travels", "no pain going down that way", down);
  // One side with a button and only the other on the map may both be true, so it is asked as well.
  for (const [question, what] of [["sensation", "numbness or tingling"], ["travels", "radiating pain"]] as const) {
    const said = at(question)?.picks[0]?.match(/^(left|right)-/)?.[1];
    const marks = marksFor(c, question);
    if (said && marks.length && marks.every((m) => sideOf(m) && sideOf(m) !== said))
      found.push({ question, text: `The answers name the ${said} side for ${what}, but the body map shows ${describeMarker(marks[0])}.` });
  }
  return found;
}
const belongsOffLimb = (m: Marker) => !nearestZones(drawingOf(m.view), toBox(m.at))[0].limb;

// ---- Words

const list = (items: string[]) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const fill = (text: string, side: string | undefined) => text.replace("{side} ", side ? `${side} ` : "");
export const feltAt = (m: Marker) => list(m.symptoms.map((s) => SYMPTOMS[s].toLowerCase()));

// On the screen: "pain and swelling, inner side of the left knee".
const spotLabel = (spot: Spot, side: string | undefined): string => {
  const zone = zoneOf(spot);
  const label = zone && zone.label[0].toLowerCase() + zone.label.slice(1);
  return label ? (side && !zone.side ? `${label} (${side})` : label) : `a place without a name on ${surfaceOf(spot, side)}`;
};
export function describeMarker(m: Marker): string {
  const from = spotLabel(m, m.side);
  const where = m.to ? `${from}, traveling to ${spotLabel(m.to, m.side)}` : from;
  return `${feltAt(m) || "nothing chosen yet"}, ${m.wide ? "a wider area around " : ""}${where}`;
}

const surfaceOf = (spot: Spot, side: string | undefined) => {
  const { on, halves } = drawingOf(spot.view);
  return halves ? halves[spot.at[0] < 0.5 ? 0 : 1] : fill(on, side);
};
const inHpi = (spot: Spot, side: string | undefined): string => {
  const zone = zoneOf(spot);
  return zone ? fill(zone.hpi, side) : `a place on ${surfaceOf(spot, side)}`;
};
const DRAWN = ", marked on the body map";
// In the HPI. Always what the patient says or shows, never what someone found.
export interface MarkerSentence {
  text: string;
  ids: number[];
}
export function writeMarkers(c: Concern): MarkerSentence[] {
  const marked = markersIn(c).filter((m) => m.symptoms.length);
  const out: MarkerSentence[] = marked
    .filter((m) => m.to)
    .map((m) => ({
      ids: [m.id],
      text: `the patient reports ${feltAt(m)} traveling from ${m.wide ? "a wider area around " : ""}${inHpi(m, m.side)} to ${inHpi(m.to!, m.side)}${m.name && m.to!.name ? "" : DRAWN}`,
    }));
  // Places with the same symptoms read as one sentence.
  const spots = marked.filter((m) => !m.to);
  for (const felt of new Set(spots.map(feltAt))) {
    const same = spots.filter((m) => feltAt(m) === felt);
    const named = same.filter((m) => m.name);
    // Exact places first, so that "wider area" is only about the one it was said of.
    const phrases = (wide: boolean) => [...new Set(named.filter((m) => Boolean(m.wide) === wide).map((m) => inHpi(m, m.side)))];
    const places = [...shorten(phrases(false)), ...phrases(true).map((p) => `a wider area around ${p}`)];
    if (places.length) out.push({ ids: named.map((m) => m.id), text: `the patient points to ${list(places)} for ${felt}` });
    // Two places without a name are two places, even in the same words.
    const rest = new Map<string, Marker[]>();
    for (const m of same.filter((m) => !m.name)) {
      const place = `${m.wide ? "wider area" : "place"} on ${surfaceOf(m, m.side)}`;
      rest.set(place, [...(rest.get(place) ?? []), m]);
    }
    for (const [place, ms] of rest)
      out.push({
        ids: ms.map((m) => m.id),
        text: `the patient points to ${ms.length > 1 ? `${ms.length} ${place.replace(/^(place|wider area)/, "$1s")}` : `a ${place}`} for ${felt}${DRAWN}`,
      });
  }
  return out;
}
// "the medial aspect and the lateral aspect of the left knee"
function shorten(places: string[]): string[] {
  const tail = (p: string) => p.slice(p.indexOf(" of the "));
  return places.map((p, i) => (p.includes(" of the ") && i < places.length - 1 && tail(places[i + 1]) === tail(p) ? p.slice(0, p.indexOf(" of the ")) : p));
}

export const unfelt = (c: Concern): Marker[] => markersIn(c).filter((m) => !m.symptoms.length);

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
    if (!to) delete next.to;
    return next;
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
    (m.to === undefined || isSpot(m.to))
  );
}
