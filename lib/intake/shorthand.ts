import { allQuestionsFor, MECHANISMS, optionOf, titleOf, type Option, type Question } from "./questions";
import { REGIONS, regionOf } from "./regions";
import type { Answer, Concern, Side, Visit, When } from "./types";
import {
  addConcern,
  addNote,
  answerIn,
  choose,
  concernOf,
  ownerOf,
  questionsIn,
  relatedTo,
  respond,
  setAnswer,
  setPlace,
  share,
} from "./visit";
import { describeWhen, readWhen } from "./when";

// Reads a line such as "l knee, slipped on ice yesterday, medial, swelling, denies n/t legs".
//
// It only looks words up in the lists of the question set. There is no guessing. A clause is
// recorded only when every word in it was understood and it can mean one thing. Anything else
// is kept as a note in the exact words that were typed. The one exception is a clause that
// starts with "fell", "slipped" and the like, which records that and keeps the words as well.
// What was read is shown before Enter is pressed.

export interface ReadItem {
  concernId: string;
  concern: string; // its title
  question: string;
  text: string;
  replaces: boolean; // it changes an answer given earlier
}
export interface Reading {
  visit: Visit; // the visit with the line applied
  concernId?: string; // the concern the line ended on
  items: ReadItem[];
  kept: Array<{ text: string; why?: string }>; // recorded word for word, not understood
}

