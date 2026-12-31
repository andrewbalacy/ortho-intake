import type { Finding } from "@/lib/chart/briefing";
import { eitherOf } from "./questions";
import type { Compared, Concern, Outcome, Side, Visit } from "./types";
import { answerIn, questionsIn } from "./visit";

// Compares what the patient denies today with what the chart lists for the same place. It only
// finds words that do not fit together. It never says which source is right, and it changes
// neither the answer nor the chart. The other way round is not a difference: a chart that does
// not mention a problem the patient reports is only incomplete.

export interface Discrepancy {
  concernId: string;
  question: Compared;
  today: string; // what was denied, in words
  records: Array<{ index: number; name: string; status: string; sideRecorded: boolean; confirmed: boolean }>;
  ask: string; // suggested wording for the patient
  outcome?: Outcome; // what they said when asked again
}

// How condition names mention a place. Names are free text, so this is a word match. Words
// that also mean something else are left out rather than guessed at.
const NAMED: Record<string, RegExp> = {
  knee: /\b(knees?|patell(a|ar|ofemoral)|menisc(us|al)|acl|anterior cruciate)\b/,
  shoulder: /\b(shoulders?|rotator cuff|glenohumeral|glenoid)\b/,
  wrist: /\b(wrists?|carpal tunnel|distal radius)\b/,
  hand: /\b(hands?|fingers?|thumbs?)\b/,
  hip: /\b(hips?)\b/,
  foot: /\b(foot|feet|ankles?|heels?|toes?|plantar fasci\w+)\b/,
  elbow: /\b(elbows?|epicondylitis)\b/,
  lumbar: /\b(lumbar|low(er)? back|lumbosacral|sciatica)\b/,
  cervical: /\b(neck|cervical (spine|disc|disk|spondylosis|radiculopathy|stenosis|strain|sprain))\b/,
};
// The word is there, but the name is about something else or not about this patient's past.
const ELSEWHERE: Record<string, RegExp> = {
  cervical: /\b(femoral neck|neck of (the )?femur|surgical neck|radial neck|bladder neck|head and neck)\b/,
  foot: /\b(hand[, ]+foot[, ]+and mouth)\b/,
  hand: /\b(hand[, ]+foot[, ]+and mouth)\b/,
};
const NOT_HISTORY = /\b(family history|no (known )?(history|evidence)|risk of|at risk|screening|rule out|ruled out|suspected|possible|probable|fear of|concern for)\b/;
const OPERATION = /\b(replacement|arthroplasty|arthroscop\w+|surgery|surgical repair|reconstruction|postoperative|post-operative|status post|fixation|osteotomy|meniscectomy|discectomy|laminectomy)\b/;
const INJURY = /\b(fractures?|dislocations?|sprains?|strains?|tears?|ruptures?|injur(y|ies)|contusions?)\b/;

export function sideIn(name: string): Side | undefined {
  const text = name.toLowerCase();
  const left = /\bleft\b/.test(text);
  const right = /\bright\b/.test(text);
  if (/\b(both|bilateral)\b/.test(text) || (left && right)) return "both";
  return left ? "left" : right ? "right" : undefined;
}

function isAbout(name: string, concern: Concern): boolean {
  const text = name.toLowerCase();
  if (NOT_HISTORY.test(text) || !NAMED[concern.region]?.test(text) || ELSEWHERE[concern.region]?.test(text)) return false;
  // A more exact place, such as "thumb", is not the whole hand.
  if (concern.area && !new RegExp(`\\b${concern.area.replace(/s$/, "")}`).test(text)) return false;
  const [there, here] = [sideIn(name), concern.side];
  return !there || !here || there === "both" || here === "both" || there === here;
}

// A condition first recorded with today's problem is today's problem, not an earlier one.
function isEarlier(finding: Finding, began: string | undefined): boolean {
  const onset = finding.condition.onsetDateTime;
  if (!onset || !began) return true;
  const n = Math.min(onset.length, began.length, 10); // compared only as far as both are known
  return onset.slice(0, n) < began.slice(0, n);
}

export function discrepanciesIn(visit: Visit, findings: Finding[], statusOf: (f: Finding) => string): Discrepancy[] {
  return visit.concerns.flatMap((concern) => {
    const questions = questionsIn(visit, concern);
    const answer = (id: string) => {
      const q = questions.find((x) => x.id === id);
      return q && answerIn(visit, concern, q);
    };
    const began = [answer("injury-date"), answer("onset")].map((a) => a?.when).find((w) => w?.kind === "date");
    const about = findings.filter((f) => isAbout(f.name, concern) && isEarlier(f, began?.kind === "date" ? began.date : undefined));
    const place = eitherOf(concern);
    const found: Discrepancy[] = [];
    const add = (question: Compared, today: string, records: Finding[]) => {
      if (!records.length) return;
      found.push({
        concernId: concern.id,
        question,
        today,
        records: records.map((f) => ({
          index: f.index,
          name: f.name,
          status: statusOf(f),
          sideRecorded: Boolean(sideIn(f.name)) || !concern.side,
          confirmed: f.condition.verificationStatus?.coding?.[0]?.code === "confirmed",
        })),
        ask: `The chart lists ${records.map((f) => `“${f.name}”`).join(" and ")}. Has anyone told you about that?`,
        outcome: concern.checked?.[question],
      });
    };

    const prior = answer("prior");
    if (prior?.picks.includes("none-prior")) add("prior", `denies prior problems or injuries of ${place}`, about);
    else if (prior?.denied?.includes("prior-problem") && !prior.picks.length) add("prior", `denies a prior problem with ${place}`, about.filter((f) => !INJURY.test(f.name.toLowerCase())));
    else if (prior?.denied?.includes("prior-injury")) add("prior", `denies a prior injury of ${place}`, about.filter((f) => INJURY.test(f.name.toLowerCase())));
    if (answer("surgery")?.picks.includes("no-surgery"))
      add("surgery", `denies prior surgery on ${place}`, about.filter((f) => OPERATION.test(f.name.toLowerCase())));
    return found;
  });
}

export function recordOutcome(visit: Visit, concernId: string, question: Compared, outcome: Outcome | undefined): Visit {
  return {
    ...visit,
    concerns: visit.concerns.map((c) => {
      if (c.id !== concernId) return c;
      const checked = { ...c.checked };
      if (outcome) checked[question] = outcome;
      else delete checked[question];
      const next = { ...c, checked };
      if (!Object.keys(checked).length) delete (next as Concern).checked;
      return next;
    }),
  };
}

export const LEVELS = {
  open: "Possible discrepancy",
  stands: "Confirmed contradiction",
  unsure: "Discrepancy not resolved",
} as const;
export const levelOf = (d: Discrepancy) => LEVELS[d.outcome ?? "open"];
export const AGAIN: Record<Outcome, string> = {
  stands: "Asked again, the patient still denies it. Both are kept as recorded.",
  unsure: "Asked again, the patient is unsure. Both are kept as recorded.",
};
export const chartSide = (d: Discrepancy): string =>
  d.records
    .map((r) => `${r.name}, ${r.status}${r.sideRecorded ? "" : ", side not given"}${r.confirmed ? "" : ", not recorded as confirmed"}`)
    .join("; ");
// In one sentence, for the text that is handed over.
export const describeDiscrepancy = (d: Discrepancy): string =>
  `${levelOf(d)}: today the patient ${d.today}; the chart lists ${chartSide(d)}.${d.outcome ? ` ${AGAIN[d.outcome]}` : " Not clarified yet."}`;
