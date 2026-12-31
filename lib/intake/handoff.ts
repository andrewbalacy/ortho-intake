import { eventIsClear, factsOf, mainOf, nameOf, needsPlace, NO_ANSWERS, onIce, placeOf, scopesOf, seenIsClear, surgeryIsClear, type Fact } from "./desk";
import type { Answer, Began, Cause, DeskAnswers, DeskCheck, DeskEntry, Group, Mark, Place, Unused, Visit, When } from "./types";
import { addConcern, answerIn, concernOf, emptyVisit, hasAnswers, lacksSide, markSeparate, needsRelation, ownerOf, questionsIn, setAnswer, setPlace, share } from "./visit";
import { daysBefore } from "./when";
import { SIMULATED_TODAY } from "@/lib/simulation/today";

// From the front desk's pre-intake to the visit. Until someone verifies it with the patient,
// the pre-intake is a copy that rooming can correct, and none of it is an answer: it is in no
// question, no preview and no HPI. The front desk's own entry is never written to.

export const checkOf = (visit: Visit, entry: DeskEntry): DeskCheck =>
  visit.desk ?? { state: "checking", answers: entry.answers, marks: {}, concerns: {} };

export type Status = Mark | "unverified" | "open";
export interface CheckedFact extends Fact {
  status: Status;
  wrote?: string; // what the front desk had, where rooming corrected it
}
export function checkedFacts(check: DeskCheck, entry: DeskEntry): CheckedFact[] {
  const before = factsOf(entry.answers);
  return factsOf(check.answers).map((f) => {
    const status = f.open ? "open" : f.key.startsWith("added:") ? "asked" : (check.marks[f.key] ?? "unverified");
    const keys = /^(what|when):/.test(f.key) ? registered(entry.answers, check.answers, f.key).had : [f.key];
    const old = before.filter((b) => keys.includes(b.key) && !/: (unsure|not asked)$/.test(b.text)).map((b) => b.text).join(". ");
    const changed = status === "corrected" || (status === "open" && old && old !== f.text);
    return { ...f, status, ...(changed ? { wrote: old || "nothing about this" } : {}) };
  });
}

// What the front desk's entry has on the event of this line. Complaints are matched by their
// place, because rooming can remove one and give its number to another.
function registered(entry: DeskAnswers, a: DeskAnswers, key: string) {
  const [kind, scope] = key.split(":") as ["what" | "when", string];
  const value = a.events[scope]?.[kind];
  const inEntry = (id: string) => entry.complaints.find((c) => c.part === a.complaints.find((x) => x.id === id)?.part)?.id;
  const known = (x: string | undefined) => x !== undefined && x !== "unsure";
  const mains = mainOf(a).map((c) => inEntry(c.id));
  const kept = (scope === "all" ? mains : [inEntry(scope)]).filter((id) => id !== undefined);
  const together = scopesOf(entry)[0] === "all";
  // With none of its places left, any of the registered events may be the one it came from.
  const scopes = together ? (scope === "all" ? ["all"] : []) : kept.length || scope !== "all" ? kept : Object.keys(entry.events);
  const had = scopes.filter((s) => known(entry.events[s]?.[kind]));
  const says = (s: string) => entry.events[s]?.[kind] === value;
  return {
    had: had.map((s) => `${kind}:${s}`),
    // The front desk recorded exactly this, for every complaint that the line is now about.
    exact: scopes.length > 0 && scopes.every(says) && (together || (kept.length > 0 && (scope !== "all" || kept.length === mains.length))),
    // It recorded something else, or nothing, for a complaint that the line now covers.
    differs: !together && kept.length > 0 && !scopes.every(says),
  };
}

// In any order: a place that was removed and added again is not a correction.
const places = (a: DeskAnswers) => mainOf(a).map((c) => `${c.part} ${c.side}`).sort().join();

// Marks what was just chosen for an event as chosen in rooming.
function fromRooming(a: DeskAnswers, key: string): DeskAnswers {
  const [kind, scope] = key.split(":");
  const event = a.events[scope];
  if ((kind !== "what" && kind !== "when") || !event || event.rooming?.includes(kind)) return a;
  return { ...a, events: { ...a.events, [scope]: { ...event, rooming: [...(event.rooming ?? []), kind] } } };
}

