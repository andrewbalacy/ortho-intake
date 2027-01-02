import { applyDraft } from "@/lib/intake/capture/apply";
import { readText, type Draft, type Proposal } from "@/lib/intake/capture/read";
import { hpiText, writeHpi } from "@/lib/intake/hpi";
import { regionOf } from "@/lib/intake/regions";
import type { Concern, Side, Visit, When } from "@/lib/intake/types";
import { answerIn, emptyVisit, questionsIn } from "@/lib/intake/visit";

// Compares what the reader offers with the answers that were written down beforehand.

type Given = Record<string, string | string[] | Record<string, string>>;
export interface Case {
  id: string;
  patient: string;
  style: string;
  text: string;
  expect: Record<string, Given>;
  may?: Record<string, Given>;
  check?: Record<string, Given>;
  unread?: string[];
}
export interface Scored {
  id: string;
  style: string;
  expected: number;
  correct: string[];
  accepted: string[];
  asked: string[]; // expected, and offered as a question
  missed: string[];
  wrongSide: string[];
  reversed: string[];
  unsupported: string[];
  unclear: string[]; // recorded without asking, though the text leaves it open
  questions: number; // everything that was offered as a question
  needless: number; // questions about something that no careful reader would take from the text
  corrections: number;
  presses: number;
  buttons: number;
  hpi: "same" | "incomplete" | "different";
  lost: string[]; // words without a question that were not kept
}

const whenText = (w: When) => (w.kind === "date" ? w.date : w.kind === "ago" ? `~${w.count ?? "?"} ${w.unit}` : w.span);

const keyOf = (c: Pick<Concern, "region" | "side" | "area">) =>
  [c.region, ...(regionOf(c.region).sided || c.region === "other" ? [c.side ?? "?"] : []), ...(c.area ? [c.area] : [])].join("/");

function entriesOf(visit: Visit, c: Concern): string[] {
  return questionsIn(visit, c).flatMap((q) => {
    const a = answerIn(visit, c, q);
    if (!a) return [];
    if (a.when) return [`${q.id}:${whenText(a.when)}`];
    if (a.state === "unsure" || a.state === "declined") return [`${q.id}:${a.state}`];
    if (q.id === "response") {
      const tried = answerIn(visit, c, { id: "treatments", group: "care" })?.picks ?? [];
      return Object.entries(a.each ?? Object.fromEntries(tried.map((t) => [t, a.picks[0]]))).map(([t, r]) => `response:${t}=${r}`);
    }
    return [...a.picks.map((p) => `${q.id}:${p}`), ...(a.denied ?? []).map((p) => `${q.id}:-${p}`)];
  });
}

const ONE = new Set(["mechanism", "since-surgery", "sensation", "travels", "surgery", "seen", "worse-side", "response", "injury-date", "onset", "surgery-date", "seen-date"]);
function flatten(given: Given | undefined, treatments: string[]): string[] {
  return Object.entries(given ?? {}).flatMap(([q, v]) => {
    if (q === "told") return [];
    if (q === "response") return Object.entries(typeof v === "string" ? Object.fromEntries(treatments.map((t) => [t, v])) : v).map(([t, r]) => (r === "unsure" ? "response:unsure" : `response:${t}=${r}`));
    return (Array.isArray(v) ? v : [v]).map((x) => `${q}:${x}`);
  }).filter((x, i, all) => all.indexOf(x) === i);
}

const one = (area: string) => area.replace(/s$/, ""); // "rib" and "ribs" are one place
const fits = (key: string, c: Concern) => {
  const [region, second, ...rest] = key.split("/");
  const mine = keyOf(c).split("/");
  if (mine[0] !== region) return false;
  if (!second) return true;
  const area = rest.join("/");
  return mine[1] === second && (!area || !c.area || one(c.area) === one(area));
};
const flip = (e: string) => e.replace(/left|right/g, (s) => (s === "left" ? "right" : "left"));
const opposite = (e: string) => {
  const [q, v] = [e.slice(0, e.indexOf(":")), e.slice(e.indexOf(":") + 1)];
  if (v.startsWith("-")) return [`${q}:${v.slice(1)}`];
  if (q === "sensation" || q === "travels") return v.startsWith("none-") ? ["left", "right", "both"].flatMap((s) => ["leg", "arm", "hand", "foot", "legs", "arms", "hands", "feet"].map((l) => `${q}:${s}-${l}`)) : ["left", "right", "either"].flatMap((s) => ["leg", "arm", "hand", "foot"].map((l) => `${q}:none-${s}-${l}`));
  const no: Record<string, string> = { surgery: "no-surgery", seen: "not-seen", mechanism: "no-injury", spots: "no-pain", treatments: "nothing", prior: "none-prior", imaging: "no-imaging" };
  if (v === no[q]) return [`${q}:*`];
  return [`${q}:-${v}`, ...(no[q] ? [`${q}:${no[q]}`] : [])];
};
const contradicts = (e: string, list: string[]) => opposite(e).some((o) => (o.endsWith(":*") ? list.some((x) => x.startsWith(o.slice(0, -1)) && x !== e && !x.includes(":-")) : list.includes(o)));

