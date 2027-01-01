import { clashesIn, correctSide, marksFor, sidesOf, type Clash } from "./body/markers";
import { MECHANISMS, optionOf, placeOf, questionsFor, titleOf, type Option, type Question } from "./questions";
import { regionOf } from "./regions";
import type { Answer, Concern, Group, Place, Side, Visit, When } from "./types";

// Every change to a visit, as functions that return a new one. Quick Capture, Guided Capture
// and shorthand all go through these, so they cannot store the same thing in two ways.

export const emptyVisit = (patientId: string): Visit => ({
  version: 1,
  patientId,
  concerns: [],
  next: 1,
});

export const concernOf = (visit: Visit, id: string): Concern | undefined =>
  visit.concerns.find((c) => c.id === id);

const edit = (visit: Visit, id: string, change: (c: Concern) => Concern): Visit => ({
  ...visit,
  concerns: visit.concerns.map((c) => (c.id === id ? change(c) : c)),
});

function without<T extends object>(from: T, key: string): T {
  const rest = { ...from };
  delete rest[key as keyof T];
  return rest;
}

// ---- Reading

// The concern that holds the answers to a group of questions.
export function ownerOf(visit: Visit, concern: Concern, group: Group | undefined): Concern {
  const from = group && concern.shared[group];
  return (from && concernOf(visit, from)) || concern;
}

export function asked(visit: Visit, concern: Concern) {
  return {
    concern,
    answer: (id: string) => {
      const group = GROUP_OF[id];
      return inEffect(ownerOf(visit, concern, group), id);
    },
  };
}
const GROUP_OF: Record<string, Group> = {
  mechanism: "event",
  details: "event",
  "since-surgery": "event",
  "injury-date": "event",
  treatments: "care",
  response: "care",
  seen: "care",
  "seen-date": "care",
  records: "care",
  told: "care",
};

export const questionsIn = (visit: Visit, concern: Concern): Question[] =>
  questionsFor(asked(visit, concern));

export const answerIn = (visit: Visit, concern: Concern, q: Pick<Question, "id" | "group">) =>
  inEffect(ownerOf(visit, concern, q.group), q.id);

// "Denies surgery on the left knee" says nothing about the right one. If the place of a
// concern is corrected, such an answer is set aside and the question is open again.
const PLACED: Record<string, "place" | "region"> = {
  prior: "place",
  surgery: "place",
  "surgery-date": "place",
  imaging: "place",
  spots: "region",
};
function inEffect(concern: Concern, id: string): Answer | undefined {
  const answer = concern.answers[id];
  // A response counts while one of the treatments it is about is still recorded.
  const tried = id === "response" && answer?.each && concern.answers.treatments?.picks;
  if (tried && tried.length && !tried.some((t) => answer.each![t])) return undefined;
  // "Tripped" belongs to a fall. It does not carry over when the mechanism is corrected.
  if (id === "details" && answer?.picks.length) {
    const offered = MECHANISMS.find((m) => concern.answers.mechanism?.picks.includes(m.id))?.details ?? [];
    if (!answer.picks.every((p) => offered.some((o) => o.id === p))) return undefined;
  }
  const at = answer?.place;
  if (!at) return answer;
  const same = at.region === concern.region && (PLACED[id] === "region" || (at.side === concern.side && at.area === concern.area));
  return same ? answer : undefined;
}
const placeIn = ({ region, side, area }: Concern): Place => ({ region, ...(side ? { side } : {}), ...(area ? { area } : {}) });

// Questions a person would expect an answer to. Optional follow-ups are never counted.
export const openQuestions = (visit: Visit, concern: Concern): Question[] =>
  questionsIn(visit, concern).filter((q) => !q.optional && !isAnswered(visit, concern, q));
// With a choice, or by pointing at the body map.
export const isAnswered = (visit: Visit, concern: Concern, q: Pick<Question, "id" | "group">): boolean =>
  Boolean(answerIn(visit, concern, q)) || marksFor(concern, q.id).length > 0;

