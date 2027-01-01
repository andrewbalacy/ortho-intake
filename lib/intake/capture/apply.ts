import { describeAnswer } from "../preview";
import { titleOf, type Question } from "../questions";
import { regionOf } from "../regions";
import type { Answer, Concern, Visit } from "../types";
import { addConcern, addNote, answerIn, choose, concernOf, needsRelation, questionsIn, respond, setAnswer, setPlace, setState, setWhen, share } from "../visit";
import type { CapturedPlace, Draft, Proposal } from "./read";

// What staff confirmed goes into the visit through the same functions as the buttons use.

export type Standing = "new" | "same" | "differs";

// The concern that a place in the text is about, if the visit has it already. Without a side it is
// only the one that has none either: nobody said which knee it is.
export function concernFor(visit: Visit, place: CapturedPlace): Concern | undefined {
  const same = visit.concerns.filter((c) => c.region === place.region && (c.side === place.side || !c.side) && (!place.area || !c.area || c.area === place.area) && (place.region !== "other" || c.area === place.area));
  const exact = same.filter((c) => c.side === place.side);
  const among = exact.length ? exact : same;
  return among.find((c) => c.area === place.area) ?? (among.length === 1 ? among[0] : undefined);
}

// Why it is not clear which of the recorded complaints a place belongs to.
export function unplaced(visit: Visit, place: CapturedPlace): string | undefined {
  const region = regionOf(place.region);
  if (!region.sided) return undefined;
  const there = visit.concerns.filter((c) => c.region === place.region && c.side && (place.region !== "other" || c.area === place.area));
  if (!place.side) return there.length ? "The side is not said. Nothing is added here until you choose it" : undefined;
  if (concernFor(visit, place)?.side === place.side) return undefined;
  const wider = there.find((c) => c.side === "both" || place.side === "both");
  const name = (s: string) => s[0].toUpperCase() + s.slice(1);
  return wider && `Recorded now: ${titleOf(wider).toLowerCase()}. “${name(wider.side!)}” adds to that, “${name(place.side)}” starts a complaint of its own. Nothing is added here until you choose`;
}

// Questions in the order in which one opens the next.
const ORDER = ["mechanism", "details", "surgery", "since-surgery", "injury-date", "onset", "surgery-date", "treatments", "response", "seen", "seen-date", "imaging", "records"];
const rank = (p: Proposal) => (ORDER.indexOf(p.question) + 1 || 99);

function answerFor(q: Question, current: Answer | undefined, p: Proposal, tried: string[]): Answer | undefined {
  if (p.when) return setWhen(current, p.when);
  if (p.question === "response") {
    const about = p.about?.filter((t) => tried.includes(t)) ?? [];
    if (!about.length) return undefined;
    // "Unsure" can only be said of everything that was tried.
    if (p.state) return tried.every((t) => about.includes(t)) ? { state: p.state, picks: [] } : undefined;
    return respond(current, tried, about, p.option!);
  }
  if (p.state) return current?.state === p.state ? current : setState(current, p.state);
  return choose(q, current, p.option!, { deny: p.deny, toggle: false });
}

const same = (a: Answer | undefined, b: Answer | undefined) => {
  const key = (x: Answer | undefined) => JSON.stringify([x?.state, [...(x?.picks ?? [])].sort(), [...(x?.denied ?? [])].sort(), x?.each, x?.when]);
  return key(a) === key(b);
};

// How a proposal stands to what is recorded: new, there already, or something else is there.
// Only an addition is new. Whatever would take the place of an answer differs.
export function standingOf(visit: Visit, draft: Draft, p: Proposal): { standing: Standing; now?: string } {
  const place = draft.places.find((x) => x.key === p.place)!;
  const concern = concernFor(visit, place);
  const q = concern && questionsIn(visit, concern).find((x) => x.id === p.question);
  if (!concern || !q) return { standing: "new" };
  const current = answerIn(visit, concern, q);
  if (!current) return { standing: "new" };
  const tried = answerIn(visit, concern, { id: "treatments", group: "care" })?.picks ?? [];
  const next = answerFor(q, current, p, p.question === "response" ? [...new Set([...tried, ...(p.about ?? [])])] : tried);
  if (same(current, next)) return { standing: "same" };
  const now = describeAnswer(q, current);
  // A list grows. Anything else that is there would be replaced.
  const before = [...current.picks.map((x) => `+${x}`), ...(current.denied ?? []).map((x) => `-${x}`)];
  const after = new Set([...(next?.picks ?? []).map((x) => `+${x}`), ...(next?.denied ?? []).map((x) => `-${x}`)]);
  const given = Object.entries(current.each ?? (p.question === "response" && current.picks.length ? Object.fromEntries(tried.map((t) => [t, current.picks[0]])) : {}));
  const keeps = p.question === "response"
    ? current.state === "answered" && given.every(([t, r]) => !p.about?.includes(t) || r === p.option)
    : current.state !== "unsure" && current.state !== "declined" && q.kind === "many" && before.every((x) => after.has(x));
  return keeps ? { standing: "new" } : { standing: "differs", now };
}

