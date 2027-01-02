import { describeMarker, markersAside, markersIn, unclearTravel, unfelt } from "./body/markers";
import { optionOf, placeOf, questionOf, titleOf, type Question } from "./questions";
import type { Answer, Concern, Group, Informant, Registration, Visit } from "./types";
import { answerIn, conflictsIn, lacksSide, needsRelation, openQuestions, ownerOf, questionsIn, setAside } from "./visit";
import { describeWhen } from "./when";

// The running review of what was collected. Fixed sentence patterns fill in recorded answers,
// and nothing else: a question without an answer appears only under "Not asked".

export interface Line {
  question: string; // leads back to the answer
  text: string;
  kind: "reported" | "denied" | "uncertain";
  words?: string; // the patient's words or the note beside the choice
  typed?: string; // the shorthand it came from
  confirmed?: true; // the front desk's words, confirmed during rooming
  group?: Group; // shared with other concerns
}

export interface ConcernPreview {
  id: string;
  title: string;
  primary: boolean;
  lines: Line[];
  notes: Concern["notes"];
  open: Array<{ id: string; topic: string }>; // not asked
  conflicts: Array<{ question: string; text: string }>; // answers and body map that cannot both be right
  unfelt?: number; // a place on the body map without anything felt there
  unclear?: number; // several symptoms at a place, and nobody has said which of them travels
  noSide: boolean; // a side is needed and was not given
  unrelated: boolean; // nobody has said whether it is related to the others
  sharedWith: Partial<Record<Group, string>>;
  aside: Array<{ id: string; text: string }>;
  sideConflict?: string; // the front desk and the rooming answers name different sides
}

export interface Preview {
  informant?: string;
  concerns: ConcernPreview[]; // the primary concern first
  answered: number;
  open: number;
}

export const INFORMANTS: Record<Informant, string> = {
  patient: "the patient",
  parent: "a parent or guardian",
  other: "someone else with the patient",
};