// What was said about a limb as a whole, for any concern. A knee and a low back can both ask about
// the legs, and there is only one left leg.
export interface LimbReport {
  concern: string;
  question: "travels" | "sensation";
  option?: string; // undefined if it was marked on the body map
  denied: boolean;
  limb: string;
  sides: string[];
}
export function limbReports(visit: Visit): LimbReport[] {
  return visit.concerns.flatMap((c) =>
    questionsIn(visit, c).flatMap((q): LimbReport[] => {
      const question = (["travels", "sensation"] as const).find((id) => id === q.id);
      if (!question) return [];
      const answer = answerIn(visit, c, q);
      const [, none, side, limb] = (["answered", "denied"].includes(answer?.state ?? "") && answer?.picks[0]?.match(/^(none-)?(left|right|both|either)-(.+)$/)) || [];
      const limbSides = (x: string) => (x === "left" || x === "right" ? [x] : ["left", "right"]);
      const marked = new Set(marksFor(c, question).flatMap((m) => sidesOf(m, question)));
      const own = regionOf(c.region).limb;
      return [
        ...(side ? [{ concern: c.id, question, option: answer!.picks[0], denied: Boolean(none), limb: limb.replace("feet", "foot").replace(/s$/, ""), sides: limbSides(side) }] : []),
        ...(own ? [...marked].filter((x) => x !== undefined).map((x) => ({ concern: c.id, question, denied: false, limb: own, sides: [x] })) : []),
      ];
    }),
  );
}
const LIMB_MATTER = { travels: "pain going down", sensation: "numbness or tingling in" };

// Where the buttons and the body map cannot both be right, or the answers for two concerns.
export const conflictsIn = (visit: Visit, concern: Concern): Clash[] => {
  const questions = questionsIn(visit, concern);
  const found = clashesIn(concern, (id) => {
    const q = questions.find((x) => x.id === id);
    return q && answerIn(visit, concern, q);
  });
  const reports = limbReports(visit);
  for (const no of reports.filter((r) => r.denied && r.concern === concern.id)) {
    const yes = reports.find((r) => !r.denied && r.concern !== concern.id && r.question === no.question && r.limb === no.limb && r.sides.some((s) => no.sides.includes(s)));
    if (!yes) continue;
    // Only the side that both are about, so that the message widens neither of them.
    const both = yes.sides.filter((s) => no.sides.includes(s));
    const where = both.length > 1 ? `either ${no.limb}` : `the ${both[0]} ${no.limb}`;
    found.push({ question: no.question, denial: true, text: `The answers here say no ${LIMB_MATTER[no.question]} ${where}, but it is recorded for ${placeOf(concernOf(visit, yes.concern)!)}.` });
  }
  return found;
};

// Recorded, but no longer in effect: the question stopped applying, or another concern's
// answers now count. Kept, and listed in the preview, because someone did collect it.
export function setAside(visit: Visit, concern: Concern): Array<{ id: string; answer: Answer }> {
  const live = new Set(
    questionsIn(visit, concern)
      .filter((q) => ownerOf(visit, concern, q.group).id === concern.id)
      .map((q) => q.id),
  );
  return [
    ...Object.entries(concern.answers)
      .filter(([id]) => !live.has(id) || !inEffect(concern, id))
      .map(([id, answer]) => ({ id, answer })),
    ...(concern.kept ?? []),
  ];
}

// ---- Concerns

export function addConcern(
  visit: Visit,
  concern: { region: string; side?: Side; area?: string },
): { visit: Visit; id: string } {
  const id = `c${visit.next}`;
  return {
    id,
    visit: {
      ...visit,
      next: visit.next + 1,
      primary: visit.primary ?? id,
      concerns: [...visit.concerns, { ...concern, id, answers: {}, shared: {}, notes: [] }],
    },
  };
}

// One press confirms what the front desk wrote: the body parts, and what happened to the first.
// Whether the others came from the same event is still asked.
export function confirmReason(
  visit: Visit,
  places: Array<{ region: string; side?: Side; area?: string }>,
  event: Array<{ question: string; option: string }>,
): { visit: Visit; id: string } {
  let next = visit;
  const ids = places.map((place) => {
    const added = addConcern(next, place);
    next = added.visit;
    return added.id;
  });
  for (const { question, option } of event) {
    const q = questionsIn(next, concernOf(next, ids[0])!).find((x) => x.id === question)!;
    const answer = choose(q, answerIn(next, concernOf(next, ids[0])!, q), option)!;
    next = setAnswer(next, ids[0], q, { ...answer, confirmed: true });
  }
  return { visit: next, id: ids[0] };
}