// One line corrected, answered or confirmed. The others stay as they were.
export function correct(visit: Visit, entry: DeskEntry, key: string, change: DeskAnswers): Visit {
  const check = checkOf(visit, entry);
  const answers = fromRooming(change, key);
  const before = factsOf(entry.answers);
  const now = factsOf(answers);
  const marks: DeskCheck["marks"] = {};
  for (const [k, mark] of Object.entries(check.marks)) if (now.some((f) => f.key === k && !f.open)) marks[k] = mark;
  // Naming the side is about where it hurts, and so is adding or removing a complaint.
  const line = /^(side:|added:|places$)/.test(key) ? "where" : key;
  const fact = now.find((f) => f.key === line);
  // A complaint that rooming adds leaves the registered ones as they were.
  const touched = line !== "where" || JSON.stringify(mainOf(check.answers)) !== JSON.stringify(mainOf(answers));
  if (fact && !fact.open && touched) {
    const old = before.find((f) => f.key === line);
    const onlySides =
      line === "where" &&
      mainOf(answers).map((c) => c.part).join() === entry.answers.complaints.map((c) => c.part).join() &&
      mainOf(answers).every((c, i) => c.side === entry.answers.complaints[i].side || [undefined, "unsure"].includes(entry.answers.complaints[i].side));
    marks[line] = old && !old.open && (line === "where" ? places(entry.answers) === places(answers) : old.text === fact.text) ? "verified" : !old || old.open || onlySides ? "asked" : "corrected";
  }
  // Where each event came from is kept with it, so a line that was changed stays a changed line
  // while it is unclear, when complaints are joined, and when one of them is removed.
  for (const f of now.filter((x) => !x.open && /^(what|when):/.test(x.key))) {
    const { had, exact, differs } = registered(entry.answers, answers, f.key);
    const [kind, scope] = f.key.split(":") as ["what" | "when", string];
    if (!exact && (differs || answers.events[scope].rooming?.includes(kind))) marks[f.key] = had.length ? "corrected" : "asked";
    else if (marks[f.key] !== "verified") delete marks[f.key];
  }
  if (now.some((f) => f.key === "seen" && !f.open)) {
    const seen = (a: DeskAnswers) => [a.seen, a.seenAt, a.seenWhen].join();
    if (!entry.answers.seen || entry.answers.seen === "unsure") marks.seen = "asked";
    else if (seen(entry.answers) !== seen(answers)) marks.seen = "corrected";
    else if (marks.seen !== "verified") delete marks.seen;
  }
  return { ...visit, desk: { ...check, answers, marks } };
}

// ---- Verifying

const CAUSE: Partial<Record<Cause, string>> = {
  fall: "fall", twist: "twist", jam: "jammed", impact: "hit", lift: "lift", vehicle: "vehicle", other: "other-injury", none: "no-known-injury",
};
const whenOf = (began: Began): When | undefined =>
  ({
    today: { kind: "date", date: SIMULATED_TODAY } as const,
    yesterday: { kind: "date", date: daysBefore(SIMULATED_TODAY, 1) } as const,
    week: { kind: "span", span: "past-week" } as const,
    longer: { kind: "span", span: "over-week" } as const,
    chronic: { kind: "span", span: "long-term" } as const,
    unsure: undefined,
  })[began];

// The concern a registered place is already recorded as, if rooming began before this.
function recordedAs(visit: Visit, place: Place): string | undefined {
  // "Foot or ankle" without saying which may be either. Everywhere else the area is part of the place.
  const there = visit.concerns.filter((c) => c.region === place.region && (c.area === place.area || (c.region === "foot" && !c.area)));
  const exact = there.filter((c) => c.area === place.area);
  return (exact.find((c) => c.side === place.side) ?? there.find((c) => c.side === place.side) ?? there.find((c) => !c.side || !place.side))?.id;
}

