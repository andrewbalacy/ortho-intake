// What a simulated patient says on the day of the visit. It is not FHIR and not part of the
// chart. Only tests read it for now; the intake engine will be its first user.

export const QUESTIONS = [
  "mechanism",
  "onset",
  "location",
  "symptoms",
  "function",
  "numbness-tingling",
  "prior-history",
] as const;

// "denied" is a negative the patient stated. "not-asked" says nothing about the patient.
export const STATES = ["answered", "denied", "unsure", "declined", "not-asked"] as const;

export type AnswerState = (typeof STATES)[number];
export type Speaker = "patient" | "companion";

export interface Answer {
  question: string;
  state: AnswerState;
  value?: string; // present only when answered
  scope?: string; // what a denial covers, and no more than that
  words?: string; // the original words, if kept
  by?: Speaker; // absent only when not asked
}

export interface Concern {
  id: string;
  primary: boolean;
  region: string;
  side?: "left" | "right" | "both";
  event?: string; // the shared event it came from
  answers: Answer[];
}

export interface Visit {
  id: string;
  patientId: string;
  visitDate: string;
  reason: string; // as given at registration
  events: Array<{ id: string; description: string; date: string }>;
  concerns: Concern[];
  outsideEvaluation: {
    state: AnswerState;
    by?: Speaker;
    facility?: string;
    date?: string;
    records?: Availability;
    imaging?: Array<{
      region: string;
      side?: string;
      taken: AnswerState;
      modality?: string;
      report: Availability;
      images: Availability;
    }>;
  };
  treatments: Array<{ name: string; for: string[]; response: string; by: Speaker }>;
}

export type Availability = "available" | "not-available" | "unknown";

// Every way a visit file contradicts itself or leaves a gap unsaid. Empty when it is sound.
export function visitProblems(visit: Visit): string[] {
  const problems: string[] = [];
  const check = (ok: boolean, problem: string) => {
    if (!ok) problems.push(problem);
  };
  const concerns = visit.concerns.map((c) => c.id);
  const events = visit.events.map((e) => e.id);

  check(new Set(concerns).size === concerns.length, "two concerns share an ID");
  check(visit.concerns.filter((c) => c.primary).length === 1, "not exactly one primary concern");
  for (const e of visit.events)
    check(e.date <= visit.visitDate, `${e.id} is dated after the visit`);

  for (const c of visit.concerns) {
    check(!c.event || events.includes(c.event), `${c.id} names an unknown event`);
    for (const q of QUESTIONS)
      check(c.answers.filter((a) => a.question === q).length === 1, `${c.id}: ${q} not listed once`);
    for (const a of c.answers) {
      const at = `${c.id}: ${a.question}`;
      check((QUESTIONS as readonly string[]).includes(a.question), `${at} is not a question`);
      check(STATES.includes(a.state), `${at} has an unknown state`);
      check((a.state === "answered") === Boolean(a.value), `${at} has a value that does not fit`);
      check(a.state !== "denied" || Boolean(a.scope), `${at} is denied without saying for what`);
      check((a.state === "not-asked") === !a.by, `${at} has a speaker that does not fit`);
      check(a.state !== "not-asked" || !a.words, `${at} was not asked but quotes an answer`);
    }
  }

  const outside = visit.outsideEvaluation;
  check(STATES.includes(outside.state), "outside evaluation has an unknown state");
  check(
    outside.state === "answered" || !(outside.facility || outside.date || outside.imaging),
    "outside evaluation has details without an answer",
  );
  check(!outside.date || outside.date <= visit.visitDate, "outside evaluation is after the visit");
  for (const t of visit.treatments)
    check(
      t.for.length > 0 && t.for.every((id) => concerns.includes(id)),
      `${t.name} is for an unknown concern`,
    );
  return problems;
}