const everything = (d: Draft) => new Set(d.proposals.map((p) => p.id));
const sure = (d: Draft) => d.proposals.filter((p) => !p.ask);

export function expectedVisit(c: Case, extra: Record<string, string[]>): Visit {
  const keys = Object.keys(c.expect).filter((k) => k !== "all");
  const draft: Draft = { text: "", unread: [], links: [], places: [], proposals: [] };
  for (const [i, key] of keys.entries()) {
    const [region, side, ...area] = key.split("/");
    draft.places.push({ key: `p${i}`, region, from: 0, to: 0, ...(side && side !== "?" ? { side: side as Side } : {}), ...(area.length ? { area: area.join("/") } : {}) });
    const all = { ...(c.expect.all ?? {}), ...c.expect[key] } as Given;
    const entries = [...flatten(all, [all.treatments ?? []].flat() as string[]), ...(extra[key] ?? [])];
    for (const e of entries) {
      const q = e.slice(0, e.indexOf(":"));
      const v = e.slice(e.indexOf(":") + 1);
      const ago = /^~(\d+|\?) (\w+)$/.exec(v);
      const base = { id: `e${draft.proposals.length}`, place: `p${i}`, question: q, from: 0, to: 0 };
      if (q === "response") draft.proposals.push({ ...base, about: v === "unsure" ? ([all.treatments ?? []].flat() as string[]) : [v.split("=")[0]], ...(v === "unsure" ? { state: "unsure" as const } : { option: v.split("=")[1] }) });
      else if (v === "unsure" || v === "declined") draft.proposals.push({ ...base, state: v });
      else if (q.endsWith("date") || q === "onset") draft.proposals.push({ ...base, when: ago ? { kind: "ago", unit: ago[2] as "day", ...(ago[1] !== "?" ? { count: +ago[1] } : {}) } : { kind: "date", date: v } });
      else draft.proposals.push({ ...base, option: v.replace(/^-/, ""), ...(v.startsWith("-") ? { deny: true } : {}) } as Proposal);
    }
  }
  // What holds for all of them is one event, and one care if the treatments are among it.
  if (c.expect.all?.mechanism) draft.links = keys.slice(1).map((_, i) => ({ place: `p${i + 1}`, with: "p0", groups: c.expect.all.treatments || c.expect.all.seen ? ["event", "care"] : ["event"] }));
  return applyDraft(emptyVisit(c.patient), draft, everything(draft)).visit;
}

const price = (e: string) => (e.includes(":-") ? 2 : /^(injury-date|onset|surgery-date|seen-date):/.test(e) ? (e.endsWith("2026-12-29") || e.endsWith("unsure") ? 1 : 3) : 1);

// Presses with the buttons: the body part and its side, one for each choice, two for a single
// denial and for a date that is not yesterday, and one that says that a second complaint came
// from the same event.
function buttonsFor(c: Case): number {
  const keys = Object.keys(c.expect).filter((k) => k !== "all");
  const cost = (g: Given | undefined) => {
    const list = flatten({ ...g, ...(typeof g?.response === "string" ? { response: {} } : {}) }, []);
    return list.reduce((n, e) => n + price(e), 0) + (typeof g?.response === "string" ? 1 : 0);
  };
  return keys.reduce((n, k) => n + 1 + (/left|right|both/.test(k) ? 1 : 0) + cost(c.expect[k]), 0) + cost(c.expect.all) + (c.expect.all ? 1 : 0);
}