// Every line that says something becomes an answer. What is open stays an open question, never
// a no, and an answer that rooming already has is not replaced.
export function verify(visit: Visit, entry: DeskEntry): Visit {
  const check = checkOf(visit, entry);
  const { answers: a } = check;
  if (needsPlace(a)) return visit;
  const facts = factsOf(a).filter((f) => !f.open);
  const marks = Object.fromEntries(facts.map((f) => [f.key, check.marks[f.key] ?? "verified"])) as DeskCheck["marks"];
  const concerns: Record<string, string> = {};
  let next = visit;

  for (const c of a.complaints) {
    const place = placeOf(c);
    const there = recordedAs(next, place);
    if (there) {
      concerns[c.id] = there;
      // Only a missing side is filled in. A narrower area would set aside what was answered
      // about the wider one.
      if (place.side && !concernOf(next, there)!.side) next = setPlace(next, there, { side: place.side });
    } else {
      const added = addConcern(next, place);
      next = added.visit;
      concerns[c.id] = added.id;
    }
  }

  // Rooming's own answer stays, and the registered line is listed for someone to look at.
  const unused: Unused[] = [];
  const keepOut = (key: string, concernId: string, question: string, text = facts.find((f) => f.key === key)?.text) => {
    if (marks[key] === "verified") delete marks[key];
    if (text && !unused.some((u) => u.key === key)) unused.push({ key, text: `registration says “${text}”`, concernId, question });
  };

  const main = [...new Set(mainOf(a).map((c) => concerns[c.id]))];
  // Asked of the later concerns about the first, as in rooming.
  const inOrder = next.concerns.filter((c) => main.includes(c.id)).map((c) => c.id);
  const [first] = inOrder;
  for (const id of inOrder.slice(1)) {
    const concern = concernOf(next, id)!;
    const main = concernOf(next, first)!;
    if (!needsRelation(next, concern)) {
      const together = ownerOf(next, concern, "event") === ownerOf(next, main, "event");
      if ((a.same === "yes" && !together) || (a.same === "no" && together)) keepOut("same", id, "mechanism");
      continue;
    }
    // Sharing would put one's answers in place of the other's, so with two it stays a question.
    const free = (group: Group) => !hasAnswers(next, concern, group) || !hasAnswers(next, main, group);
    const care = (a.seen === "yes" || a.seen === "no") && free("care");
    if (a.same === "yes" && free("event")) next = share(next, id, first, care ? ["event", "care"] : ["event"]);
    else if (a.same === "yes" && marks.same === "verified") delete marks.same;
    if (a.same === "no") next = markSeparate(next, id);
  }

  // Whether the visit now says what this line says.
  const put = (id: string, question: string, line: string, answer: Omit<Answer, "state" | "confirmed">): boolean => {
    const concern = concernOf(next, id)!;
    const q = questionsIn(next, concern).find((x) => x.id === question);
    const there = q && answerIn(next, concern, q);
    if (q && !there) {
      const denied = q.options.find((o) => o.id === answer.picks[0])?.none;
      const from = marks[line] === "verified" ? { confirmed: true as const } : {};
      next = setAnswer(next, id, q, { state: denied ? "denied" : "answered", ...answer, ...from });
      return true;
    }
    if (there && there.picks.join() === answer.picks.join() && JSON.stringify(there.when) === JSON.stringify(answer.when)) return true;
    keepOut(line, id, question === "details" ? "mechanism" : question);
    return false;
  };
  for (const scope of main.length && eventIsClear(a) ? scopesOf(a) : []) {
    const id = scope === "all" ? first : concerns[scope];
    const { what, when } = a.events[scope] ?? {};
    // After an operation the rooming question is whether anything happened since.
    const operated = a.surgery && surgeryIsClear(a) && (!what || what === "none" || what === "unsure");
    const cause = operated ? "after-surgery" : what && CAUSE[what];
    const agrees = !cause || put(id, "mechanism", operated ? "surgery" : `what:${scope}`, { picks: [cause] });
    if (agrees && cause === "fall" && scope === "all" && onIce(a)) put(id, "details", `what:${scope}`, { picks: ["on-ice"] });
    const time = when && whenOf(when);
    if (!time) continue;
    // The front desk asks when an injury happened, and otherwise when it started. Something
    // long-term is a start either way.
    const injury =
      cause && !["after-surgery", "no-known-injury"].includes(cause) && when !== "chronic" &&
      questionsIn(next, concernOf(next, id)!).some((q) => q.id === "injury-date");
    // The time of a fall is not the time of the twist that rooming recorded.
    if (agrees) put(id, injury ? "injury-date" : "onset", `when:${scope}`, { picks: [], when: time });
    else keepOut(`when:${scope}`, id, "mechanism");
  }
  if (first && !surgeryIsClear(a)) keepOut("surgery", first, "mechanism", "Concern after a surgery, for which problem not recorded");
  if (a.seen === "no") for (const id of main) put(id, "seen", "seen", { picks: ["not-seen"] });
  if (a.seen === "yes" && seenIsClear(a) && first) {
    const at = { "urgent-care": "urgent-care", emergency: "emergency", clinic: "other-clinic" }[a.seenAt!] ?? "seen-somewhere";
    const time = a.seenWhen && whenOf(a.seenWhen);
    if (put(first, "seen", "seen", { picks: [at] }) && time) put(first, "seen-date", "seen", { picks: [], when: time });
  }
  return { ...next, desk: { ...check, state: "verified", marks, concerns, unused: unused.length ? unused : undefined } };
}
// Someone has looked at a line that was left out, whatever they decided.
export const settleUnused = (visit: Visit, key: string): Visit =>
  visit.desk?.unused
    ? { ...visit, desk: { ...visit.desk, unused: visit.desk.unused.map((u) => (u.key === key ? { ...u, done: true as const } : u)) } }
    : visit;