export const setPlace = (
  visit: Visit,
  id: string,
  place: Partial<Pick<Concern, "region" | "side" | "area">>,
): Visit =>
  edit(visit, id, (c) => {
    // Naming the side for the first time completes the place. It does not correct it.
    const completes = !c.side && place.side && (place.region ?? c.region) === c.region && !c.area === !(place.area ?? c.area);
    const markers = correctSide(c.markers, c.side, "side" in place ? place.side : c.side);
    const next = { ...c, ...place, ...(markers ? { markers } : {}) };
    // What was asked again was asked about the old place.
    if (!completes) return without(next, "checked");
    const answers = Object.fromEntries(
      Object.entries(c.answers).map(([k, a]) => [k, a.place && !a.place.side && a.place.region === c.region ? { ...a, place: placeIn(next) } : a]),
    );
    return { ...next, answers };
  });

export const setPrimary = (visit: Visit, id: string): Visit => ({ ...visit, primary: id });

// Answers other concerns share with this one stay with them: the first of them holds them now.
function handOver(visit: Visit, gone: Concern): Concern[] {
  let rest = visit.concerns.filter((c) => c.id !== gone.id);
  for (const group of ["event", "care"] as const) {
    const heir = rest.find((c) => c.shared[group] === gone.id);
    if (!heir) continue;
    const inherited = pick(gone.answers, group);
    rest = rest.map((from) => {
      if (from.shared[group] !== gone.id) return from;
      // Whoever said it first, it is held here now and is not given back again.
      const gave = from.gave?.filter((g) => g !== group);
      const c = from.gave ? { ...without(from, "gave"), ...(gave?.length ? { gave } : {}) } : from;
      if (c.id !== heir.id) return { ...c, shared: { ...c.shared, [group]: heir.id } };
      const shared = without(c.shared, group);
      const own = Object.entries(pick(c.answers, group)).map(([id, answer]) => ({ id, answer }));
      return {
        ...c,
        shared,
        answers: { ...omit(c.answers, group), ...inherited },
        ...(own.length ? { kept: [...(c.kept ?? []), ...own] } : {}),
      };
    });
  }
  // Whoever was still to be asked how it is related stays behind the others, where that is asked.
  // Relating a concern to the one that goes was also the answer about the others, so it is not
  // asked again.
  const waits = (c: Concern) => needsRelation(visit, concernOf(visit, c.id)!);
  const concerns = [...rest.filter((c) => !waits(c)), ...rest.filter(waits)];
  return concerns.map((c) => (!waits(c) && needsRelation({ ...visit, concerns }, c) ? { ...c, settled: true } : c));
}

// Answers that another concern now holds are still the same answers, so wording of the HPI that
// was based on them is not out of date.
function follow(visit: Visit, group: Group, from: string, to: string): Visit {
  if (!visit.hpi) return visit;
  const rename = (key: string) => {
    const [concern, question] = key.split(":");
    return concern === from && GROUP_OF[question] === group ? `${to}:${question}` : key;
  };
  const traces = visit.hpi.from.map((trace) => {
    const at = trace.indexOf("|");
    return trace.slice(0, at).split(" ").map(rename).join(" ") + trace.slice(at);
  });
  return { ...visit, hpi: { ...visit.hpi, from: traces } };
}

export function removeConcern(visit: Visit, id: string): Visit {
  const gone = concernOf(visit, id);
  if (!gone) return visit;
  const rest = handOver(visit, gone);
  const kept = (["event", "care"] as const).reduce((v, g) => {
    const heir = visit.concerns.find((c) => c.shared[g] === id);
    return heir ? follow(v, g, id, heir.id) : v;
  }, visit);
  return {
    ...(rest.length ? kept : without(visit, "hpi")),
    concerns: rest,
    primary: visit.primary === id ? rest[0]?.id : visit.primary,
  };
}

