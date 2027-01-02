import { describeWhen } from "../when";
import { allQuestionsFor, optionOf, questionOf, titleOf, type Question } from "../questions";
import { regionOf } from "../regions";
import type { Concern, Side, Visit } from "../types";
import { answerIn, needsRelation, questionsIn } from "../visit";
import { concernFor, standingOf, unplaced, type Standing } from "./apply";
import type { CapturedPlace, Draft, Proposal } from "./read";

// What staff did to the proposals before confirming them. Everything is kept by what it says and
// not by its position, so a change in the text does not undo a choice made below it.

export interface Edits {
  on: Record<string, boolean>; // proposals taken or dropped by hand
  side: Record<string, Side>; // by place
  dropped: string[]; // places that were read wrongly
  link: Record<string, boolean>; // whether a place was hurt by the same event
  notes: Record<string, boolean>; // words kept as a note, or not
  about: Record<string, string>; // the place a note is about, if that was corrected
  more: Array<{ place: string; question: string; option: string; about?: string[] }>; // chosen instead
}
export const NO_EDITS: Edits = { on: {}, side: {}, dropped: [], link: {}, notes: {}, about: {}, more: [] };

export interface Item {
  key: string;
  p: Proposal;
  on: boolean;
  standing: Standing;
  now?: string; // what is recorded, if it differs
  label: string;
  no: boolean;
}
export interface Row {
  q: Question;
  ready: Item[]; // said plainly
  check: Item[]; // needs a look
  settled: boolean; // someone chose among the ones to check
}
export interface PlaceView {
  id: string;
  place: CapturedPlace;
  rows: Row[];
  why?: string; // why nothing is added here until the side is chosen
  link?: { with: CapturedPlace; on: boolean | undefined; ask?: string };
}
export interface Confirmation {
  places: PlaceView[];
  notes: Array<{ text: string; on: boolean; place?: string; about?: string }>; // the key of its place, and its id
  draft: Draft; // with the corrections
  chosen: Set<string>;
  count: number;
  toCheck: number;
}

const idOf = (p: CapturedPlace) => `${p.region}/${p.side ?? ""}/${p.area ?? ""}`;
const concernAt = (p: CapturedPlace): Concern => ({ id: "", region: p.region, ...(p.side ? { side: p.side } : {}), ...(p.area ? { area: p.area } : {}), answers: {}, shared: {}, notes: [] });
const keyOf = (place: string, p: Proposal) => [place, p.question, `${p.deny ? "-" : ""}${p.option ?? p.state ?? ""}`, p.when ? JSON.stringify(p.when) : "", p.about?.join("+") ?? ""].join("|");

// An answer that only means something together with another: the day of an injury, or what was
// done at a visit elsewhere.
const PARENT: Record<string, string> = { details: "mechanism", "injury-date": "mechanism", "seen-date": "seen", imaging: "seen", records: "seen", "since-surgery": "surgery", "surgery-date": "surgery" };
const DAY: Record<string, string> = { mechanism: "injury-date", seen: "seen-date", surgery: "surgery-date" };

// Numbness "there" was read for the side of the place. If the side is corrected, so is that.
function forSide(p: Proposal, text: string, place: CapturedPlace, side: Side | undefined): Proposal {
  if (p.question !== "sensation" || !p.option || side === place.side || /\b(?:left|right|both|either|l|r|b\/l|bilat\w*|legs|arms|hands|feet|extremities|ble|bue|les|ues)\b/i.test(text.slice(p.from, p.to))) return p;
  // "Numbness in the legs" stays both, whichever knee it is.
  if (place.side && place.side !== "both" && /either|both/.test(p.option)) return p;
  const limb = regionOf(place.region).limb;
  if (!limb) return p;
  const options = questionOf(concernAt({ ...place, side }), "sensation").options.map((o) => o.id);
  const none = p.option.startsWith("none");
  const option = options.find((o) => o.startsWith(none ? `none-${side === "both" ? "either" : side}-` : `${side}-`));
  return option ? { ...p, option } : p;
}

// The words up to the next comma, so that a note can be understood on its own.
export function clauseAt(text: string, { from, to }: { from: number; to: number }): string {
  const before = Math.max(...[",", ";", "\n", ". ", "("].map((c) => text.lastIndexOf(c, from - 1))) + 1;
  const rest = text.slice(to).search(/[,;\n)]|\.(?:\s|$)/);
  return text.slice(from ? before : 0, rest < 0 ? text.length : to + rest).replace(/\s+/g, " ").trim();
}

const excludes = (q: Question, a: Proposal, b: Proposal): boolean => {
  if (q.id === "response") return Boolean(a.about?.some((t) => b.about?.includes(t)));
  if (q.kind !== "many" || a.state || b.state) return true;
  if (a.option === b.option) return true;
  const alone = (p: Proposal) => !p.deny && (optionOf(q, p.option!).none || optionOf(q, p.option!).only);
  return Boolean(alone(a) || alone(b));
};

