import { describeWhen } from "../when";
import { allQuestionsFor, optionOf, questionOf, type Question } from "../questions";
import { regionOf } from "../regions";
import type { Concern, Side, Visit } from "../types";
import { standingOf, type Standing } from "./apply";
import type { CapturedPlace, Draft, Proposal } from "./read";

// What staff did to the proposals before confirming them. Everything is kept by what it says and
// not by its position, so a change in the text does not undo a choice made below it.

export interface Edits {
  on: Record<string, boolean>; // proposals taken or dropped by hand
  side: Record<string, Side>; // by place
  dropped: string[]; // places that were read wrongly
  link: Record<string, boolean>; // whether a place was hurt by the same event
  notes: Record<string, boolean>; // words kept as a note, or not
  more: Array<{ place: string; question: string; option: string; about?: string[] }>; // chosen instead
}
export const NO_EDITS: Edits = { on: {}, side: {}, dropped: [], link: {}, notes: {}, more: [] };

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
  link?: { with: CapturedPlace; on: boolean | undefined; ask?: string };
}
export interface Confirmation {
  places: PlaceView[];
  notes: Array<{ text: string; on: boolean }>;
  draft: Draft; // with the corrections
  chosen: Set<string>;
  count: number;
  toCheck: number;
}

const idOf = (p: CapturedPlace) => `${p.region}/${p.side ?? ""}/${p.area ?? ""}`;
const concernAt = (p: CapturedPlace): Concern => ({ id: "", region: p.region, ...(p.side ? { side: p.side } : {}), ...(p.area ? { area: p.area } : {}), answers: {}, shared: {}, notes: [] });
const keyOf = (place: string, p: Proposal) => [place, p.question, `${p.deny ? "-" : ""}${p.option ?? p.state ?? ""}`, p.when ? JSON.stringify(p.when) : "", p.about?.join("+") ?? ""].join("|");

// Numbness "there" was read for the side of the place. If the side is corrected, so is that.
function forSide(p: Proposal, text: string, place: CapturedPlace, side: Side | undefined): Proposal {
  if (p.question !== "sensation" || !p.option || side === place.side || /\b(?:left|right|both|either|l|r|b\/l|bilat\w*)\b/i.test(text.slice(p.from, p.to))) return p;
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
  const asText: string[] = [];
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
    const rows: Row[] = [];
    for (const q of allQuestionsFor(concern)) {
      const all = [...own, ...extra].filter((p) => p.question === q.id);
      if (!all.length) continue;
      const items = all.map((p): Item => {
        const key = keyOf(id, p);
        const { standing, now } = standingOf(visit, corrected, p);
        const ready = !p.ask && standing === "new";
        const option = p.option ? optionOf(q, p.option) : undefined;
        return {
          key, p, standing, now,
          on: standing !== "same" && (edits.on[key] ?? (ready || extra.includes(p))),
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
      for (const x of check) if (!x.on && x.p.ask && !check.some((y) => y.on && y.p.from === x.p.from)) asText.push(clauseAt(draft.text, x.p));
    }
    const link = draft.links.find((l) => l.place === original.key && places.some((p) => p.key === l.with));
    const on = link && (edits.link[id] ?? (link.ask ? undefined : true));
    if (link && on) corrected.links.push({ ...link, ask: undefined });
    views.push({ id, place, rows, ...(link ? { link: { with: places.find((p) => p.key === link.with)!, on, ...(link.ask ? { ask: link.ask } : {}) } } : {}) });
  }
  const texts = [
    ...draft.unread.map((u) => draft.text.slice(u.from, u.to).replace(/\s+/g, " ").trim()),
    ...asText,
    ...draft.places.filter((p) => edits.dropped.includes(idOf(p))).map((p) => clauseAt(draft.text, p)),
  ].filter((t, i, all) => t && all.indexOf(t) === i);
  const words = texts.filter((t) => !texts.some((u) => u !== t && u.includes(t)));
  const open = views.reduce((n, v) => n + v.rows.filter((r) => r.check.length && !r.settled).length + (v.link?.ask && v.link.on === undefined ? 1 : 0) + (v.place.ask || (regionOf(v.place.region).sided && !v.place.side) ? 1 : 0), 0);
  return {
    places: views,
    notes: words.map((text) => ({ text, on: edits.notes[text] ?? true })),
    draft: corrected,
    chosen,
    count: chosen.size,
    toCheck: open,
  };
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