// Starts one concern over. Its place stays, and so does all that the others count on. It goes
// last in the list, so that it is the one asked how it is related, and not the others. Staff
// wording of the HPI goes too, because it may repeat what was just cleared.
export function resetConcern(visit: Visit, id: string): Visit {
  const old = concernOf(visit, id);
  if (!old) return visit;
  const { region, side, area } = old;
  const fresh: Concern = { id, region, ...(side ? { side } : {}), ...(area ? { area } : {}), answers: {}, shared: {}, notes: [] };
  return { ...without(visit, "hpi"), concerns: [...handOver(visit, old), fresh] };
}

// What a reset would clear, for saying so beforehand.
export function countOf(visit: Visit, concerns: Concern[] = visit.concerns) {
  return {
    answers: concerns.reduce((n, c) => n + Object.keys(c.answers).length + (c.kept?.length ?? 0), 0),
    notes: concerns.reduce((n, c) => n + c.notes.length, 0),
    markers: concerns.reduce((n, c) => n + (c.markers?.length ?? 0), 0),
  };
}
// The concerns that keep answers this one holds for them.
export const countingOn = (visit: Visit, id: string): Concern[] =>
  visit.concerns.filter((c) => c.shared.event === id || c.shared.care === id);

const pick = (answers: Concern["answers"], group: Group) =>
  Object.fromEntries(Object.entries(answers).filter(([id]) => GROUP_OF[id] === group));
const omit = (answers: Concern["answers"], group: Group) =>
  Object.fromEntries(Object.entries(answers).filter(([id]) => GROUP_OF[id] !== group));

export const hasAnswers = (visit: Visit, concern: Concern, group: Group): boolean =>
  Object.keys(pick(ownerOf(visit, concern, group).answers, group)).length > 0;

// ---- Sharing. Only ever the result of someone saying that two concerns are related.

export function share(visit: Visit, id: string, withId: string, groups: Group[]): Visit {
  const other = concernOf(visit, withId);
  if (!other || id === withId) return visit;
  const shared = Object.fromEntries(
    groups.map((g) => [g, ownerOf(visit, other, g).id]).filter(([, owner]) => owner !== id),
  );
  // Whatever pointed at this concern now follows it to the new owner, so no answer is
  // reached through a chain.
  // If only this concern says what happened, the one it is linked to now holds that.
  const giver = concernOf(visit, id)!;
  const gifts = groups.filter((g) => {
    const owner = shared[g] && concernOf(visit, shared[g]);
    return owner && !giver.shared[g] && !Object.keys(pick(owner.answers, g)).length && Object.keys(pick(giver.answers, g)).length;
  });
  return {
    ...gifts.reduce((v, g) => follow(v, g, id, shared[g]), visit),
    concerns: visit.concerns.map((from) => {
      const receives = gifts.filter((g) => shared[g] === from.id);
      const c =
        from.id === id
          ? { ...from, answers: gifts.reduce((a, g) => omit(a, g), from.answers), ...(gifts.length ? { gave: [...(from.gave ?? []), ...gifts] } : {}) }
          : receives.length
            ? { ...from, answers: receives.reduce((a, g) => ({ ...a, ...pick(giver.answers, g) }), from.answers) }
            : from;
      if (c.id === id) return { ...c, separate: undefined, shared: { ...c.shared, ...shared } };
      const moved = groups.filter((g) => c.shared[g] === id && shared[g]);
      return moved.length
        ? { ...c, shared: { ...c.shared, ...Object.fromEntries(moved.map((g) => [g, shared[g]])) } }
        : c;
    }),
  };
}

export const markSeparate = (visit: Visit, id: string): Visit =>
  edit(
    (concernOf(visit, id)?.gave ?? []).reduce((v, g) => unshare(v, id, g), visit),
    id,
    (c) => ({ ...c, separate: true, shared: {} }),
  );