// The part of the text that a proposal was read from, with the words around it.
export function quoteOf(draft: Draft, { from, to }: { from: number; to: number }): string {
  return draft.text.slice(from, to).replace(/\s+/g, " ").trim();
}

export interface Applied {
  visit: Visit;
  concernId?: string; // the one to open
  recorded: number;
  skipped: Proposal[]; // confirmed, but there is no question for it now
}

// "chosen" holds the proposals that staff confirmed, and "notes" the words to keep as notes, each
// with the place that it was said about.
export function applyDraft(before: Visit, draft: Draft, chosen: ReadonlySet<string>, notes: Array<{ text: string; place?: string }> = []): Applied {
  if (!draft.places.length) return { visit: before, recorded: 0, skipped: [] };
  let visit = before;
  const ids = new Map<string, string>();
  for (const place of draft.places) {
    const now = concernFor(visit, place);
    if (now) {
      if (!now.side && place.side) visit = setPlace(visit, now.id, { side: place.side });
      ids.set(place.key, now.id);
      continue;
    }
    if (place.maybe && !draft.proposals.some((p) => p.place === place.key && chosen.has(p.id))) continue; // nobody said that it is one
    const sided = regionOf(place.region).sided && place.side;
    const added = addConcern(visit, { region: place.region, ...(sided ? { side: place.side } : {}), ...(place.area ? { area: place.area } : {}) });
    visit = added.visit;
    ids.set(place.key, added.id);
  }
  for (const link of draft.links) {
    const id = ids.get(link.place);
    if (!id) continue;
    // A relation that someone has settled already stays as it is.
    if (!link.ask && needsRelation(visit, concernOf(visit, id)!)) visit = share(visit, id, ids.get(link.with)!, link.groups);
  }
  const skipped: Proposal[] = [];
  let recorded = 0;
  for (const p of draft.proposals.filter((x) => chosen.has(x.id)).sort((a, b) => rank(a) - rank(b) || a.from - b.from)) {
    const id = ids.get(p.place)!;
    const concern = concernOf(visit, id)!;
    const q = questionsIn(visit, concern).find((x) => x.id === p.question);
    const current = q && answerIn(visit, concern, q);
    const tried = answerIn(visit, concern, { id: "treatments", group: "care" })?.picks ?? [];
    const next = q && answerFor(q, current, p, tried);
    if (!q || !next) {
      skipped.push(p);
      continue;
    }
    recorded++;
    if (next !== current) {
      const line = [...new Set([current?.line, quoteOf(draft, p)].filter(Boolean))].join(" … ");
      visit = setAnswer(visit, id, q, { ...next, ...(line ? { line } : {}) });
    }
  }
  const first = ids.get(draft.places[0]?.key ?? "") ?? before.primary;
  for (const { text: words, place } of [...notes, ...skipped.map((p) => ({ text: quoteOf(draft, p), place: p.place }))]) {
    // A place that nobody confirmed is not in the visit. Its words name it, so that they are not taken
    // for the first one's.
    const absent = place && !ids.has(place) && draft.places.find((p) => p.key === place);
    const text = absent && words ? `${titleOf(absent)}: ${words}` : words;
    const id = ids.get(place ?? "") ?? first;
    if (id && text && !concernOf(visit, id)!.notes.some((n) => n.text === text)) visit = addNote(visit, id, text);
  }
  const source = draft.text.trim();
  if (first && source && !visit.sources?.includes(source)) visit = { ...visit, sources: [...(visit.sources ?? []), source] };
  return { visit, concernId: first, recorded, skipped };
}
