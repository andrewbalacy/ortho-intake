import { NO_EDITS, type Edits } from "./capture/confirm";
import { isMarker } from "./body/markers";
import { isOption, isQuestion } from "./questions";
import { REGIONS } from "./regions";
import { isCheck } from "./desk";
import type { Visit } from "./types";
import { SIMULATED_TODAY } from "@/lib/simulation/today";
import { emptyVisit } from "./visit";
import { validDate } from "./when";

// Where a visit is kept while it is being collected: in this browser tab, one entry for each
// patient. It survives a reload and a look at the chart, and it is gone when the tab closes.
// Nothing is sent anywhere.

const KEY = "orthointake-visit:";
const visits = new Map<string, Visit>();
const undos = new Map<string, Visit[]>();
const empties = new Map<string, Visit>();
const listeners = new Set<() => void>();
const DEPTH = 100;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The same object every time, because React compares snapshots by identity.
export function emptyFor(patientId: string): Visit {
  if (!empties.has(patientId)) empties.set(patientId, emptyVisit(patientId));
  return empties.get(patientId)!;
}

export function readVisit(patientId: string): Visit {
  const held = visits.get(patientId);
  if (held) return held;
  let visit = emptyFor(patientId);
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY + patientId) ?? "null");
    // Another version or another patient's entry is never read as this patient's visit.
    // Neither is a damaged one, which could show something nobody said.
    if (isVisit(saved) && saved.patientId === patientId) visit = saved;
  } catch {
    // Storage is blocked or damaged. The visit then lasts until the page is reloaded.
  }
  visits.set(patientId, visit);
  return visit;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isText = (x: unknown) => typeof x === "string" && x.length > 0;
const isMaybe = (x: unknown, test: (x: unknown) => boolean) => x === undefined || test(x);
const isSide = (x: unknown) => x === "left" || x === "right" || x === "both";
const isPlace = (x: unknown) =>
  isRecord(x) && REGIONS.some((r) => r.id === x.region) && isMaybe(x.side, isSide) && isMaybe(x.area, isText);
const isWhen = (x: unknown) =>
  isRecord(x) &&
  (x.kind === "date"
    ? typeof x.date === "string" && /^\d{4}(-\d{2}){0,2}$/.test(x.date) && Number(x.date.slice(5, 7) || 1) <= 12 && Boolean(validDate(x.date, SIMULATED_TODAY))
    : x.kind === "span"
      ? ["past-week", "over-week", "long-term"].includes(x.span as string)
      : x.kind === "ago" && ["day", "week", "month", "year"].includes(x.unit as string) && isMaybe(x.count, (n) => Number.isInteger(n) && (n as number) > 0));
const isAnswer = (question: unknown, x: unknown) => {
  if (typeof question !== "string" || !isQuestion(question) || !isRecord(x)) return false;
  const from = (list: unknown, q = question) => Array.isArray(list) && list.every((id) => isOption(q, id));
  const picked = Array.isArray(x.picks) && x.picks.length > 0;
  const says = picked || (Array.isArray(x.denied) && x.denied.length > 0) || x.when || x.words || (isRecord(x.each) && Object.keys(x.each).length);
  return (
    (["unsure", "declined"].includes(x.state as string) || (x.state === "denied" && picked) || (x.state === "answered" && Boolean(says))) &&
    from(x.picks) &&
    isMaybe(x.denied, (d) => from(d)) &&
    isMaybe(x.each, (e) => isRecord(e) && from(Object.keys(e), "treatments") && from(Object.values(e))) &&
    isMaybe(x.when, isWhen) &&
    isMaybe(x.words, isText) &&
    isMaybe(x.line, isText) &&
    isMaybe(x.place, isPlace)
  );
};
const isAnswers = (x: unknown) => isRecord(x) && Object.entries(x).every(([id, a]) => isAnswer(id, a));