// Stops sharing one group. What the concern had of its own is in effect again. If it had
// nothing, the shared answers stay as a starting point that can now differ.
export function unshare(visit: Visit, id: string, group: Group): Visit {
  const concern = concernOf(visit, id);
  if (!concern?.shared[group]) return visit;
  const owner = ownerOf(visit, concern, group);
  const held = pick(owner.answers, group);
  // What was first said about this concern goes back to it, unless others count on it too.
  const alone = !visit.concerns.some((c) => c.id !== id && c.shared[group] === owner.id);
  const returned = concern.gave?.includes(group) && alone;
  const next = returned ? edit(visit, owner.id, (c) => ({ ...c, answers: omit(c.answers, group) })) : visit;
  return edit(next, id, (c) => {
    const shared = without(c.shared, group);
    const own = pick(c.answers, group);
    const gave = c.gave?.filter((g) => g !== group);
    return { ...c, shared, ...(c.gave ? { gave } : {}), answers: { ...omit(c.answers, group), ...(Object.keys(own).length ? own : held) } };
  });
}

// ---- Answers

export function setAnswer(
  visit: Visit,
  concernId: string,
  q: Pick<Question, "id" | "group">,
  answer: Answer | undefined,
): Visit {
  const concern = concernOf(visit, concernId);
  if (!concern) return visit;
  return edit(visit, ownerOf(visit, concern, q.group).id, (c) => {
    const answers = without(c.answers, q.id);
    if (answer) answers[q.id] = PLACED[q.id] ? { ...answer, place: placeIn(c) } : answer;
    // An answer set aside is not lost when the question is answered again.
    const old = c.answers[q.id];
    const kept = old && answer && !inEffect(c, q.id) ? [...(c.kept ?? []), { id: q.id, answer: old }] : c.kept;
    // The response belongs to the treatments it was given for, whatever is added or taken back.
    const before = c.answers.treatments?.picks ?? [];
    const response = c.answers.response;
    const picks = answer?.picks ?? [];
    if (q.id === "treatments" && response?.picks.length && before.length && (!picks.length || picks.some((p) => !before.includes(p))))
      answers.response = {
        ...response,
        picks: [],
        each: Object.fromEntries(before.map((t) => [t, response.picks[0]])),
      };
    const said = (a: Answer | undefined) => JSON.stringify([a?.state, a?.picks, a?.denied]);
    const checked = said(old) === said(answer) ? c.checked : c.checked && without(c.checked, q.id);
    return { ...without(c, "checked"), answers, ...(kept ? { kept } : {}), ...(checked && Object.keys(checked).length ? { checked } : {}) };
  });
}

// The same response for some treatments. It stays one answer while it is true of them all.
export function respond(current: Answer | undefined, all: string[], about: string[], response: string): Answer {
  const each = {
    ...(current?.each ?? (current?.picks.length ? Object.fromEntries(all.map((t) => [t, current.picks[0]])) : {})),
    ...Object.fromEntries(about.map((t) => [t, response])),
  };
  const one = all.every((t) => each[t] === response);
  return { state: "answered", picks: one ? [response] : [], ...(one ? {} : { each }), ...(current?.words ? { words: current.words } : {}) };
}

const isEmpty = (a: Answer) =>
  a.state === "answered" && !a.picks.length && !a.denied?.length && !a.when && !a.words && !Object.keys(a.each ?? {}).length;

const tidy = (a: Answer): Answer | undefined => {
  const { denied, words, each, ...rest } = a;
  const next: Answer = {
    ...rest,
    ...(denied?.length ? { denied } : {}),
    ...(words ? { words } : {}),
    ...(each && Object.keys(each).length ? { each } : {}),
  };
  return isEmpty(next) ? undefined : next;
};