export function confirmation(visit: Visit, draft: Draft, edits: Edits): Confirmation {
  const views: PlaceView[] = [];
  const chosen = new Set<string>();
  const proposals: Proposal[] = [];
  const asText: Array<{ text: string; place: string }> = [];
  const waiting = new Set<string>(); // places that nothing is added to yet
  const kept = draft.places.filter((p) => !edits.dropped.includes(idOf(p)));
  const places = kept.map((p): CapturedPlace => {
    const side = edits.side[idOf(p)] ?? p.side;
    return { ...p, ...(side ? { side } : {}), ...(edits.side[idOf(p)] ? { ask: undefined } : {}) };
  });
  const corrected: Draft = { ...draft, places, links: [], proposals };
  for (const [i, original] of kept.entries()) {
    const id = idOf(original);
    const place = places[i];
    const own = draft.proposals
      .filter((p) => p.place === original.key)
      .map((p) => forSide(p, draft.text, original, place.side))
      // The side was the question, and someone has answered it.
      .map((p) => (original.ask && p.ask === original.ask && edits.side[id] ? { ...p, ask: undefined } : p));
    const extra = edits.more.filter((m) => m.place === id).map((m, n): Proposal => ({ id: `m${i}-${n}`, place: original.key, question: m.question, option: m.option, from: 0, to: 0, ...(m.about ? { about: m.about } : {}) }));
    const concern = concernAt(place);
    const why = edits.side[id] && place.side ? undefined : unplaced(visit, place);
    if (why) waiting.add(original.key);
    const rows: Row[] = [];
    // "Fell on ice yesterday" beside a recorded twist: without the fall, its day and the ice say nothing.
    const holder = (question: string): string | undefined => {
      const q = allQuestionsFor(concern).find((x) => x.id === PARENT[question]);
      if (!q) return undefined;
      // What was said about the event itself, and about its day. A fall on another day is another fall.
      for (const id2 of [q.id, ...(DAY[q.id] === question ? [] : [DAY[q.id]])]) {
        const said = own.filter((p) => p.question === id2).map((p) => ({ p, s: standingOf(visit, corrected, p) }));
        const other = said.find(({ s }) => s.standing === "differs");
        if (!other || said.some(({ p, s }) => s.standing === "same" || edits.on[keyOf(id, p)])) continue;
        if (extra.some((m) => m.question === id2 && standingOf(visit, corrected, m).standing !== "same")) continue;
        return `Said about something else than what is recorded (${other.s.now?.toLowerCase()})`;
      }
      return undefined;
    };
    for (const q of allQuestionsFor(concern)) {
      const held = PARENT[q.id] && holder(q.id);
      const all = [...own.map((p) => (held && p.question === q.id ? { ...p, ask: p.ask ?? held } : p)), ...extra].filter((p) => p.question === q.id);
      if (!all.length) continue;
      const items = all.map((p): Item => {
        const key = keyOf(id, p);
        const { standing, now } = standingOf(visit, corrected, p);
        const ready = !p.ask && standing === "new";
        const option = p.option ? optionOf(q, p.option) : undefined;
        return {
          key, p, standing, now,
          on: !why && standing !== "same" && (edits.on[key] ?? (ready || extra.includes(p))),
          no: Boolean(p.deny || option?.none),
          label: (p.state ? (p.state === "unsure" ? "Unsure" : "Declined to say") : p.when ? describeWhen(p.when) : p.deny ? `${q.id === "limits" ? "No trouble: " : "No "}${option!.label.toLowerCase()}` : option!.label) + (p.about && all.length > 1 ? ` (${p.about.map((t) => optionOf(questionOf(concern, "treatments"), t).label.toLowerCase()).join(", ")})` : ""),
        };
      });
      // What was chosen by hand takes the place of what was read. Between two that were read, the
      // first stands.
      const rank = (x: Item) => (extra.includes(x.p) ? 2 : edits.on[x.key] ? 1 : 0);
      for (const a of items) for (const b of items) if (a !== b && a.on && b.on && excludes(q, a.p, b.p) && (rank(a) > rank(b) || (rank(a) === rank(b) && items.indexOf(a) < items.indexOf(b)))) b.on = false;
      const check = items.filter((x) => !extra.includes(x.p) && (x.p.ask || x.standing === "differs"));
      const ready = items.filter((x) => !check.includes(x));
      const settled = check.every((x) => x.key in edits.on || items.some((y) => y.on && (y === x || (rank(y) > 0 && excludes(q, y.p, x.p)))));
      rows.push({ q, ready, check, settled });
      for (const x of items) {
        proposals.push(x.p);
        if (x.on) chosen.add(x.p.id);
      }
      for (const x of check) if (!x.on && x.p.ask && !check.some((y) => y.on && y.p.from === x.p.from)) asText.push({ text: clauseAt(draft.text, x.p), place: original.key });
    }
    let link = draft.links.find((l) => l.place === original.key && kept.some((p) => p.key === l.with));
    if (link) {
      const now = concernFor(visit, place);
      const first = concernFor(visit, places.find((p) => p.key === link!.with)!);
      // What is recorded about the two is not given up for a link without a word about it.
      const own = now && link.groups.some((g) => questionsIn(visit, now).some((q) => q.group === g && answerIn(visit, now, q)));
      const cause = first && questionsIn(visit, first).some((q) => q.group === "event" && answerIn(visit, first, q));
      if (now && !needsRelation(visit, now)) link = undefined; // settled already
      else if (waiting.has(link.with)) link = { ...link, ask: `First choose the side of the ${titleOf(places.find((p) => p.key === link!.with)!).toLowerCase()}. Until then this is not recorded` };
      else if (own) link = { ...link, ask: `${titleOf(now)} has answers of its own about this. “Yes” replaces them with those of the ${titleOf(places.find((p) => p.key === link!.with)!).toLowerCase()}` };
      else if (cause && !link.ask) link = { ...link, ask: `Something is recorded for the ${titleOf(first).toLowerCase()} already. “Yes” uses it here as well` };
    }
    const on = link && (edits.link[id] ?? (link.ask ? undefined : true));
    if (link && on) corrected.links.push({ ...link, ask: undefined });
    views.push({ id, place, rows, ...(why ? { why } : {}), ...(link ? { link: { with: places.find((p) => p.key === link.with)!, on, ...(link.ask ? { ask: link.ask } : {}) } } : {}) });
  }
  // Words belong to the place that was named last before them.
  const before = (at: number) => (draft.places.filter((p) => p.from <= at).sort((a, b) => a.from - b.from).at(-1) ?? draft.places[0])?.key;
  const texts = [
    ...asText,
    ...draft.unread.map((u) => ({ text: draft.text.slice(u.from, u.to).replace(/\s+/g, " ").trim(), place: before(u.from) })),
    ...draft.places.filter((p) => edits.dropped.includes(idOf(p))).map((p) => ({ text: clauseAt(draft.text, p), place: undefined })),
  ].filter((t, i, all) => t.text && all.findIndex((x) => x.text === t.text) === i);
  const words = texts.filter((t) => !texts.some((u) => u !== t && u.text.includes(t.text)));
  const used = views.filter((v) => !waiting.has(v.place.key));
  const notes = words.flatMap(({ text, place }) => {
    const view = used.find((v) => v.id === edits.about[text]) ?? used.find((v) => v.place.key === place);
    // Nothing of a place that waits is added, its words included.
    if (!view && place && waiting.has(place)) return [];
    return [{ text, on: edits.notes[text] ?? true, ...(view ?? used[0] ? { place: (view ?? used[0]).place.key, about: (view ?? used[0]).id } : {}) }];
  });
  const open = views.reduce((n, v) => n + v.rows.filter((r) => r.check.length && !r.settled).length + (v.link?.ask && v.link.on === undefined ? 1 : 0) + (v.why || v.place.ask || (regionOf(v.place.region).sided && !v.place.side) ? 1 : 0), 0);
  return {
    places: views,
    notes,
    draft: {
      ...corrected,
      places: places.filter((p) => !waiting.has(p.key)),
      proposals: proposals.filter((p) => !waiting.has(p.place)),
      links: corrected.links.filter((l) => !waiting.has(l.place) && !waiting.has(l.with)),
    },
    chosen,
    count: chosen.size,
    toCheck: open,
  };
}