// Starts from nothing. The front desk's entry stays as it is, for reading only.
export const discard = (visit: Visit): Visit => ({
  ...emptyVisit(visit.patientId),
  desk: { state: "discarded", answers: NO_ANSWERS, marks: {}, concerns: {} },
});

// ---- What is left after verifying, read from the visit as it is now

export interface Left {
  key: string;
  text: string;
  concernId?: string; // where the question is. Without one it is answered in the summary
  question?: string;
  unused?: true;
}
export function leftOpen(visit: Visit): Left[] {
  const check = visit.desk;
  if (check?.state !== "verified") return [];
  const { answers: a, concerns } = check;
  const left: Left[] = [];
  const at = (complaint: string) => concernOf(visit, concerns[complaint] ?? "");
  const main = mainOf(a).map((c) => at(c.id)).filter((c) => c !== undefined);
  const several = main.length > 1;
  const about = (id: string) => (several ? `, ${nameOf(a.complaints.find((c) => c.id === id)!)}` : "");
  for (const c of a.complaints) {
    const concern = at(c.id);
    if (concern && lacksSide(concern)) left.push({ key: `side:${c.id}`, text: `which side${about(c.id)}`, concernId: concern.id });
  }
  const related = main.find((c) => needsRelation(visit, c));
  if (related) left.push({ key: "same", text: "whether they are related", concernId: related.id, question: "mechanism" });
  const has = (c: (typeof main)[number], id: string) => {
    const q = questionsIn(visit, c).find((x) => x.id === id);
    return Boolean(q && answerIn(visit, c, q));
  };
  for (const scope of scopesOf(a)) {
    // While it is not known whose event it was, each of them still has the question.
    const concern = scope !== "all" ? at(scope) : eventIsClear(a) ? main[0] : (main.find((c) => !has(c, "mechanism")) ?? main[0]);
    if (!concern) continue;
    const of = scope === "all" ? "" : about(scope);
    if (!has(concern, "mechanism")) left.push({ key: `what:${scope}`, text: `what happened${of}`, concernId: concern.id, question: "mechanism" });
    if (!has(concern, "injury-date") && !has(concern, "onset")) {
      const injury = questionsIn(visit, concern).some((q) => q.id === "injury-date");
      left.push({ key: `when:${scope}`, text: `when it ${injury ? "happened" : "started"}${of}`, concernId: concern.id, question: injury ? "injury-date" : "onset" });
    }
  }
  const unseen = main.find((c) => !has(c, "seen"));
  if (unseen) left.push({ key: "seen", text: "previous evaluation", concernId: unseen.id, question: "seen" });
  for (const u of check.unused ?? []) if (!u.done && concernOf(visit, u.concernId)) left.push({ ...u, unused: true });
  if (!a.established || a.established === "unsure") left.push({ key: "established", text: "established provider" });
  return left;
}