// One press on an option: chosen, or taken back if it was chosen already. Options that
// cannot stand together replace each other. "deny" records a no to that option alone.
export function choose(
  q: Question,
  current: Answer | undefined,
  id: string,
  { deny = false, toggle = true }: { deny?: boolean; toggle?: boolean } = {},
): Answer | undefined {
  const option = optionOf(q, id);
  const words = current?.words;
  const picks = current?.picks ?? [];
  const denied = current?.denied ?? [];
  const others = (list: string[]) => list.filter((x) => x !== id);

  if (deny) {
    const on = denied.includes(id) && toggle;
    return tidy({
      state: "answered",
      picks: others(picks).filter((p) => !optionOf(q, p).none),
      denied: on ? others(denied) : [...others(denied), id],
      words,
    });
  }
  if (picks.includes(id)) {
    if (!toggle) return current;
    return tidy({ state: "answered", picks: others(picks), denied, words, each: current?.each });
  }
  const alone = q.kind === "one" || option.none || option.only;
  const kept = alone ? [] : picks.filter((p) => !optionOf(q, p).none && !optionOf(q, p).only);
  return tidy({
    state: option.none ? "denied" : "answered",
    picks: [...kept, id],
    denied: option.none ? [] : others(denied),
    words,
  });
}

// A response of its own for one treatment. One given for all of them so far still counts for
// the others, because that is what was said about them.
export function chooseEach(current: Answer | undefined, all: string[], id: string, response: string): Answer | undefined {
  const before =
    current?.each ?? Object.fromEntries(current?.picks.length ? all.map((t) => [t, current.picks[0]]) : []);
  const each = { ...before };
  if (each[id] === response) delete each[id];
  else each[id] = response;
  return tidy({ state: "answered", picks: [], words: current?.words, each });
}

// "Unsure" and "declined" replace what was chosen, and keep the patient's words.
export const setState = (
  current: Answer | undefined,
  state: "unsure" | "declined",
): Answer | undefined =>
  current?.state === state
    ? tidy({ state: "answered", picks: [], words: current.words })
    : { state, picks: [], ...(current?.words ? { words: current.words } : {}) };

export const setWhen = (current: Answer | undefined, when: When | undefined) =>
  tidy({ state: "answered", picks: [], when, words: current?.words });

export function setWords(current: Answer | undefined, words: string): Answer | undefined {
  return tidy({ ...(current ?? { state: "answered", picks: [] }), words: words.trim() ? words : undefined });
}

// ---- Notes

export function addNote(visit: Visit, concernId: string, text: string): Visit {
  return edit({ ...visit, next: visit.next + 1 }, concernId, (c) => ({
    ...c,
    notes: [...c.notes, { id: visit.next, text }],
  }));
}
export const removeNote = (visit: Visit, concernId: string, noteId: number): Visit =>
  edit(visit, concernId, (c) => ({ ...c, notes: c.notes.filter((n) => n.id !== noteId) }));

// ---- Questions about how a concern relates to the ones before it

export interface Related {
  id: string;
  title: string; // the concerns that share this event already
  event?: Option; // what is known to have caused it
  care: boolean; // whether it has treatments or an outside visit to share
}

// One entry for each separate event so far, so that two concerns from one fall are one choice.
export function relatedTo(visit: Visit, concern: Concern): Related[] {
  const before = visit.concerns.slice(0, visit.concerns.indexOf(concern));
  const events = new Map<string, Concern[]>();
  for (const c of before) {
    const owner = ownerOf(visit, c, "event").id;
    if (owner === concern.id) continue;
    events.set(owner, [...(events.get(owner) ?? []), c]);
  }
  return [...events].map(([id, members]) => {
    const owner = concernOf(visit, id)!;
    const mechanism = questionsIn(visit, owner).find((q) => q.id === "mechanism")!;
    const picked = answerIn(visit, owner, mechanism)?.picks[0];
    const care = ownerOf(visit, owner, "care").answers;
    return {
      id,
      title: members.map(titleOf).join(" and "),
      event: picked ? optionOf(mechanism, picked) : undefined,
      care: Boolean(care.treatments || care.seen),
    };
  });
}

// Whether someone still has to say if this concern is related to an earlier one.
export const needsRelation = (visit: Visit, concern: Concern): boolean =>
  !concern.separate && !concern.settled && !concern.shared.event && relatedTo(visit, concern).length > 0;

// "Other" areas may have no side at all, so nothing is missing there.
export const lacksSide = (concern: Concern): boolean =>
  !concern.side && concern.region !== "other" && regionOf(concern.region).sided;