export const lower = (text: string) => (/^(X-ray|MRI|CT|Tylenol)/.test(text) ? text : text[0].toLowerCase() + text.slice(1));
const sentence = (text: string) => text[0].toUpperCase() + text.slice(1) + (/[.!?”]$/.test(text) ? "" : ".");
export const join = (items: string[], word = "and") =>
  items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} ${word} ${items.at(-1)}`;

const optionText = (q: Question, id: string) => {
  const o = optionOf(q, id);
  return o.text ?? lower(o.label);
};

export function describeAnswer(q: Question, a: Answer): string {
  if (a.state === "unsure") return `${sentence(q.topic).slice(0, -1)}: unsure`;
  if (a.state === "declined") return `${sentence(q.topic).slice(0, -1)}: declined to answer`;
  if (a.when) return `${q.lead} ${describeWhen(a.when)}`;
  const chosen = a.picks.map((id) => optionOf(q, id));
  const denial = chosen.find((o) => o.none);
  if (denial) return denial.text ?? denial.label;
  const named = chosen.map((o) => o.text ?? lower(o.label));
  const parts: string[] = [];
  if (named.length) parts.push(q.lead ? `${q.lead}${/patient|result|today$/.test(q.lead) ? ":" : ""} ${join(named)}` : join(chosen.map((o) => o.text ?? o.label)));
  if (a.denied?.length) {
    const no = join(a.denied.map((id) => lower(optionOf(q, id).label)), "or");
    const verb = q.id === "limits" ? "denies difficulty with" : "denies";
    parts.push(parts.length ? `${verb} ${no}` : sentence(`${verb} ${no}`).slice(0, -1));
  }
  return parts.join(", ");
}

// Treatments and what came of them read as one line, one for each response.
function describeTreatments(q: Question, a: Answer, responses: Question | undefined, r: Answer | undefined): string {
  const tried = describeAnswer(q, a);
  if (!responses || !r || r.state !== "answered") return tried;
  if (!tried) return r.picks.length ? `Tried, with ${lower(optionOf(responses, r.picks[0]).label)}` : tried;
  const say = (id: string) => lower(optionOf(responses, id).label);
  if (r.each) {
    const items = a.picks.map((id) => {
      const name = optionOf(q, id);
      const own = r.each?.[id];
      return `${lower(name.text ?? name.label)} (${own ? say(own) : "response not asked"})`;
    });
    return `Tried ${join(items)}`;
  }
  return r.picks.length ? `${tried}, ${say(r.picks[0])}` : tried;
}

// The answers in effect for one concern, shared ones included.
export function linesOf(visit: Visit, concern: Concern): Line[] {
  const questions = questionsIn(visit, concern);
  const answer = (id: string) => {
    const q = questions.find((x) => x.id === id);
    return q && answerIn(visit, concern, q);
  };
  const lines: Line[] = [];
  for (const q of questions) {
    const a = answerIn(visit, concern, q);
    if (!a) continue;
    // Said by the line above it.
    if (q.id === "details" && a.state === "answered" && answer("mechanism")?.picks.length && !a.words) continue;
    const response = q.id === "response" && answer("treatments")?.state === "answered" && a.state === "answered";
    if (response && !a.words) continue;

    let text = describeAnswer(q, a);
    if (q.id === "mechanism") {
      const more = answer("details");
      const details = questions.find((x) => x.id === "details");
      if (details && more?.picks.length && a.state === "answered")
        text += `, ${join(more.picks.map((id) => optionText(details, id)))}`;
    }
    if (q.id === "treatments")
      text = describeTreatments(q, a, questions.find((x) => x.id === "response"), answer("response"));
    if (!text && a.words) text = q.lead ?? sentence(q.topic).slice(0, -1);
    lines.push({
      question: q.id,
      text: a.words ? text : sentence(text),
      kind: a.state === "answered" ? "reported" : a.state === "denied" ? "denied" : "uncertain",
      words: a.words,
      typed: a.line,
      confirmed: a.confirmed,
      group: q.group && concern.shared[q.group] ? q.group : undefined,
    });
  }
  return lines;
}

// What was marked on the body map, one line for each place.
export const MAP = "map";
const mapLines = (concern: Concern): Line[] =>
  markersIn(concern).map((m) => ({ question: `${MAP}-${m.id}`, text: sentence(`On the body map: ${describeMarker(m)}`), kind: m.symptoms.length ? "reported" : "uncertain" }));

export function buildPreview(visit: Visit, registration?: Registration, mentioned?: Concern["region"][]): Preview {
  const ordered = [...visit.concerns].sort(
    (a, b) => Number(b.id === visit.primary) - Number(a.id === visit.primary),
  );
  const concerns = ordered.map((c): ConcernPreview => {
    const sharedWith = Object.fromEntries(
      (["event", "care"] as const)
        .filter((g) => c.shared[g])
        .map((g) => [g, titleOf(ownerOf(visit, c, g))]),
    );
    return {
      id: c.id,
      title: titleOf(c),
      primary: c.id === visit.primary,
      lines: [...linesOf(visit, c), ...mapLines(c)],
      notes: c.notes,
      open: openQuestions(visit, c).map((q) => ({ id: q.id, topic: q.topic })),
      conflicts: conflictsIn(visit, c),
      unfelt: unfelt(c)[0]?.id,
      unclear: unclearTravel(c)[0]?.id,
      noSide: lacksSide(c),
      unrelated: needsRelation(visit, c),
      sharedWith,
      aside: [
        ...setAside(visit, c).map(({ id, answer }) => ({ id, text: describeAside(c, id, answer) })),
        ...markersAside(c).map((m) => ({ id: `${MAP}-${m.id}`, text: `on the body map, ${describeMarker(m)}` })),
      ],
      sideConflict:
        registration?.side && mentioned?.includes(c.region) && c.side && c.side !== registration.side
          ? `The front desk wrote ${registration.side}. Recorded in rooming: ${placeOf(c)}.`
          : undefined,
    };
  });
  return {
    informant: visit.informant && INFORMANTS[visit.informant],
    concerns,
    answered: concerns.reduce((n, c) => n + c.lines.length, 0),
    open: concerns.reduce((n, c) => n + c.open.length, 0),
  };
}

function describeAside(concern: Concern, id: string, a: Answer): string {
  const q = questionOf({ ...concern, ...(a.place ? { side: undefined, area: undefined, ...a.place } : {}) }, id);
  const text =
    a.each
      ? join(Object.entries(a.each).map(([t, r]) => `${lower(optionOf(q, t).label)} ${lower(optionOf(q, r).label)}`))
      : describeAnswer(q, a);
  return [text || q.label, a.words && `“${a.words}”`].filter(Boolean).join(" ");
}
