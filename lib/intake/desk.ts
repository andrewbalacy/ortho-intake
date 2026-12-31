import { formatDate } from "@/lib/dates";
import { SIMULATED_TODAY } from "@/lib/simulation/today";
import { join } from "./preview";
import { eventIn, regionsIn } from "./shorthand";
import type { Began, Cause, Complaint, DeskAnswers, DeskCheck, DeskEntry, Place, SeenAt, Side, YesNo } from "./types";
import { daysBefore } from "./when";

// The front desk's pre-intake: its questions, its answers and the lines both roles read.
// Every change is a function that returns new answers, as in visit.ts.

// ---- Where it hurts. The first four come up most, so they stand first.

export interface Part {
  id: string;
  label: string;
  noun: string; // after "left" or "right"
  both?: string; // sided parts only
  at: Place; // the same place in the rooming questions
  also?: string[]; // other words for it, in what was written
}
const other = (id: string, label: string, noun: string, both?: string): Part => ({ id, label, noun, both, at: { region: "other", area: noun } });
export const PARTS: Part[] = [
  { id: "knee", label: "Knee", noun: "knee", both: "both knees", at: { region: "knee" } },
  { id: "low-back", label: "Low back", noun: "low back", at: { region: "lumbar" } },
  { id: "shoulder", label: "Shoulder", noun: "shoulder", both: "both shoulders", at: { region: "shoulder" } },
  { id: "wrist", label: "Wrist", noun: "wrist", both: "both wrists", at: { region: "wrist" } },
  { id: "hand", label: "Hand", noun: "hand", both: "both hands", at: { region: "hand" } },
  { id: "fingers", label: "Fingers", noun: "finger", both: "the fingers of both hands", at: { region: "hand", area: "finger" } },
  { id: "foot", label: "Foot", noun: "foot", both: "both feet", at: { region: "foot", area: "foot" } },
  { id: "ankle", label: "Ankle", noun: "ankle", both: "both ankles", at: { region: "foot", area: "ankle" } },
  { id: "hip", label: "Hip", noun: "hip", both: "both hips", at: { region: "hip" } },
  { id: "elbow", label: "Elbow", noun: "elbow", both: "both elbows", at: { region: "elbow" } },
  { id: "neck", label: "Neck", noun: "neck", at: { region: "cervical" } },
];
export const MORE_PARTS: Part[] = [
  other("head", "Head or face", "head or face"),
  other("chest", "Ribs or chest", "ribs or chest", "ribs or chest on both sides"),
  other("upper-back", "Upper back", "upper back"),
  other("upper-arm", "Upper arm", "upper arm", "both upper arms"),
  other("forearm", "Forearm", "forearm", "both forearms"),
  other("thigh", "Thigh", "thigh", "both thighs"),
  { ...other("lower-leg", "Lower leg", "lower leg", "both lower legs"), also: ["shin", "calf"] },
  { ...other("elsewhere", "Another part", "body part not listed"), at: { region: "other" } },
];
const ALL = [...PARTS, ...MORE_PARTS];
export const partOf = (c: Pick<Complaint, "part">): Part => ALL.find((p) => p.id === c.part)!;

export const noSide = (c: Complaint): boolean => Boolean(partOf(c).both) && (!c.side || c.side === "unsure");
export function nameOf(c: Complaint): string {
  const { noun, both } = partOf(c);
  if (c.side === "both") return both!;
  return c.side && c.side !== "unsure" ? `${c.side} ${noun}` : noun;
}
export const placeOf = (c: Complaint): Place => ({
  ...partOf(c).at,
  ...(c.side && c.side !== "unsure" ? { side: c.side } : {}),
});

// ---- The choices

export interface Choice<T extends string> {
  id: T;
  label: string;
  hint?: string;
  line?: string; // in the summary
}
export const YES_NO: Array<Choice<YesNo>> = [
  { id: "yes", label: "Yes" },
  { id: "no", label: "No" },
  { id: "unsure", label: "Unsure" },
];
export const CAUSES: Array<Choice<Cause>> = [
  { id: "fall", label: "Fall" },
  { id: "twist", label: "Twist" },
  { id: "jam", label: "Jammed finger" },
  { id: "impact", label: "Direct impact", hint: "Hit something or was hit" },
  { id: "lift", label: "Lifting" },
  { id: "vehicle", label: "Motor vehicle accident" },
  { id: "other", label: "Other injury" },
  { id: "none", label: "No known injury", hint: "It just started hurting" },
  { id: "unsure", label: "Unsure" },
];
export const BEGAN: Array<Choice<Began>> = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "Within the past week" },
  { id: "longer", label: "Longer than a week" },
  { id: "chronic", label: "Ongoing or long-term" },
  { id: "unsure", label: "Unsure" },
];
export const SEEN_WHEN = BEGAN.filter((b) => ["today", "yesterday", "week", "longer"].includes(b.id));
export const SEEN_AT: Array<Choice<SeenAt> & { line: string }> = [
  { id: "urgent-care", label: "Urgent care", line: "at urgent care" },
  { id: "emergency", label: "Emergency room", line: "at an emergency room" },
  { id: "clinic", label: "Another clinic or doctor", line: "by another clinic or doctor" },
];

