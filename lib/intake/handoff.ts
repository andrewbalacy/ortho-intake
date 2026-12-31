import { factsOf, mainOf, nameOf, NO_ANSWERS, onIce, placeOf, scopesOf, seenIsClear, type Fact } from "./desk";
import type { Answer, Began, Cause, DeskAnswers, DeskCheck, DeskEntry, Mark, Place, Visit, When } from "./types";
import { addConcern, answerIn, concernOf, emptyVisit, lacksSide, markSeparate, needsRelation, questionsIn, setAnswer, setPlace, share } from "./visit";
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
    return { ...f, status, ...(status === "corrected" ? { wrote: before.find((b) => b.key === f.key)?.text ?? "nothing about this" } : {}) };
  });
}

// One line corrected, answered or confirmed. The others stay as they were.
export function correct(visit: Visit, entry: DeskEntry, key: string, answers: DeskAnswers): Visit {
  const check = checkOf(visit, entry);
  const before = factsOf(entry.answers);
  const now = factsOf(answers);
  const marks: DeskCheck["marks"] = {};
  for (const [k, mark] of Object.entries(check.marks)) if (now.some((f) => f.key === k && !f.open)) marks[k] = mark;
  // Naming the side is about where it hurts, and so is adding or removing a complaint.
  const line = key.startsWith("side:") ? "where" : key;
  const fact = now.find((f) => f.key === line);
  if (fact && !fact.open) {
    const old = before.find((f) => f.key === line);
    const onlySides =
      line === "where" &&
      mainOf(answers).map((c) => c.part).join() === entry.answers.complaints.map((c) => c.part).join() &&
      mainOf(answers).every((c, i) => c.side === entry.answers.complaints[i].side || [undefined, "unsure"].includes(entry.answers.complaints[i].side));
    marks[line] = old && !old.open && old.text === fact.text ? "verified" : !old || old.open || onlySides ? "asked" : "corrected";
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
  const there = visit.concerns.filter((c) => c.region === place.region && c.area === place.area);
  return (there.find((c) => c.side === place.side) ?? there.find((c) => !c.side || !place.side))?.id;
}

// Every line that says something becomes an answer. What is open stays an open question, never
// a no, and an answer that rooming already has is not replaced.
export function verify(visit: Visit, entry: DeskEntry): Visit {
  const check = checkOf(visit, entry);
  const { answers: a } = check;
  const facts = factsOf(a).filter((f) => !f.open);
  const marks = Object.fromEntries(facts.map((f) => [f.key, check.marks[f.key] ?? "verified"])) as DeskCheck["marks"];
  const concerns: Record<string, string> = {};
  let next = visit;

  for (const c of a.complaints) {
    const place = placeOf(c);
    const there = recordedAs(next, place);
    if (there) {
      concerns[c.id] = there;
      if (place.side && !concernOf(next, there)!.side) next = setPlace(next, there, { side: place.side });
    } else {
      const added = addConcern(next, place);
      next = added.visit;
      concerns[c.id] = added.id;
    }
  }

  const main = [...new Set(mainOf(a).map((c) => concerns[c.id]))];
  // Asked of the later concerns about the first, as in rooming.
  const inOrder = next.concerns.filter((c) => main.includes(c.id)).map((c) => c.id);
  const [first] = inOrder;
  for (const id of inOrder.slice(1)) {
    if (!needsRelation(next, concernOf(next, id)!)) continue;
    if (a.same === "yes") next = share(next, id, first, a.seen === "yes" || a.seen === "no" ? ["event", "care"] : ["event"]);
    if (a.same === "no") next = markSeparate(next, id);
  }

  const put = (id: string, question: string, line: string, answer: Omit<Answer, "state" | "confirmed">) => {
    const concern = concernOf(next, id)!;
    const q = questionsIn(next, concern).find((x) => x.id === question);
    if (!q || answerIn(next, concern, q)) return;
    const denied = q.options.find((o) => o.id === answer.picks[0])?.none;
    const from = marks[line] === "verified" ? { confirmed: true as const } : {};
    next = setAnswer(next, id, q, { state: denied ? "denied" : "answered", ...answer, ...from });
  };
  for (const scope of main.length ? scopesOf(a) : []) {
    const id = scope === "all" ? first : concerns[scope];
    const { what, when } = a.events[scope] ?? {};
    // After an operation the rooming question is whether anything happened since.
    const cause = a.surgery && (!what || what === "none" || what === "unsure") ? "after-surgery" : what && CAUSE[what];
    if (cause) put(id, "mechanism", cause === "after-surgery" ? "surgery" : `what:${scope}`, { picks: [cause] });
    if (cause === "fall" && scope === "all" && onIce(a)) put(id, "details", `what:${scope}`, { picks: ["on-ice"] });
    const time = when && whenOf(when);
    if (time) {
      // The front desk asks when an injury happened, and otherwise when it started. Something
      // long-term is a start either way.
      const injury = when !== "chronic" && questionsIn(next, concernOf(next, id)!).some((q) => q.id === "injury-date");
      put(id, injury ? "injury-date" : "onset", `when:${scope}`, { picks: [], when: time });
    }
  }
  if (a.seen === "no") for (const id of a.same === "yes" ? [first] : main) if (id) put(id, "seen", "seen", { picks: ["not-seen"] });
  if (a.seen === "yes" && seenIsClear(a) && first) {
    put(first, "seen", "seen", { picks: [{ "urgent-care": "urgent-care", emergency: "emergency", clinic: "other-clinic" }[a.seenAt!] ?? "seen-somewhere"] });
    const time = a.seenWhen && whenOf(a.seenWhen);
    if (time) put(first, "seen-date", "seen", { picks: [], when: time });
  }
  return { ...next, desk: { ...check, state: "verified", marks, concerns } };
}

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
    const concern = scope === "all" ? main[0] : at(scope);
    if (!concern) continue;
    const of = scope === "all" ? "" : about(scope);
    if (!has(concern, "mechanism")) left.push({ key: `what:${scope}`, text: `what happened${of}`, concernId: concern.id, question: "mechanism" });
    if (!has(concern, "injury-date") && !has(concern, "onset")) {
      const injury = questionsIn(visit, concern).some((q) => q.id === "injury-date");
      left.push({ key: `when:${scope}`, text: `when it ${injury ? "happened" : "started"}${of}`, concernId: concern.id, question: injury ? "injury-date" : "onset" });
    }
  }
  const unseen = main.find((c) => !has(c, "seen"));
  if (unseen && (!has(main[0], "seen") || a.same === "no")) left.push({ key: "seen", text: "previous evaluation", concernId: unseen.id, question: "seen" });
  if (!a.established || a.established === "unsure") left.push({ key: "established", text: "established provider" });
  return left;
}