// Whether one text is the other after some editing. Corrections belong to a text, and a new one
// starts without them.
export function continues(before: string, after: string): boolean {
  const [a, b] = [before.trim(), after.trim()];
  const most = Math.min(a.length, b.length);
  let head = 0;
  while (head < most && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < most - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return b.length > 0 && head + tail >= a.length / 2;
}

// ---- The presses

// Takes or drops one proposal. Two that cannot both be true take turns.
export const press = (edits: Edits, item: Item): Edits => {
  const more = item.p.id.startsWith("m") ? edits.more.filter((m) => !(m.question === item.p.question && m.option === item.p.option && item.key.startsWith(`${m.place}|`))) : edits.more;
  if (more.length !== edits.more.length) return { ...edits, more };
  return { ...edits, on: { ...edits.on, [item.key]: !item.on } };
};

// Chooses another answer to the same question.
export function choose(edits: Edits, place: string, row: Row, option: string): Edits {
  const items = [...row.ready, ...row.check];
  const there = items.find((x) => x.p.option === option && !x.p.deny && !x.p.state);
  if (there) return press(edits, there);
  const one = row.q.kind !== "many";
  const about = row.q.id === "response" ? [...new Set(items.flatMap((x) => x.p.about ?? []))] : undefined;
  return {
    ...edits,
    on: { ...edits.on, ...(one ? Object.fromEntries(items.map((x) => [x.key, false])) : {}) },
    more: [...edits.more.filter((m) => !(one && m.place === place && m.question === row.q.id)), { place, question: row.q.id, option, ...(about?.length ? { about } : {}) }],
  };
}