export function score(c: Case, today: string): Scored {
  const draft = readText(c.text, today);
  const empty = emptyVisit(c.patient);
  const ready = new Set(sure(draft).map((p) => p.id));
  const { visit } = applyDraft(empty, draft, ready);
  const keys = Object.keys(c.expect).filter((k) => k !== "all");
  const result: Scored = { id: c.id, style: c.style, expected: 0, correct: [], accepted: [], asked: [], missed: [], wrongSide: [], reversed: [], unsupported: [], unclear: [], questions: 0, needless: 0, corrections: 0, presses: 0, buttons: buttonsFor(c), hpi: "same", lost: [] };
  const used = new Set<string>();
  const extra: Record<string, string[]> = {};
  const offered = draft.proposals.filter((p) => p.ask).map((p) => ({ p, visit: applyDraft(empty, draft, new Set([...ready, p.id])).visit }));
  const wanted = new Map<string, { expect: string[]; may: string[]; check: string[] }>();
  for (const key of keys) {
    const all = { ...(c.expect.all ?? {}), ...c.expect[key] } as Given;
    const may = { ...(c.may?.all ?? {}), ...(c.may?.[key] ?? {}) } as Given;
    const check = { ...(c.check?.all ?? {}), ...(c.check?.[key] ?? {}) } as Given;
    const treatments = [...new Set([all.treatments ?? [], may.treatments ?? [], check.treatments ?? []].flat() as string[])];
    wanted.set(key, { expect: flatten(all, [all.treatments ?? []].flat() as string[]), may: flatten(may, treatments), check: flatten(check, treatments) });
  }
  // A question counts for the place that it is about, and for no other.
  const askedFor = (key: string, e: string) => {
    const at = (x: Pick<Concern, "region" | "side" | "area">) => fits(key, x as Concern) || (!x.side && x.region === key.split("/")[0]);
    return offered.some((o) => o.visit.concerns.some((x) => at(x) && entriesOf(o.visit, x).includes(e) && !visit.concerns.some((y) => y.id === x.id && entriesOf(visit, y).includes(e)))) ||
      draft.proposals.some((p) => p.ask && at(draft.places.find((x) => x.key === p.place)!) && (e === `${p.question}:${p.deny ? "-" : ""}${p.option}` || (p.when && e === `${p.question}:${whenText(p.when)}`) || (p.state && e === `${p.question}:${p.state}`) || (p.question === "response" && p.about?.some((t) => e === `response:${t}=${p.option}`))));
  };
  for (const key of keys) {
    const { expect, may, check } = wanted.get(key)!;
    result.expected += expect.length + 1;
    const mine = visit.concerns.find((x) => !used.has(x.id) && fits(key, x));
    const [region, side] = key.split("/");
    if (!mine) {
      const near = visit.concerns.find((x) => x.region === region && !used.has(x.id) && !keys.some((k) => fits(k, x)));
      if (near && near.side && side !== "?") { result.wrongSide.push(`${key} as ${keyOf(near)}`); used.add(near.id); }
      else if (near) { result.missed.push(`${key} (side)`); used.add(near.id); }
      else result.missed.push(`${key} (concern)`);
      if (!near) { result.missed.push(...expect.map((e) => `${key} ${e}`)); continue; }
    } else { used.add(mine.id); result.correct.push(key); }
    const concern = mine ?? visit.concerns.find((x) => x.region === region)!;
    const got = entriesOf(visit, concern);
    for (const e of got) {
      const at = `${key} ${e}`;
      const openly = expect.filter((x) => x.startsWith("response:unsure")).length && e === "response:unsure";
      if (expect.includes(e) || openly) result.correct.push(at);
      else if (may.includes(e)) { result.accepted.push(at); extra[key] = [...(extra[key] ?? []), e]; }
      else if (check.includes(e)) result.unclear.push(at);
      else if (/left|right/.test(e) && expect.includes(flip(e))) result.wrongSide.push(at);
      else if (contradicts(e, [...expect, ...check])) result.reversed.push(at);
      else result.unsupported.push(at);
    }
    for (const e of expect) {
      if (got.includes(e)) continue;
      const question = e.slice(0, e.indexOf(":") + 1);
      // An accepted alternative to a single answer, such as another mechanism.
      if (ONE.has(question.slice(0, -1)) && question !== "response:" && got.some((g) => g.startsWith(question) && may.includes(g))) { result.expected--; continue; }
      (askedFor(key, e) ? result.asked : result.missed).push(`${key} ${e}`);
    }
  }
  // A place that may be recorded as well, and one that has to be asked about.
  const also = (group: Record<string, unknown> | undefined, x: Concern) => Object.keys(group ?? {}).some((k) => k !== "all" && !keys.includes(k) && fits(k, x));
  // A complaint that the text does not make is an error, and so is each answer under it.
  for (const x of visit.concerns) {
    if (used.has(x.id) || also(c.may, x)) continue;
    result[keys.some((k) => k.split("/")[0] === x.region) ? "wrongSide" : "unsupported"].push(`${keyOf(x)} (concern)`);
    result.unsupported.push(...entriesOf(visit, x).map((e) => `${keyOf(x)} ${e}`));
  }
  result.questions = draft.proposals.filter((p) => p.ask).length + draft.links.filter((l) => l.ask).length;
  for (const { p, visit: v } of offered) {
    const before = visit.concerns.flatMap((x) => entriesOf(visit, x).map((e) => `${keyOf(x)} ${e}`));
    const added = v.concerns.flatMap((x) => entriesOf(v, x).map((e) => ({ x, e }))).filter(({ x, e }) => !before.includes(`${keyOf(x)} ${e}`));
    void p;
    if (added.length && added.every(({ x, e }) => ![...wanted].some(([k, w]) => fits(k, x) && [...w.expect, ...w.may, ...w.check].includes(e)))) result.needless++;
  }
  const wrong = result.wrongSide.length + result.reversed.length + result.unsupported.length + result.unclear.length;
  result.corrections = result.asked.length + result.missed.length + wrong;
  // Open the panel and add what is ready. What is missing costs what it costs with the buttons, a
  // wrong answer and a question cost one press each. Reading and typing are not in it.
  const late = result.missed.reduce((n, m) => n + (m.endsWith("(concern)") ? 2 : m.endsWith("(side)") ? 1 : price(m.slice(m.indexOf(" ", m.lastIndexOf("/")) + 1))), 0);
  result.presses = 2 + late + result.asked.length + wrong + result.needless;
  const kept = [...draft.unread.map((u) => draft.text.slice(u.from, u.to).toLowerCase()), ...draft.proposals.map((p) => draft.text.slice(p.from, p.to).toLowerCase())].join(" | ");
  const told = (c.unread ?? []).filter((u) => !u.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3).every((w) => kept.includes(w)));
  result.lost = told.filter((u) => /[a-z]{4}/i.test(u));
  const ours = writeHpi(visit).flat().map((s) => s.text);
  const theirs = writeHpi(expectedVisit(c, extra)).flat().map((s) => s.text);
  const words = (list: string[]) => list.join(" ").split(/[\s,.]+/).sort().join(" "); // in any order
  result.hpi = words(ours) === words(theirs) ? "same" : wrong ? "different" : "incomplete";
  return result;
}