const labelIn = <T extends string>(list: Array<Choice<T>>, id: T) => list.find((x) => x.id === id)!.label;
const known = <T extends string>(x: T | undefined): x is Exclude<T, "unsure"> => x !== undefined && x !== "unsure";
const isInjury = (what: Cause | undefined) => known(what) && what !== "none";

// ---- Reading

// The registered answers are about these. What rooming adds has to be asked there.
export const mainOf = (a: DeskAnswers) => a.complaints.filter((c) => !c.added);
// Asked once for everything, unless the complaints are separate problems.
export const scopesOf = (a: DeskAnswers): string[] =>
  a.same === "no" && mainOf(a).length > 1 ? mainOf(a).map((c) => c.id) : ["all"];
// The first word of what was written says how: "Slipped on ice, ..."
export const onIce = (a: DeskAnswers) =>
  a.events.all?.what === "fall" && eventIn(a.words ?? "").some((e) => e.option === "on-ice");
// "Already evaluated: yes" does not say for which of several problems.
const isAboutAll = (a: DeskAnswers) => mainOf(a).length < 2 || a.same === "yes";
export const seenIsClear = (a: DeskAnswers) => a.seen !== "yes" || isAboutAll(a);
// Neither does "a fall", while nobody knows if one incident caused them all.
export const eventIsClear = (a: DeskAnswers) => a.same === "no" || isAboutAll(a);
export const surgeryIsClear = (a: DeskAnswers) => !a.surgery || isAboutAll(a);
// What happened, with nowhere to put it. Rooming adds the place before it verifies.
export const needsPlace = (a: DeskAnswers) =>
  !a.complaints.length && Boolean(known(a.events.all?.what) || known(a.events.all?.when) || known(a.seen) || a.surgery);