// ---- Words

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/\b(can't|cannot|can not|cant|not able to|unable to)\b/g, "unable")
    .replace(/\b(doesn't|does not|didn't|did not|don't|(?:has|have|had|is|was|are|were|wo|would|could)n't)\b/g, "not")
    .replace(/[()"“”:!]/g, " ")
    // "pt" is the patient only in front of one of these. Elsewhere it may be physical therapy.
    .replace(/\b(?:pt|patient) (?:(?:reports|states|says|c\/o)\b|(?=(?:denies|unsure|declined|fell|slipped|twisted|rolled)\b))/g, "")
    .split(/\s+/)
    .map((w) => w.replace(/^[.]+|[.?]+$/g, ""))
    .filter(Boolean);

const clauses = (line: string): string[] =>
  line
    .split(/[,;\n]|\.\s|\bbut\b/i)
    .map((s) => s.trim())
    .filter(Boolean);

// Words that change nothing about the finding beside them. Everything else has to be known.
const FILLER = new Set("a an the and or & + of on in at to is it reports report states c/o some any also".split(" "));
const NEGATIVE = new Set("denies denied deny no not without w/o neg negative never".split(" "));
const TROUBLE = new Set("difficulty diff trouble unable".split(" "));
// Words that belong to one question and are understood only beside an answer to it.
const CUES: Record<string, string[]> = {
  mechanism: ["pain", "hurts"],
  details: ["while", "playing"],
  spots: ["side", "with"],
  symptoms: ["with", "has"],
  limits: ["with"],
  travels: ["radiates", "radiating", "shoots", "shooting", "goes", "going", "down", "into", "from", "pain"],
  treatments: ["tried", "trying", "taking", "took", "using", "used", "with", "from"],
  surgery: ["had"],
  seen: ["seen", "went", "evaluated", "by", "had"],
  imaging: ["had", "taken", "got", "done", "with"],
  records: ["has", "brought", "with"],
};
// Questions that are answered in one breath. A clause that mixes others is not read:
// "pain with twisting" is no injury, and "pain at rest" is no treatment.
const TOGETHER = [
  ["mechanism", "details"],
  ["spots", "symptoms", "limits"],
  ["travels", "spots"],
  ["sensation"],
  ["treatments", "response"],
  ["prior"],
  ["surgery"],
  ["since-surgery"],
  ["worse-side"],
  ["seen", "imaging", "records"],
];
const ONSET = new Set("onset started start starting began begins since x for".split(" "));
// Labels that say too little without their question.
const GENERIC = new Set(["none", "yes", "neither"]);
const SIDES: Record<string, Side> = {
  l: "left", lt: "left", left: "left", r: "right", rt: "right", right: "right",
  "b/l": "both", bl: "both", bilat: "both", bilateral: "both", both: "both",
};

// ---- Regions

interface Found {
  region: string;
  side?: Side;
  area?: string;
  from: number;
  to: number;
}

function regionAt(tokens: string[], from: number): Found | null {
  const side = SIDES[tokens[from]];
  const start = side ? from + 1 : from;
  // "back to work", "toe touch weight bearing"
  if (tokens[start] === "back" && /^(in|to|at|from|again)$/.test(tokens[start + 1] ?? "")) return null;
  if (tokens[start] === "toe" && /^(touch|walk|walking|raises)$/.test(tokens[start + 1] ?? "")) return null;
  let best: Found | null = null;
  for (const region of REGIONS)
    for (const name of [...region.say, ...(region.areas ?? [])]) {
      const parts = name.split(" ");
      if (!parts.every((p, i) => tokens[start + i] === p)) continue;
      const to = start + parts.length;
      if (best && best.to >= to) continue;
      const trailing = !side ? SIDES[tokens[to]] : undefined; // "knee, left" or "knee left"
      const area = region.areas?.includes(name) ? name.replace(/s$/, "").replace(/^feet$/, "foot") : undefined;
      best = {
        region: region.id,
        side: region.sided ? (side ?? trailing) : undefined,
        area: region.id === "other" ? name : area,
        from: region.sided ? from : start,
        to: trailing && region.sided ? to + 1 : to,
      };
      // For the back and neck a side is where it hurts, not which one it is.
      if (!region.sided && side) return null;
    }
  return best;
}

// Every body part a free sentence mentions. Used only to offer choices from the front desk's
// words. Nothing is recorded from them until someone presses one.
export function regionsIn(text: string): Array<Omit<Found, "from" | "to">> {
  const tokens = words(text.replace(/[,;]/g, " "));
  const found: Array<Omit<Found, "from" | "to">> = [];
  for (let i = 0; i < tokens.length; i++) {
    const at = regionAt(tokens, i);
    if (!at) continue;
    i = at.to - 1;
    const { region, side, area } = at;
    if (!found.some((f) => f.region === region && f.side === side)) found.push({ region, side, area });
  }
  return found;
}

// How it happened, if the front desk's sentence begins with that: "Fell on my wrist", "Rolled
// my ankle". A cause anywhere else could be someone else's, or something that nearly
// happened. Offered for confirmation, like the regions above.
export function eventIn(text: string): Array<{ question: string; option: string; text: string }> {
  const tokens = words(text.split(/[.;]/)[0].replace(/,/g, " "));
  const [verb] = tokens;
  if (misread(tokens)) return [];
  let at = 1; // the word after the event
  if (/^(slipped|tripped)$/.test(verb) && tokens[1] === "and" && tokens[2] === "fell") at = 3;
  else if (/^(rolled|twisted|jammed|stubbed)$/.test(verb)) {
    while (/^(my|his|her|their|the)$/.test(tokens[at] ?? "")) at++;
    if (!regionAt(tokens, at)) return []; // "rolled my car"
  } else if (verb === "slipped" ? !/^(on|in)$/.test(tokens[1] ?? "") : verb !== "fell") return [];
  const known = at === 3 && verb === "tripped" ? "fell" : verb;
  const causes = MECHANISMS.filter((m) => m.injury && longest([known], 0, [m]));
  if (causes.length !== 1) return [];
  // A second event leaves it open which one hurt what.
  if (MECHANISMS.some((m) => m.injury && m !== causes[0] && tokens.some((_, i) => longest(tokens, i, [m])))) return [];
  const [cause] = causes;
  const option = (o: Option) => o.text ?? o.label;
  const where = longest(tokens, at, cause.details ?? []) ?? (/^(on|at)$/.test(tokens[at] ?? "") ? longest(tokens, at + 1, cause.details ?? []) : null);
  return [
    { question: "mechanism", option: cause.id, text: option(cause) },
    ...(where ? [{ question: "details", option: where.option.id, text: option(where.option) }] : []),
  ];
}
// "fell asleep", "slipped disc", "fell, denies hitting head"
const misread = (tokens: string[]) =>
  tokens.some((t) => NEGATIVE.has(t) || /^(asleep|behind|ill|disc|disk|apart|almost|nearly|caught|out|if|maybe)$/.test(t));

// The regions that open a clause: "l knee pain", "l knee and r wrist". Anywhere else, as in
// "tingling in the left hand", a body part describes the current concern.
function openingRegions(tokens: string[]): { found: Found[]; rest: string[] } {
  let i = ["also", "primary", "and", "pain", "hurt", "injured"].includes(tokens[0]) ? 1 : 0;
  if (i && tokens[i] === "in") i++;
  const lead = tokens.slice(0, i).filter((t) => t !== "also" && t !== "and" && t !== "primary" && t !== "in");
  const found: Found[] = [];
  for (;;) {
    const next = regionAt(tokens, i);
    if (!next) break;
    found.push(next);
    i = next.to;
    // "l knee pain and r wrist pain"
    if (tokens[i] === "pain" && /^(and|&|\+)$/.test(tokens[i + 1] ?? "") && regionAt(tokens, i + 2)) {
      if (!lead.includes("pain")) lead.push("pain");
      i++;
    }
    if (!["and", "&", "+"].includes(tokens[i]) || !regionAt(tokens, i + 1)) break;
    i++;
  }
  return found.length ? { found, rest: [...lead, ...tokens.slice(lead.includes("pain") && tokens[i] === "pain" ? i + 1 : i)] } : { found, rest: tokens };
}

// ---- Options

function phrases(option: Option): string[][] {
  return [option.label, ...(option.say ?? [])]
    .map((p) => p.toLowerCase())
    // "Lifting" as a cause has to be typed as "lifted". It is more often something hard to do.
    .filter((p) => (!GENERIC.has(p) && !(option.injury && p === "lifting")) || option.say?.includes(p))
    .map((p) => p.split(" "));
}

const longest = (tokens: string[], at: number, options: Option[]): { option: Option; to: number } | null => {
  let best: { option: Option; to: number } | null = null;
  for (const option of options)
    for (const phrase of phrases(option))
      if (phrase.every((w, i) => tokens[at + i] === w) && (!best || at + phrase.length > best.to))
        best = { option, to: at + phrase.length };
  return best;
};

// Follow-ups count as well, so "slipped on ice" and "ice helped" both find their question.
function vocabulary(visit: Visit, concern: Concern): Question[] {
  const live = questionsIn(visit, concern);
  return [...live, ...allQuestionsFor(concern).filter((q) => !live.some((l) => l.id === q.id))];
}

type Change =
  | { q: Question; option: string; deny?: boolean }
  | { q: Question; state: "unsure" | "declined" };

interface Clause {
  changes: Change[];
  when?: When;
  onset?: boolean; // the time is said to be when symptoms started
  no?: boolean; // the whole clause is a negative
  same?: true; // "same fall"
  care?: true; // "same care"
  note?: string; // why the exact words are kept as well
  only?: true; // keep the words and record nothing else
}

const LIMB = /^(legs?|arms?|hands?|foot|feet|ble|bue)$/;

function readClause(typed: string[], own: string[], questions: Question[], before: Clause | undefined, today: string): Clause {
  const tokens = typed.map((t) => (/^(lt?|rt?)$/.test(t) ? SIDES[t] : t)); // "r leg" as "right leg"
  const question = (id: string) => questions.find((q) => q.id === id);
  const drop = (note?: string): Clause => ({ changes: [], only: true, note });
  const plain = tokens.filter((t) => !FILLER.has(t));

  // "same fall", and nothing else in the clause
  if (plain[0] === "same" && plain.length === 2) {
    if (/^(fall|injury|accident|event|incident)$/.test(plain[1])) return { changes: [], same: true };
    if (/^(care|treatment|treatments|tx)$/.test(plain[1])) return { changes: [], care: true };
  }

  // "unsure onset", "declined mechanism", "unsure when"
  const cue = tokens[0];
  if (/^(unsure|declined|declines|refused|unknown)$/.test(cue)) {
    const rest = tokens.slice(1).filter((t) => t !== "about" && t !== "of").join(" ");
    const named = questions.filter((q) => rest && q.say?.includes(rest));
    // "when" names both dates. Which one applies depends on the mechanism.
    const q = named.find((x) => x.id === "injury-date" && question("details")) ?? named.find((x) => x.id !== "injury-date") ?? named[0];
    // "declined surgery" turns down an operation, not the question about one.
    if (!q || (/^(declin|refus)/.test(cue) && ["surgery", "treatments", "imaging", "seen", "records"].includes(q.id))) return drop();
    return { changes: [{ q, state: /^(unsure|unknown)$/.test(cue) ? "unsure" : "declined" }] };
  }

  const start = tokens.findIndex((t) => !FILLER.has(t));
  const options = questions
    .filter((q) => q.id !== "sensation")
    .flatMap((q) => q.options.map((option) => ({ q, option })));
  const found: Array<{ q: Question; option: Option; exact: boolean; at: number }> = [];
  const loose: Array<{ word: string; at: number }> = []; // needs a reason to be here
  let when: When | undefined;
  let negative: string | undefined;
  let trouble = false;
  let score = false; // "7/10" is a pain score unless the clause says that something happened then
  let numb: string | undefined;

  for (let i = 0; i < tokens.length; ) {
    const time = readWhen(tokens.slice(i), today);
    if (time) {
      if (when) return drop();
      when = time.when;
      if (/^\d{1,2}\/10$/.test(tokens[i])) score = true;
      i += time.used;
      continue;
    }
    // Numbness first: its words name a question, and the answer is the place that follows.
    const sensation = question("sensation");
    const name = [...(sensation?.say ?? [])]
      .sort((a, b) => b.length - a.length)
      .find((s) => s.split(" ").every((w, k) => tokens[i + k] === w));
    if (name && sensation) {
      const read = readSensation(tokens.slice(i + name.split(" ").length), sensation, Boolean(negative));
      if (!read || numb) return drop("Say where, such as left leg, right leg or both legs");
      numb = read.option;
      i += name.split(" ").length + read.used;
      continue;
    }

    // The longest phrase wins, so that "no known injury" is one answer and not a "no".
    let match: { q: Question; option: Option; to: number } | null = null;
    for (const { q, option } of options) {
      const hit = longest(tokens, i, [option]);
      if (!hit || (match && match.to >= hit.to)) continue;
      match = { q, option, to: hit.to };
    }
    const instead = (id: string) => {
      const q = question(id);
      const hit = q && longest(tokens, i, q.options);
      return hit ? { q, option: hit.option, to: hit.to } : null;
    };
    // "ice" after a fall is the ground. On its own it is a treatment. "On ice" is the ground.
    if (match?.q.id === "details" && match.to - i === 1 && !found.some((f) => f.q.id === "mechanism"))
      match = instead("treatments") ?? (i === start ? match : null);
    if (trouble) match = instead("limits") ?? match;
    // "a little swelling", "sore back"
    if (match && tokens[i] === "little" && tokens[i - 1] === "a") return drop();
    if (match?.q.id === "spots" && match.to - i === 1 && tokens[i] === "back" && (tokens[i + 1] || plain.some((t) => t !== "back" && t !== "pain"))) return drop();
    if (match) {
      const exact = tokens.slice(i, match.to).join(" ") === match.option.label.toLowerCase();
      found.push({ q: match.q, option: match.option, exact, at: i });
      i = match.to;
      continue;
    }
    const word = tokens[i];
    // A no counts only at the start. After a finding it could belong to either side.
    if (NEGATIVE.has(word)) {
      if (i !== start) return drop();
      negative = word;
    } else if (TROUBLE.has(word)) trouble = true;
    else if (negative && ((word === "and" && !negative.startsWith("den")) || word === "but")) return drop();
    else if (!FILLER.has(word)) loose.push({ word, at: i });
    i++;
  }

  const has = (id: string) => found.some((f) => f.q.id === id);
  const ids = [...new Set(found.map((f) => f.q.id))];
  const onset = loose.some((l) => ONSET.has(l.word));
  if (score && !onset && !has("mechanism") && !has("surgery") && !has("seen")) return drop();
  const unread = loose.filter((l) => !(has("mechanism") && own.includes(l.word)) && !ids.some((id) => CUES[id]?.includes(l.word)) && !(when && ONSET.has(l.word)));

  if (numb) return found.length || when || unread.length || trouble ? drop() : { changes: [{ q: question("sensation")!, option: numb }], no: Boolean(negative) };

  // Only a time: "yesterday", "onset 12/20"
  if (!found.length) return when && !unread.length && !negative && !trouble ? { changes: [], when, onset } : drop();

  if (unread.length || (negative && when)) {
    // "fell off a step stool yesterday" says by its first word that there was a fall. The rest
    // stays in the note, and a time counts only right behind that word.
    const fall = found[0];
    if (tokens[start] !== "fell" || fall.q.id !== "mechanism" || negative || trouble || misread(tokens) || tokens.some((t) => SIDES[t]) || ids.some((id) => id !== "mechanism" && id !== "details"))
      return drop();
    const next = readWhen(tokens.slice(start + 1), today);
    return { changes: [{ q: fall.q, option: fall.option.id }], when: next?.when, note: "The exact words are kept too" };
  }
  if (!TOGETHER.some((set) => ids.every((id) => set.includes(id)))) return drop();
  if (has("travels") && !loose.some((l) => CUES.travels.includes(l.word) && l.word !== "pain")) return drop();
  // Two different answers to a question that takes one: "seen at uc and er"
  if (ids.some((id) => found.find((f) => f.q.id === id)!.q.kind === "one" && new Set(found.filter((f) => f.q.id === id).map((f) => f.option.id)).size > 1))
    return drop();
  // Words that turn a treatment or a visit into something else: "pain at rest", "has pcp", "to er"
  const typedWord = (...list: string[]) => tokens.some((t) => list.includes(t));
  if (has("treatments") && typedWord("at", "in", "of")) return drop();
  if (has("seen") && (typedWord("has", "have") || (typedWord("to") && !typedWord("went")))) return drop();
  if (has("imaging") && when && !has("seen")) return drop();

  // A stated negative stands alone. "no pain medial" could mean two things.
  if (found.some((f) => f.option.none) && (found.length > 1 || when || negative)) return drop();
  const no = Boolean(negative) || found.some((f) => f.option.none);

  const limits = found.filter((f) => f.q.id === "limits" && !f.option.none);
  if (trouble && !limits.length) return drop();
  if (limits.length && !trouble) {
    const carried = found.length === limits.length && !negative && before?.changes.length && !before.no && before.changes.every((c) => c.q.id === "limits");
    if (!carried) return drop("Start with “diff” or “unable” to record what is hard to do");
  }
  // "diff walking swelling": what comes after the trouble is not clear.
  if (limits.length && trouble && found.at(-1)!.q.id !== "limits") return drop();

  if (negative) {
    if (loose.some((l) => l.word !== "had" && !(trouble && l.word === "with"))) return drop(); // "no swelling with bruising"
    if (found.some((f) => f.q.id === "surgery")) return found.length === 1 ? { changes: [{ q: found[0].q, option: "no-surgery" }], no } : drop();
    // A no to one half of "catching or locking" is not a no to both.
    if (found.some((f) => !f.q.canDeny || (f.option.wide && !f.exact))) return drop();
  }
  if (when) {
    const dated = found.some((f) => f.q.id === "mechanism" && f.option.injury) || has("surgery") || has("seen");
    // "pain x3 wks" and "pain since yesterday" say when it started. "pain today" does not.
    const lasting = ids.length === 1 && found.length === 1 && found[0].option.weak && (when.kind === "ago" || onset || typedWord("since"));
    if (!dated && !lasting) return drop();
    if (has("mechanism") && onset && !(loose.length === 1 && loose[0].word === "x")) return drop();
  }
  // One response, before or after all the treatments it is about
  const responses = found.filter((f) => f.q.id === "response");
  if (responses.length > 1) return drop();
  if (responses.length) {
    const others = found.filter((f) => f.q.id !== "response");
    if (others.some((f) => f.at < responses[0].at) && others.some((f) => f.at > responses[0].at)) return drop();
  }
  return { changes: found.map(({ q, option }) => ({ q, option: option.id, ...(negative ? { deny: true } : {}) })), when, no };
}

// What follows a denial may still belong to it: "denies swelling, stiffness, bruising". It is
// recorded only if it is plainly a statement of its own.
// The same goes for what follows words that were not understood: "allergic to ibuprofen, tylenol".
function standsAlone(tokens: string[], clause: Clause, before: Clause | undefined, denying: boolean): boolean {
  if (tokens.length > 1 && /^(reports?|unable|radiates|radiating|shoots|states|has|c\/o|\+|tried|using|used|taking|took|seen|went|had)$/.test(tokens[0]) || clause.no || clause.same || clause.care) return true;
  if (tokens.some((t) => TROUBLE.has(t))) return !denying;
  if (clause.when) return true; // "x 6 months", "er 12/24"
  const picks = clause.changes.flatMap((c) => ("option" in c ? [c] : []));
  if (picks.length !== clause.changes.length) return true; // "unsure onset"
  if (/^(fell|slipped|twisted|rolled)$/.test(tokens[0])) return true;
  if (picks.some((c) => c.q.id === "response")) return true;
  const place = picks.every((c) => c.q.id === "spots" && !optionOf(c.q, c.option).weak);
  if (!denying) return place;
  // "no injury, lateral": a place cannot be part of a no about the injury
  return place && Boolean(before?.changes.every((c) => c.q.id === "mechanism") && before.changes.length);
}

// The place after "numbness" or "denies n/t". Without one, a denial covers the affected side
// only, and a report of numbness is not recorded until someone says where.
function readSensation(rest: string[], q: Question, negative: boolean): { option: string; used: number } | null {
  let used = 0;
  let side: Side | undefined;
  let limb: string | undefined;
  while (used < rest.length) {
    const w = rest[used];
    if (SIDES[w]) side = SIDES[w];
    else if (w === "either") side = "both";
    else if (LIMB.test(w)) limb = w;
    else if (!FILLER.has(w)) break;
    used++;
    if (limb) break;
  }
  const plural = limb !== undefined && /^(legs|arms|hands|feet|ble|bue)$/.test(limb);
  const ids = q.options.map((o) => o.id);
  const matching = (o: string) => !limb || plural || o.endsWith(limb);
  if (negative) {
    const wide = ids.find((o) => o.startsWith("none-either"));
    const narrow = ids.find((o) => /^none-(left|right|there)/.test(o));
    const option =
      side === "both" || (plural && !side)
        ? wide
        : side
          ? ids.find((o) => o.startsWith(`none-${side}`))
          : (narrow ?? wide);
    return option && matching(option) ? { option, used } : null;
  }
  if (ids.includes("there")) return side || limb ? null : { option: "there", used };
  const wanted = side === "both" || (plural && !side) ? "both-" : side && `${side}-`;
  const option = wanted && ids.find((o) => o.startsWith(wanted));
  return option && matching(option) ? { option, used } : null;
}

// ---- A whole line

export function readLine(line: string, visit: Visit, currentId: string | undefined, today: string): Reading {
  const reading: Reading = { visit, concernId: currentId, items: [], kept: [] };
  let current = currentId && concernOf(visit, currentId) ? currentId : undefined;
  // What comes before any body part belongs to the first concern the line names.
  const waiting: Array<{ text: string; tokens: string[] }> = [];
  let before: Clause | undefined;
  const times: Array<{ id: string; text: string; when: When }> = [];
  let holding = false; // the clause before was not understood
  let elsewhere = false; // that no was about another body part
  let denying = false; // a no that what follows may still belong to
  const given = new Set<string>(); // questions with one answer that this line has answered
  const dated = new Set<string>(); // dates this line has given already

  const put = (id: string, q: Question, answer: Answer | undefined, text: string) => {
    const concern = concernOf(reading.visit, id)!;
    const old = concernOf(visit, id) && answerIn(visit, concernOf(visit, id)!, q);
    if (!answer) return;
    const owner = ownerOf(reading.visit, concern, q.group).id;
    const together = q.group
      ? reading.visit.concerns.filter((c) => c.id !== id && ownerOf(reading.visit, c, q.group).id === owner).map(titleOf)
      : [];
    reading.visit = setAnswer(reading.visit, id, q, { ...answer, line });
    const earlier = reading.items.findIndex((x) => x.concernId === id && x.question === q.label);
    const item: ReadItem = {
      concernId: id,
      concern: titleOf(concern),
      question: q.label,
      text: together.length ? `${text}, for ${together.join(" and ").toLowerCase()} too` : text,
      replaces: Boolean(old && q.kind !== "many"),
    };
    // The treatments may have changed what an earlier response is about.
    const response = q.id === "treatments" && answerIn(reading.visit, concernOf(reading.visit, id)!, { id: "response", group: "care" });
    const shown = reading.items.find((x) => x.concernId === id && x.question === "Did it help");
    if (response && response.each && shown)
      shown.text = Object.entries(response.each).map(([t, r]) => `${optionOf(q, t).label}: ${optionOf(q, r).label.toLowerCase()}`).join(", ");
    if (earlier >= 0) reading.items[earlier] = item;
    else reading.items.push(item);
  };
  const keep = (id: string, text: string, why?: string) => {
    reading.visit = addNote(reading.visit, id, text);
    reading.kept.push({ text, why });
  };

  const apply = (id: string, text: string, tokens: string[]) => {
    if (!tokens.length) return;
    const concern = () => concernOf(reading.visit, id)!;
    if (text.includes("?")) return keep(id, text);
    const clause = readClause(tokens, regionOf(concern().region).say, vocabulary(reading.visit, concern()), before, today);
    const previous = before;
    before = clause;
    const negated = tokens.some((t) => NEGATIVE.has(t) || /^(declin|refus)/.test(t));
    if (!clause.only && (denying || holding) && !standsAlone(tokens, clause, previous, denying)) {
      before = { changes: [], only: true };
      return keep(id, text, denying ? "It follows a denial. Start with “denies” or “reports”" : "It follows words that were not understood. Start with “reports” or “tried”");
    }
    holding = Boolean(clause.only);
    elsewhere = clause.only ? elsewhere || (negated && tokens.some((_, i) => regionAt(tokens, i))) : false;
    const responds = clause.changes.some((c) => c.q.id === "response");
    denying = (clause.no || negated) && !responds ? true : clause.only ? denying : false;
    // "fell yesterday, twisted knee": the line gives two answers to one question.
    const key = (q: Question) => `${ownerOf(reading.visit, concern(), q.group).id}:${q.id}`;
    const single = clause.changes.filter((c) => c.q.kind === "one" && c.q.id !== "response");
    if (single.some((c) => given.has(key(c.q)))) return keep(id, text, "This question has an answer already in this line");
    single.forEach((c) => given.add(key(c.q)));
    if (clause.same) {
      const [other] = relatedTo(reading.visit, concern()).slice(-1);
      if (!other) return keep(id, text);
      reading.visit = share(reading.visit, id, other.id, ["event"]);
      reading.items.push({ concernId: id, concern: titleOf(concern()), question: "Related to", text: `Same event as ${other.title}`, replaces: false });
    }
    if (clause.care) {
      const other = concern().shared.event;
      if (!other) return keep(id, text, "Add “same fall” first");
      reading.visit = share(reading.visit, id, other, ["care"]);
      reading.items.push({ concernId: id, concern: titleOf(concern()), question: "Care", text: `Same care as ${titleOf(concernOf(reading.visit, other)!)}`, replaces: false });
    }
    const live = (name: string) => questionsIn(reading.visit, concern()).find((x) => x.id === name);
    const date = (name: string, when: When) => {
      const q = live(name);
      if (!q || dated.has(`${id}:${name}`)) return false;
      dated.add(`${id}:${name}`);
      put(id, q, { state: "answered", picks: [], when }, describeWhen(when));
      return true;
    };
    const picks = clause.changes.flatMap((c) => ("option" in c && !("deny" in c) ? [{ q: c.q.id, option: c.option }] : []));
    const treated = picks.filter((c) => c.q === "treatments").map((c) => c.option);

    // The ones that decide which questions apply come first.
    for (const change of [...clause.changes].sort((a, b) => rank(a.q) - rank(b.q))) {
      // "unsure when" is about the injury if there was one, and otherwise about the onset.
      const q = live(change.q.id) ?? ("state" in change && change.q.id === "injury-date" ? live("onset") : undefined);
      if (!q) return keep(id, text); // it needs another answer first, such as where images were taken
      const now = answerIn(reading.visit, concern(), q);
      if ("state" in change) put(id, q, { state: change.state, picks: [] }, change.state === "unsure" ? "Unsure" : "Declined");
      else if (q.id === "response") {
        const all = answerIn(reading.visit, concern(), live("treatments")!)!.picks;
        const about = treated.length ? treated : all.filter((t) => !now?.each?.[t]);
        // "massage, no relief" is not about the ice before it.
        if (!about.length || (!treated.length && previous && !previous.changes.some((c) => c.q.id === "treatments"))) {
          keep(id, text); // nothing it could be about
          continue;
        }
        const next = respond(now, all, about, change.option);
        const said = (r: string) => optionOf(q, r).label;
        put(id, q, next, next.each ? Object.entries(next.each).map(([t, r]) => `${optionOf(q, t).label}: ${said(r).toLowerCase()}`).join(", ") : said(change.option));
      } else if ("option" in change) {
        const option = optionOf(q, change.option);
        if (option.weak && now?.picks.length) continue;
        // "ice, nothing tried": the line says both.
        if (option.none && now?.picks.some((p) => p !== option.id) && reading.items.some((x) => x.concernId === id && x.question === q.label)) {
          keep(id, text);
          continue;
        }
        const next = choose(q, now, change.option, { deny: change.deny, toggle: false });
        put(id, q, next, next ? listAnswer(q, next) : "");
      }
    }
    if (clause.when) {
      const about = (name: string) => clause.changes.some((c) => c.q.id === name);
      const name = about("mechanism")
        ? live("injury-date") ? "injury-date" : "onset"
        : about("surgery")
          ? "surgery-date"
          : about("seen") || about("imaging")
            ? "seen-date"
            : clause.onset || about("spots")
              ? "onset"
              : undefined;
      const event = !previous || previous.same || previous.changes.every((c) => c.q.id === "mechanism" || c.q.id === "details");
      const lasting = /^(since|x\d*|for)$/.test(tokens[0]) || /^x\d/.test(tokens[0]); // "x 3 days" is how long, not when it happened
      if (name) {
        if (!date(name, clause.when)) return keep(id, text);
      } else if (previous && (previous.only || (previous.no && !event) || !previous.changes.every((c) => EVENT.has(c.q.id)))) return keep(id, text);
      else if (live("injury-date") && (lasting ? event : !event)) return keep(id, text);
      else if (lasting) {
        if (!date("onset", clause.when)) return keep(id, text);
      } else times.push({ id, text, when: clause.when });
    }
    if (clause.only || clause.note) keep(id, text, clause.note);
  };

  // "l knee and r wrist, fell yesterday" is about both. "swelling" after that could be either.
  let several: string[] = [];
  const applyAll = (text: string, tokens: string[]) => {
    const clause = readClause(tokens, [], vocabulary(reading.visit, concernOf(reading.visit, several[0])!), before, today);
    if (clause.only || clause.same || clause.care || clause.changes.some((c) => c.q.group !== "event" && c.q.group !== "care"))
      return keep(several[0], text, "Say which one");
    const state = { before, denying, holding, elsewhere };
    for (const id of several) {
      ({ before, denying, holding, elsewhere } = state);
      apply(id, text, tokens);
    }
  };

  for (const text of clauses(line)) {
    const tokens = words(text);
    const { found, rest } = describesCurrent(reading.visit, current, tokens)
      ? { found: [], rest: tokens }
      : openingRegions(tokens);
    if (!found.length) {
      if (several.length > 1) applyAll(text, tokens);
      else if (current) apply(current, text, tokens);
      else waiting.push({ text, tokens });
      continue;
    }
    // "denies hip pain, back pain" adds no back. "r hand dominant" and "chest clear" add nothing.
    if (current && (elsewhere || /^(dominant|dominance|handed|fine|ok|okay|clear|normal|good|wnl|unaffected)$/.test(rest[0] ?? ""))) {
      keep(current, text);
      holding = true;
      before = { changes: [], only: true };
      continue;
    }
    // "knee swelling" with both knees open could be either.
    const either = found.find((f) => !f.side && f.region !== "other" && reading.visit.concerns.filter((c) => c.region === f.region).length > 1);
    if (either) {
      const about = reading.visit.concerns.find((c) => c.id === current && c.region === either.region);
      if (!about || found.length > 1) {
        keep(current ?? reading.visit.concerns[0].id, text, "Say which side");
        continue;
      }
      either.side = about.side;
    }
    for (const f of found) {
      current = openConcern(reading, f);
      reading.concernId = current;
      before = undefined;
      denying = holding = elsewhere = false;
      // "r foot pain, r heel pain" is one concern, and the heel is not lost.
      const { area } = concernOf(reading.visit, current)!;
      if (f.area && area !== f.area) keep(current, text);
      for (const w of waiting.splice(0)) apply(current, w.text, w.tokens);
    }
    // "l knee and r wrist hurt" says the same of both.
    const ids = found.map((f) => findConcern(reading.visit, f)!.id);
    for (const id of ids) {
      before = undefined;
      denying = holding = elsewhere = false;
      apply(id, text, rest);
    }
    current = ids[ids.length - 1];
    several = ids;
  }

  // Decided at the end, because "yesterday, slipped on ice" names the day first. The first
  // one counts, and never against a date the line has given in full.
  for (const { id, text, when } of times) {
    const live = questionsIn(reading.visit, concernOf(reading.visit, id)!);
    const q = live.find((x) => x.id === "injury-date") ?? live.find((x) => x.id === "onset")!;
    // "swelling, today" is not said to have started today.
    if (dated.has(`${id}:${q.id}`) || (q.id === "onset" && when.kind === "date" && when.date === today)) {
      keep(id, text);
      continue;
    }
    dated.add(`${id}:${q.id}`);
    put(id, q, { state: "answered", picks: [], when }, describeWhen(when));
  }
  // Without a body part there is nobody's concern to attach the words to.
  if (waiting.length)
    reading.kept.push(...waiting.map((w) => ({ text: w.text, why: "Start with a body part, such as “l knee”" })));
  if (waiting.length && !current) return { ...reading, visit, items: [], concernId: currentId };
  reading.concernId = current;
  return reading;
}

// "back" and "thumb" name a part of the current concern before they name a new one, unless a
// side or "pain" follows them: "l knee, back" is behind the knee, "l knee, back pain" is not.
function describesCurrent(visit: Visit, id: string | undefined, tokens: string[]): boolean {
  const concern = id && concernOf(visit, id);
  if (!concern) return false;
  // "l knee" beside a back is a knee, though "l" alone is the left of it.
  const other = SIDES[tokens[0]] && regionAt(tokens, 0);
  if (other && other.region !== concern.region) return false;
  const lead = tokens.findIndex((t) => t !== "pain" && t !== "in");
  if (tokens[lead] === "back" && tokens[lead + 1] === "of") return true;
  const spot = longest(tokens, 0, regionOf(concern.region).spots);
  // "heel pain" in a foot is the same foot. "l knee, back pain" is not the knee.
  if (spot && regionAt(tokens, 0)?.region === concern.region && !SIDES[tokens[0]]) return true;
  return Boolean(spot && !/^(pain|hurts|ache|injury)$/.test(tokens[spot.to] ?? ""));
}

// After these, a time alone says when it happened or started.
const EVENT = new Set(["mechanism", "details", "spots", "symptoms", "sensation", "travels", "limits"]);

const rank = (q: Question) => ["mechanism", "treatments", "seen", "surgery"].indexOf(q.id) === -1 ? 1 : 0;

function listAnswer(q: Question, a: Answer): string {
  return [
    ...a.picks.map((p) => optionOf(q, p).label),
    ...(a.denied ?? []).map((p) => `No ${q.id === "limits" ? "difficulty: " : ""}${optionOf(q, p).label.toLowerCase()}`),
  ].join(", ");
}

function findConcern(visit: Visit, f: Pick<Found, "region" | "side" | "area">): Concern | undefined {
  return visit.concerns.find(
    (c) =>
      c.region === f.region &&
      (!f.side || !c.side || c.side === f.side) &&
      (f.region !== "other" || c.area === f.area),
  );
}

function openConcern(reading: Reading, f: Found): string {
  const existing = findConcern(reading.visit, f);
  if (existing) {
    if (f.side && !existing.side) reading.visit = setPlace(reading.visit, existing.id, { side: f.side });
    return existing.id;
  }
  const { region, side, area } = f;
  const added = addConcern(reading.visit, { region, side, area });
  reading.visit = added.visit;
  reading.items.push({
    concernId: added.id,
    concern: titleOf(concernOf(added.visit, added.id)!),
    question: "Concern",
    text: regionOf(region).sided && !side ? "Side not given" : "Added",
    replaces: false,
  });
  return added.id;
}
