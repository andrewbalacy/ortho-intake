import { isOption, isQuestion } from "./questions";
import { REGIONS } from "./regions";
import type { Visit } from "./types";
import { emptyVisit } from "./visit";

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
const isText = (x: unknown) => typeof x === "string";
const isMaybe = (x: unknown, test: (x: unknown) => boolean) => x === undefined || test(x);
const isOptions = (x: unknown) => Array.isArray(x) && x.every(isOption);
const isSide = (x: unknown) => x === "left" || x === "right" || x === "both";
const isPlace = (x: unknown) =>
  isRecord(x) && REGIONS.some((r) => r.id === x.region) && isMaybe(x.side, isSide) && isMaybe(x.area, isText);
const isWhen = (x: unknown) =>
  isRecord(x) &&
  (x.kind === "date"
    ? typeof x.date === "string" && /^\d{4}(-\d{2}){0,2}$/.test(x.date)
    : x.kind === "ago" && ["day", "week", "month", "year"].includes(x.unit as string) && isMaybe(x.count, Number.isInteger));
const isAnswer = (x: unknown) =>
  isRecord(x) &&
  ["answered", "denied", "unsure", "declined"].includes(x.state as string) &&
  isOptions(x.picks) &&
  isMaybe(x.denied, isOptions) &&
  isMaybe(x.each, (e) => isRecord(e) && Object.entries(e).flat().every((id) => isOption(id as string))) &&
  isMaybe(x.when, isWhen) &&
  isMaybe(x.words, isText) &&
  isMaybe(x.line, isText) &&
  isMaybe(x.place, isPlace);
const isAnswers = (x: unknown) => isRecord(x) && Object.entries(x).every(([id, a]) => isQuestion(id) && isAnswer(a));

export function isVisit(x: unknown): x is Visit {
  if (!isRecord(x) || x.version !== 1 || !Number.isInteger(x.next) || !Array.isArray(x.concerns)) return false;
  const ids = x.concerns.map((c) => (isRecord(c) ? c.id : undefined));
  return (
    new Set(ids).size === ids.length &&
    isMaybe(x.primary, (p) => ids.includes(p)) &&
    isMaybe(x.informant, (i) => ["patient", "parent", "other"].includes(i as string)) &&
    x.concerns.every(
      (c) =>
        isPlace(c) &&
        isText(c.id) &&
        isAnswers(c.answers) &&
        isMaybe(c.kept, isAnswers) &&
        isRecord(c.shared) &&
        Object.entries(c.shared).every(([g, id]) => (g === "event" || g === "care") && ids.includes(id)) &&
        Array.isArray(c.notes) &&
        c.notes.every((n: unknown) => isRecord(n) && Number.isInteger(n.id) && isText(n.text)),
    )
  );
}

function write(visit: Visit) {
  visits.set(visit.patientId, visit);
  try {
    if (visit.concerns.length || visit.informant) sessionStorage.setItem(KEY + visit.patientId, JSON.stringify(visit));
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

// ---- How staff like to work: the capture mode and the review panel. Not about any patient.

const PREFS = "orthointake-capture";
export interface Prefs {
  mode: "quick" | "guided";
  review: "open" | "closed"; // beside the visit, on wide screens
}
export const DEFAULT_PREFS: Prefs = { mode: "quick", review: "open" };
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