export const hpiFor = (c: Case, today: string) => {
  const draft = readText(c.text, today);
  return hpiText(writeHpi(applyDraft(emptyVisit(c.patient), draft, new Set(sure(draft).map((p) => p.id))).visit));
};

export interface Summary {
  cases: number;
  expected: number;
  offered: number;
  correct: number;
  accepted: number;
  asked: number;
  missed: number;
  wrongSide: number;
  reversed: number;
  unsupported: number;
  unclear: number;
  casesWithCritical: number;
  questions: number;
  needless: number;
  corrections: number;
  withoutCorrection: number;
  presses: number;
  buttons: number;
  hpiSame: number;
  hpiIncomplete: number;
  hpiDifferent: number;
  lost: number;
}
export function summarize(all: Scored[]): Summary {
  const sum = (f: (s: Scored) => number) => all.reduce((n, s) => n + f(s), 0);
  const critical = (s: Scored) => s.wrongSide.length + s.reversed.length + s.unsupported.length + s.unclear.length;
  return {
    cases: all.length,
    expected: sum((s) => s.expected),
    offered: sum((s) => s.correct.length + s.accepted.length + critical(s)),
    correct: sum((s) => s.correct.length),
    accepted: sum((s) => s.accepted.length),
    asked: sum((s) => s.asked.length),
    missed: sum((s) => s.missed.length),
    wrongSide: sum((s) => s.wrongSide.length),
    reversed: sum((s) => s.reversed.length),
    unsupported: sum((s) => s.unsupported.length),
    unclear: sum((s) => s.unclear.length),
    casesWithCritical: all.filter(critical).length,
    questions: sum((s) => s.questions),
    needless: sum((s) => s.needless),
    corrections: sum((s) => s.corrections),
    withoutCorrection: all.filter((s) => !s.corrections).length,
    presses: sum((s) => s.presses),
    buttons: sum((s) => s.buttons),
    hpiSame: all.filter((s) => s.hpi === "same").length,
    hpiIncomplete: all.filter((s) => s.hpi === "incomplete").length,
    hpiDifferent: all.filter((s) => s.hpi === "different").length,
    lost: sum((s) => s.lost.length),
  };
}
