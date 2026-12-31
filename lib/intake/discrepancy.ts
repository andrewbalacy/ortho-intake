import type { Finding } from "@/lib/chart/briefing";
import { SIMULATED_TODAY } from "@/lib/simulation/today";
import { eitherOf } from "./questions";
import type { Compared, Concern, Outcome, Side, Visit, When } from "./types";
import { answerIn, questionsIn } from "./visit";
import { daysBefore } from "./when";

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
  knee: /\b(knees?|patell(a|ar|ofemoral)|menisc(us|al)|acl|(anterior|posterior) cruciate)\b/,
  shoulder: /\b(shoulders?|rotator cuff|glenohumeral|glenoid)\b/,
  wrist: /\b(wrists?|carpal tunnel|(distal|lower end of|distal end of) (the )?((left|right) )?(radius|ulna)|colles|smith.?s? fracture)\b/,
  hand: /\b(hands?|fingers?|thumbs?)\b/,
  hip: /\b(hips?)\b/,
  foot: /\b(foot|feet|ankles?|heels?|toes?|plantar fasci\w+)\b/,
  elbow: /\b(elbows?|epicondylitis)\b/,
  lumbar: /\b(lumbar|low(er)? back|lumbosacral|sciatica)\b/,
  cervical: /\b(neck|cervicalgia|cervical (myelopathy|spine|disc|disk|vertebra\w*|intervertebral|spondylosis|radiculopathy|(spinal )?stenosis|strain|sprain))\b/,
};
// The word is there, but the name is about something else.
const ELSEWHERE: Record<string, RegExp> = {
  // Other bones and organs have a neck too.
  cervical: /\b(neck of|femur|femoral|humer(us|al)|fibular?|scapular?|talus|talar|radius|radial|meta(carpal|tarsal)s?|bladder|surgical|anatomical|head and neck)\b/,
  foot: /\b(hand[, ]+foot[, ]+and mouth)\b/,
  hand: /\b(hand[, ]+foot[, ]+and mouth)\b/,
};
// Not about this patient's past: a negative, a suspicion, a plan or a relative.
const NOT_HISTORY =
  /^(no|without|absence of|denies|negative|awaiting|waiting for|candidate for|planned|scheduled|referral)\b|\b(planned|scheduled)$|\b(no (known )?(history|evidence)|negative for|risk of|at risk|screening|rule out|ruled out|suspected|possible|probable|fear of|concern for|family|father|mother|brother|sister|parent|sibling|maternal|paternal)\b/;
const OPERATION =
  /\b(replacement|arthroplasty|arthroscop\w+|surgery|repair|reconstruction|postoperative|post-operative|status post|fixation|osteotomy|meniscectomy|discectomy|laminectomy|prosthesis|artificial)\b/;
const NO_OPERATION =
  /\b(awaiting|waiting for|candidate for|planned|scheduled|referral|without surgery|non-?surgical|nonoperative|(declined|refused) (\w+ ){0,3}(surgery|replacement|repair))\b|\b(surgery|replacement|repair)[, ]+(is |was )?(not required|not indicated|declined|refused)$/;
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

// The first day a time could mean. "About 2 weeks ago" is not exact, so it reaches back half
// as far again. Without a number it could be anything short of the next unit, and "years ago" has no limit.
function earliest(when: When): string | undefined {
  if (when.kind === "ago" && when.unit === "year" && !when.count) return undefined;
  if (when.kind === "date") return when.date;
  if (when.kind === "span") return when.span === "past-week" ? daysBefore(SIMULATED_TODAY, 7) : undefined;
  const days = { day: 1, week: 7, month: 31, year: 366 }[when.unit];
  const without = { day: 14, week: 62, month: 366, year: 0 }[when.unit];
  return daysBefore(SIMULATED_TODAY, when.count ? Math.ceil(when.count * days * 1.5) : without);
}

export function discrepanciesIn(visit: Visit, findings: Finding[], statusOf: (f: Finding) => string): Discrepancy[] {
  return visit.concerns.flatMap((concern) => {
    const questions = questionsIn(visit, concern);
    const answer = (id: string) => {
      const q = questions.find((x) => x.id === id);
      return q && answerIn(visit, concern, q);
    };
    const began = [answer("injury-date"), answer("onset")].map((a) => a?.when).find(Boolean);
    const about = findings.filter((f) => isAbout(f.name, concern));
    const earlier = about.filter((f) => isEarlier(f, began && earliest(began)));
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
    const injury = (f: Finding) => INJURY.test(f.name.toLowerCase());
    const no = { problem: prior?.denied?.includes("prior-problem"), injury: prior?.denied?.includes("prior-injury") };
    if (prior?.picks.includes("none-prior")) add("prior", `denies prior problems or injuries of ${place}`, earlier);
    else if (no.problem && no.injury) add("prior", `denies a prior problem or injury of ${place}`, earlier);
    else if (no.problem) add("prior", `denies a prior problem with ${place}`, earlier.filter((f) => !injury(f)));
    else if (no.injury) add("prior", `denies a prior injury of ${place}`, earlier.filter(injury));
    if (answer("surgery")?.picks.includes("no-surgery"))
      add("surgery", `denies prior surgery on ${place}`, about.filter((f) => OPERATION.test(f.name.toLowerCase()) && !NO_OPERATION.test(f.name.toLowerCase())));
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