export function isVisit(x: unknown): x is Visit {
  if (!isRecord(x) || x.version !== 1 || !Number.isInteger(x.next) || !Array.isArray(x.concerns)) return false;
  const { concerns } = x;
  const ids = concerns.map((c) => (isRecord(c) ? c.id : undefined));
  // The next number must not name something that is there already.
  const unused = (n: unknown) => typeof n === "number" && n < (x.next as number);
  // Shared answers are held by one concern, never reached through another.
  const holds = (id: unknown, group: string) => {
    const c = concerns.find((c) => isRecord(c) && c.id === id);
    return isRecord(c) && isRecord(c.shared) && !c.shared[group];
  };
  return (
    new Set(ids).size === ids.length &&
    isMaybe(x.primary, (p) => ids.includes(p)) &&
    isMaybe(x.hpi, (h) => isRecord(h) && typeof h.text === "string" && Array.isArray(h.from) && h.from.every(isText)) &&
    isMaybe(x.desk, isCheck) &&
    isMaybe(x.sources, (s) => Array.isArray(s) && s.every(isText)) &&
    isMaybe(x.informant, (i) => ["patient", "parent", "other"].includes(i as string)) &&
    concerns.every(
      (c) =>
        isPlace(c) &&
        typeof c.id === "string" && /^c\d+$/.test(c.id) && unused(+c.id.slice(1)) &&
        isAnswers(c.answers) &&
        isMaybe(c.kept, (k) => Array.isArray(k) && k.every((a) => isRecord(a) && isAnswer(a.id, a.answer))) &&
        isMaybe(c.gave, (g) => Array.isArray(g) && g.every((x) => x === "event" || x === "care")) &&
        isMaybe(c.checked, (k) => isRecord(k) && Object.entries(k).every(([q, o]) => (q === "prior" || q === "surgery") && (o === "stands" || o === "unsure"))) &&
        isRecord(c.shared) &&
        Object.entries(c.shared).every(([g, id]) => (g === "event" || g === "care") && holds(id, g)) &&
        isMaybe(c.markers, (m) => Array.isArray(m) && m.length > 0 && m.every((one) => isMarker(one, x.next as number)) && new Set(m.map((one) => one.id)).size === m.length) &&
        Array.isArray(c.notes) &&
        c.notes.every((n: unknown) => isRecord(n) && Number.isInteger(n.id) && unused(n.id) && isText(n.text)),
    )
  );
}

function write(visit: Visit) {
  visits.set(visit.patientId, visit);
  try {
    if (visit.concerns.length || visit.informant || visit.desk || visit.sources) sessionStorage.setItem(KEY + visit.patientId, JSON.stringify(visit));
    else sessionStorage.removeItem(KEY + visit.patientId);
  } catch {
    // See above.
  }
  listeners.forEach((listener) => listener());
}

// "merge" joins a change to the one before it, so that undo takes back a whole phrase and not
// one letter of it.
const merging = new Map<string, string | undefined>();
export function changeVisit(patientId: string, change: (visit: Visit) => Visit, merge?: string): Visit {
  const before = readVisit(patientId);
  const after = change(before);
  if (after === before) return before;
  if (!merge || merging.get(patientId) !== merge)
    undos.set(patientId, [...(undos.get(patientId) ?? []), before].slice(-DEPTH));
  merging.set(patientId, merge);
  write(after);
  return after;
}

export const canUndo = (patientId: string): boolean => Boolean(undos.get(patientId)?.length);

export function undo(patientId: string): void {
  const list = undos.get(patientId) ?? [];
  const last = list.at(-1);
  if (!last) return;
  undos.set(patientId, list.slice(0, -1));
  merging.delete(patientId);
  write(last);
}

// ---- Typed, but not recorded yet. Kept while the tab is on any page, and gone with a reload.

export interface Unrecorded {
  shorthand: string;
  notes: Record<string, string>; // by concern
  described: string; // whole sentences, not added yet
  edits: Edits; // what was corrected in the answers read from them
}
const unrecorded = new Map<string, Unrecorded>();
export const readUnrecorded = (patientId: string): Unrecorded => unrecorded.get(patientId) ?? { shorthand: "", notes: {}, described: "", edits: NO_EDITS };
export const keepUnrecorded = (patientId: string, typed: Unrecorded) => void unrecorded.set(patientId, typed);

// ---- How staff like to work: the capture mode and the review panel. Not about any patient.

const PREFS = "orthointake-capture";
export interface Prefs {
  mode: "quick" | "guided";
  review: "open" | "closed"; // beside the visit, on wide screens
  rooming: "on" | "off"; // on a phone, the visit alone on the screen
  places: "drawing" | "list"; // how the body map takes a place
}
export const DEFAULT_PREFS: Prefs = { mode: "quick", review: "open", rooming: "on", places: "drawing" };
let prefs: Prefs | undefined;

export function readPrefs(): Prefs {
  if (prefs) return prefs;
  try {
    prefs = { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS) ?? "{}") };
  } catch {
    prefs = DEFAULT_PREFS;
  }
  return prefs!;
}
export function setPrefs(change: Partial<Prefs>): void {
  prefs = { ...readPrefs(), ...change };
  try {
    localStorage.setItem(PREFS, JSON.stringify(prefs));
  } catch {
    // The choice then lasts until the page is reloaded.
  }
  listeners.forEach((listener) => listener());
}
