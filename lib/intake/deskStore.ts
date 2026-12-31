import { isBlank, isDraft, isEntry, NEW_DRAFT, type Draft } from "./desk";
import type { DeskEntry, Informant } from "./types";

// Where a pre-intake is kept: in this browser tab, one entry for each patient, apart from the
// visit. No reset or correction in rooming reaches it. Nothing is sent anywhere.

export interface DeskRecord {
  version: 1;
  patientId: string;
  draft: Draft;
  entry?: DeskEntry; // completed. Reopening is possible until rooming has used it
  used?: true;
  asks: string[]; // notes for qualified staff. They arrive at once and are never cleared
  reviewed: Record<string, "told" | "reviewed">;
}

const KEY = "orthointake-desk:";
const records = new Map<string, DeskRecord>();
const empties = new Map<string, DeskRecord>();
const undos = new Map<string, Draft[]>();
const merging = new Map<string, string | undefined>();
const listeners = new Set<() => void>();

export function subscribeDesk(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function emptyDesk(patientId: string): DeskRecord {
  if (!empties.has(patientId)) empties.set(patientId, { version: 1, patientId, draft: NEW_DRAFT, asks: [], reviewed: {} });
  return empties.get(patientId)!;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
export const isDesk = (x: unknown): x is DeskRecord =>
  isRecord(x) && x.version === 1 && typeof x.patientId === "string" && isDraft(x.draft) &&
  (x.entry === undefined || isEntry(x.entry)) &&
  (x.used === undefined || x.used === true) &&
  Array.isArray(x.asks) && x.asks.every((a) => typeof a === "string" && a) &&
  isRecord(x.reviewed) && Object.values(x.reviewed).every((r) => r === "told" || r === "reviewed");

export function readDesk(patientId: string): DeskRecord {
  const held = records.get(patientId);
  if (held) return held;
  let record = emptyDesk(patientId);
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY + patientId) ?? "null");
    if (isDesk(saved) && saved.patientId === patientId) record = saved.entry ? { ...saved, entry: freeze(saved.entry) } : saved;
  } catch {
    // Storage is blocked or damaged. The pre-intake then lasts until the page is reloaded.
  }
  records.set(patientId, record);
  return record;
}

function write(record: DeskRecord) {
  records.set(record.patientId, record);
  try {
    sessionStorage.setItem(KEY + record.patientId, JSON.stringify(record));
  } catch {
    // See above.
  }
  listeners.forEach((listener) => listener());
}

// "merge" joins a change to the one before it, so that undo takes back a whole phrase.
export function changeDraft(patientId: string, change: (d: Draft) => Draft, merge?: string): void {
  const record = readDesk(patientId);
  if (record.entry) return; // completed, so locked
  const draft = change(record.draft);
  if (draft === record.draft) return;
  if (!merge || merging.get(patientId) !== merge) undos.set(patientId, [...(undos.get(patientId) ?? []), record.draft].slice(-100));
  merging.set(patientId, merge);
  write({ ...record, draft });
}
export const canUndoDraft = (patientId: string): boolean => Boolean(undos.get(patientId)?.length) && !readDesk(patientId).entry;
export function undoDraft(patientId: string): void {
  const list = undos.get(patientId) ?? [];
  const draft = list.at(-1);
  const record = readDesk(patientId);
  if (!draft || record.entry) return;
  undos.set(patientId, list.slice(0, -1));
  merging.delete(patientId);
  write({ ...record, draft });
}
// Going back to a question is not a change, so there is nothing to undo.
export function goToStep(patientId: string, at: string | undefined): void {
  const record = readDesk(patientId);
  if (!record.entry) write({ ...record, draft: { answers: record.draft.answers, passed: record.draft.passed, ...(at ? { at } : {}) } });
}

export const hasStarted = ({ draft }: DeskRecord) => !isBlank(draft.answers) || draft.passed.length > 0;

// Frozen, so that nothing after this can write to it by mistake.
export function complete(patientId: string, words: string, readBack: Informant | undefined): void {
  const record = readDesk(patientId);
  if (record.entry) return;
  const answers = { ...record.draft.answers };
  if (words.trim()) answers.words = words.trim();
  else delete answers.words;
  const entry: DeskEntry = { answers: structuredClone(answers), at: new Date().toISOString(), ...(readBack ? { readBack } : {}) };
  write({ ...record, entry: freeze(entry) });
}
function freeze<T>(x: T): T {
  if (typeof x === "object" && x !== null) {
    Object.values(x).forEach(freeze);
    Object.freeze(x);
  }
  return x;
}
export function reopen(patientId: string): void {
  const record = readDesk(patientId);
  if (!record.entry || record.used) return;
  const next = { ...record };
  delete next.entry;
  // What was reviewed may be about to change. Only the notes stay as they were.
  next.reviewed = Object.fromEntries(Object.entries(record.reviewed).filter(([item]) => item.startsWith("ask:")));
  write(next);
}
// Rooming has verified, corrected or discarded it. From then on it is a record.
export function markUsed(patientId: string): void {
  const record = readDesk(patientId);
  if (record.entry && !record.used) write({ ...record, used: true });
}
export function addAsk(patientId: string, text: string): void {
  const record = readDesk(patientId);
  if (text.trim()) write({ ...record, asks: [...record.asks, text.trim()] });
}
export function review(patientId: string, item: string, how: "told" | "reviewed" | undefined): void {
  const record = readDesk(patientId);
  const reviewed = { ...record.reviewed };
  if (how) reviewed[item] = how;
  else delete reviewed[item];
  write({ ...record, reviewed });
}