export interface Fact {
  key: string;
  text: string;
  open?: true; // unsure, or not asked
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const day = (n: number) => formatDate(daysBefore(SIMULATED_TODAY, n)).replace(/, \d{4}$/, "");
const SINCE: Record<Exclude<Began, "unsure">, string> = {
  today: `today (${day(0)})`,
  yesterday: `yesterday (${day(1)})`,
  week: "within the past week",
  longer: "more than a week ago",
  chronic: "ongoing or long-term",
};
const gap = (x: string | undefined) => (x ? "unsure" : "not asked");

// The compact summary. Both roles read these same lines, and nothing is added to what was said.
export function factsOf(a: DeskAnswers): Fact[] {
  const out: Fact[] = [];
  const add = (key: string, text: string, open = false) => out.push({ key, text: capital(text), ...(open ? { open: true } : {}) });
  const main = mainOf(a);
  // Only the place. Nobody is asked whether it is pain, so the summary never says that it is.
  // What the patient did say about it is quoted above these lines.
  if (main.length) add("where", join(main.map(nameOf)));
  else if (!a.complaints.length) add("where", "Where it hurts: not asked", true);
  for (const c of a.complaints.filter(noSide)) add(`side:${c.id}`, `Which ${partOf(c).noun}: ${gap(c.side)}`, true);
  for (const c of a.complaints.filter((c) => c.added)) add(`added:${c.id}`, nameOf(c));
  if (main.length > 1)
    add(
      "same",
      a.same === "yes" ? "From the same incident" : a.same === "no" ? "Separate problems" : `Same incident: ${gap(a.same)}`,
      !known(a.same),
    );
  for (const scope of main.length || !a.complaints.length ? scopesOf(a) : []) {
    const { what, when } = a.events[scope] ?? {};
    const one = main.find((c) => c.id === scope);
    const say = (text: string) => (one ? `${nameOf(one)}: ${text[0].toLowerCase()}${text.slice(1)}` : text);
    const cause =
      what === "none" && ["today", "yesterday", "week"].includes(when ?? "")
        ? "New symptoms, no known injury"
        : scope === "all" && onIce(a)
          ? "Fall on ice"
          : known(what)
            ? labelIn(CAUSES, what)
            : `What happened: ${gap(what)}`;
    const clear = scope !== "all" || eventIsClear(a);
    const which = clear ? "" : ", for which problem not recorded";
    add(`what:${scope}`, say(cause) + (known(what) ? which : ""), !known(what) || !clear);
    const began = !known(when)
      ? `When it ${isInjury(what) ? "happened" : "started"}: ${gap(when)}`
      : when === "chronic"
        ? capital(SINCE.chronic)
        : `${isInjury(what) ? "Happened" : "Started"} ${SINCE[when]}`;
    add(`when:${scope}`, say(began) + (known(when) ? which : ""), !known(when) || !clear);
  }
  if (a.seen === "yes") {
    const at = SEEN_AT.find((x) => x.id === a.seenAt);
    const when = known(a.seenWhen) ? `, ${SINCE[a.seenWhen]}` : "";
    add("seen", `Previously evaluated${at ? ` ${at.line}` : ""}${when}${seenIsClear(a) ? "" : ", for which problem not recorded"}`, !seenIsClear(a));
  } else add("seen", a.seen === "no" ? "Not evaluated for this before" : `Previous evaluation: ${gap(a.seen)}`, !known(a.seen));
  add(
    "established",
    a.established === "yes"
      ? `Established patient, ${a.provider ? a.provider : "provider not named"}`
      : a.established === "no"
        ? "Not established with our providers"
        : `Established with our providers: ${gap(a.established)}`,
    !known(a.established),
  );
  if (a.followup) add("followup", "Follow-up appointment");
  if (a.surgery) add("surgery", "Concern after a surgery");
  return out;
}

// ---- Changing. Front desk and rooming use the same functions, each on its own copy.

const without = <T extends object>(from: T, ...keys: Array<keyof T>): T => {
  const rest = { ...from };
  for (const k of keys) delete rest[k];
  return rest;
};

// One press names the part and its side. The same press again takes it back.
export function pickPart(a: DeskAnswers, part: string, side?: Side | "unsure", extra?: true): DeskAnswers {
  const added = extra && mainOf(a).length > 0;
  const old = a.complaints.find((c) => c.part === part);
  if (old && old.side !== side) return { ...a, complaints: a.complaints.map((c) => (c === old ? { ...without(c, "side"), ...(side ? { side } : {}) } : c)) };
  if (old) return removeComplaint(a, old.id);
  const id = `d${Math.max(0, ...a.complaints.map((c) => +c.id.slice(1)), ...Object.keys(a.events).map((k) => +k.slice(1) || 0)) + 1}`;
  const next = { ...a, complaints: [...a.complaints, { id, part, ...(side ? { side } : {}), ...(added ? { added: true as const } : {}) }] };
  // Whether one incident caused them all was asked about the ones before.
  return added ? next : regroup(a, next);
}
export function removeComplaint(a: DeskAnswers, id: string): DeskAnswers {
  const gone = a.complaints.find((c) => c.id === id);
  const next = { ...a, complaints: a.complaints.filter((c) => c.id !== id) };
  if (!gone || gone.added) return next;
  const rest = mainOf(next);
  // The last place was wrong, not what happened there. What takes its place takes that over,
  // and the lines stay in view to be checked.
  if (!rest.length) return { ...without(next, "same"), complaints: next.complaints.map((c) => without(c, "added")) };
  // Those that are left stay related, or separate, as they were said to be.
  if (rest.length > 1) return { ...next, events: without(a.events, id) };
  const events = a.same === "no" ? { ...(a.events[rest[0].id] ? { all: a.events[rest[0].id] } : {}) } : a.events;
  return { ...without(next, "same"), events };
}
function regroup(before: DeskAnswers, next: DeskAnswers): DeskAnswers {
  if (mainOf(next).length < 2 || before.same === "no") return next;
  return without(next, "same");
}

export function setSame(a: DeskAnswers, same: YesNo): DeskAnswers {
  if ((a.same === "no") === (same === "no")) return { ...a, same };
  if (same === "no") return { ...a, same, events: {} }; // "a fall" was not said of each of them
  const each = mainOf(a).map((c) => a.events[c.id] ?? {});
  const common = <K extends "what" | "when">(k: K) => (each.every((e) => e[k] === each[0]?.[k]) ? each[0]?.[k] : undefined);
  const [what, when] = [common("what"), common("when")];
  // What one of them has from rooming, all of them now have from rooming.
  const rooming = (["what", "when"] as const).filter((k) => common(k) && each.some((e) => e.rooming?.includes(k)));
  const all = { ...(what ? { what } : {}), ...(when ? { when } : {}), ...(rooming.length ? { rooming } : {}) };
  return { ...a, same, events: what || when ? { all } : {} };
}
export const setEvent = (a: DeskAnswers, scope: string, event: { what?: Cause; when?: Began }): DeskAnswers => ({
  ...a,
  events: { ...a.events, [scope]: { ...a.events[scope], ...event } },
});
export const setSeen = (a: DeskAnswers, seen: YesNo, at?: SeenAt, when?: Began): DeskAnswers => ({
  ...without(a, "seenAt", "seenWhen"),
  seen,
  ...(seen === "yes" && at ? { seenAt: at } : {}),
  ...(seen === "yes" && when ? { seenWhen: when } : {}),
});
export const setEstablished = (a: DeskAnswers, established: YesNo, provider?: string): DeskAnswers => ({
  ...without(a, "provider"),
  established,
  ...(established === "yes" && provider ? { provider } : {}),
});
export const setFlag = (a: DeskAnswers, flag: "followup" | "surgery", on: boolean): DeskAnswers =>
  on ? { ...a, [flag]: true } : without(a, flag);

export const NO_ANSWERS: DeskAnswers = { complaints: [], events: {} };
export const isBlank = (a: DeskAnswers) =>
  !a.complaints.length && !Object.keys(a.events).length && !a.seen && !a.established && !a.followup && !a.surgery;

// ---- One question at a time

export interface Draft {
  answers: DeskAnswers;
  passed: string[]; // steps left with Continue or Skip, answered or not
  at?: string; // a step that was gone back to
}
export const NEW_DRAFT: Draft = { answers: NO_ANSWERS, passed: [] };

export const TOPICS = [
  { id: "where", label: "Where does it hurt?" },
  { id: "what", label: "What happened?" },
  { id: "when", label: "When did it start?" },
  { id: "seen", label: "Already evaluated?" },
  { id: "established", label: "Established with one of our providers?" },
] as const;
export type Topic = (typeof TOPICS)[number]["id"];
export const topicOf = (step: string): Topic => (step === "same" ? "where" : (step.split(":")[0] as Topic));

export const stepsOf = (a: DeskAnswers): string[] => [
  "where",
  ...(a.complaints.length > 1 ? ["same"] : []),
  ...scopesOf(a).flatMap((s) => [`what:${s}`, `when:${s}`]),
  "seen",
  "established",
];
export function isDone({ answers: a, passed }: Draft, step: string): boolean {
  if (passed.includes(step)) return true;
  const [topic, scope] = step.split(":");
  if (scope) return Boolean(a.events[scope]?.[topic as "what" | "when"]);
  if (step === "same") return Boolean(a.same);
  // A yes has optional details, so it waits for Continue.
  if (step === "seen") return Boolean(a.seen) && (a.seen !== "yes" || Boolean(a.seenAt && a.seenWhen));
  if (step === "established") return Boolean(a.established) && a.established !== "yes";
  return false;
}
// The step on screen, or nothing once all of them were answered or passed.
export const stepNow = (d: Draft): string | undefined =>
  d.at && stepsOf(d.answers).includes(d.at) ? d.at : stepsOf(d.answers).find((s) => !isDone(d, s));

export const pass = (d: Draft, step: string): Draft => ({ answers: d.answers, passed: [...d.passed.filter((s) => s !== step), step] });
export function skip(d: Draft, step: string): Draft {
  const { answers: a } = d;
  const [topic, scope] = step.split(":");
  const answers = scope
    ? { ...a, events: { ...a.events, [scope]: without(a.events[scope] ?? {}, topic as "what" | "when") } }
    : step === "where"
      ? { ...without(a, "same"), complaints: [], events: {} }
      : step === "same"
        ? a.same === "no" ? { ...without(a, "same"), events: {} } : without(a, "same")
        : step === "seen"
          ? without(a, "seen", "seenAt", "seenWhen")
          : without(a, "established", "provider");
  return pass({ ...d, answers }, step);
}
// An answer. "stay" keeps the step open, because more can be said there.
export const answerStep = (d: Draft, step: string, answers: DeskAnswers, stay = false): Draft => {
  const passed = d.passed.filter((s) => s !== step && !(step === "where" && s === "same"));
  return { answers, passed, ...(stay ? { at: step } : {}) };
};

// ---- For qualified staff. Only repeats what was written. It never suggests how urgent it is.

export interface StaffItem {
  id: string;
  text: string;
}
export function staffItems(asks: string[], entry: DeskEntry | undefined): StaffItem[] {
  const items = asks.map((ask, i) => ({ id: `ask:${i}`, text: `Front desk noted: “${ask}”` }));
  if (!entry) return items;
  const { answers: a } = entry;
  if (a.surgery) items.push({ id: "surgery", text: "The patient says this is after a surgery." });
  for (const c of a.complaints.filter((c) => partOf(c).at.region === "other"))
    items.push({ id: `other:${c.part}`, text: `Outside the usual body parts: ${nameOf(c)}.` });
  for (const m of regionsIn(a.words ?? "")) {
    const named = a.complaints.some(({ part }) => {
      const { at, also = [] } = partOf({ part });
      if (at.region !== m.region) return false;
      return m.region !== "other" || also.includes(m.area!) || Boolean(at.area?.includes(m.area!.replace(/s$/, "")));
    });
    const what = m.area ?? ALL.find((p) => p.at.region === m.region)?.noun;
    if (!named && a.complaints.length) items.push({ id: `words:${what}`, text: `The written reason mentions “${what}”, which was not recorded as a complaint.` });
  }
  return items.filter((x, i) => items.findIndex((y) => y.id === x.id) === i);
}

// ---- Stored data is checked before it is used, as in store.ts

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isOneOf = (list: ReadonlyArray<{ id: string }>, x: unknown) => x === undefined || list.some((o) => o.id === x);
const isText = (x: unknown) => x === undefined || typeof x === "string";
const isTrue = (x: unknown) => x === undefined || x === true;

export function isAnswers(x: unknown): x is DeskAnswers {
  if (!isRecord(x) || !Array.isArray(x.complaints) || !isRecord(x.events)) return false;
  const ids = x.complaints.map((c) => (isRecord(c) ? c.id : undefined));
  const parts = x.complaints.map((c) => (isRecord(c) ? c.part : undefined));
  return (
    new Set(ids).size === ids.length &&
    new Set(parts).size === parts.length &&
    x.complaints.every(
      (c) =>
        isRecord(c) && typeof c.id === "string" && /^d\d+$/.test(c.id) && isTrue(c.added) &&
        ALL.some((p) => p.id === c.part && (c.side === undefined || (p.both && ["left", "right", "both", "unsure"].includes(c.side as string)))),
    ) &&
    Object.entries(x.events).every(
      ([id, e]) => (id === "all" || /^d\d+$/.test(id)) && isRecord(e) && isOneOf(CAUSES, e.what) && isOneOf(BEGAN, e.when) &&
        (e.rooming === undefined || (Array.isArray(e.rooming) && e.rooming.every((k) => k === "what" || k === "when"))),
    ) &&
    isOneOf(YES_NO, x.same) && isOneOf(YES_NO, x.seen) && isOneOf(YES_NO, x.established) &&
    isOneOf(SEEN_AT, x.seenAt) && isOneOf(SEEN_WHEN, x.seenWhen) &&
    isText(x.words) && isText(x.provider) && isTrue(x.followup) && isTrue(x.surgery)
  );
}
export const isCheck = (x: unknown): x is DeskCheck =>
  isRecord(x) &&
  ["checking", "verified", "discarded"].includes(x.state as string) &&
  isAnswers(x.answers) &&
  isRecord(x.marks) && Object.values(x.marks).every((m) => ["verified", "corrected", "asked"].includes(m as string)) &&
  isRecord(x.concerns) && Object.values(x.concerns).every((id) => typeof id === "string") &&
  (x.unused === undefined ||
    (Array.isArray(x.unused) &&
      x.unused.every((u) => isRecord(u) && [u.key, u.text, u.concernId, u.question].every((t) => typeof t === "string") && isTrue(u.done))));
export const isEntry = (x: unknown): x is DeskEntry =>
  isRecord(x) && isAnswers(x.answers) && typeof x.at === "string" && !Number.isNaN(Date.parse(x.at)) &&
  (x.readBack === undefined || ["patient", "parent", "other"].includes(x.readBack as string));
export const isDraft = (x: unknown): x is Draft =>
  isRecord(x) && isAnswers(x.answers) && Array.isArray(x.passed) && x.passed.every((s) => typeof s === "string") && isText(x.at);
