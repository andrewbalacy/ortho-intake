import { REGIONS, regionOf } from "./regions";
import type { Answer, Concern, Group, Side } from "./types";

// Every question of the intake, in the order staff room a patient. The screens, the
// shorthand and the preview all read this list. None of them knows a region or a question.

export interface Option {
  id: string;
  label: string;
  short?: string; // where the question is plain from the row it stands in
  text?: string; // in the review, when the label does not read well there
  hpi?: string; // in the HPI: the orthopedic term for the same thing, never a wider or narrower one
  say?: string[]; // other ways to type it
  none?: true; // a negative the patient stated. "text" says exactly what it covers
  only?: true; // cannot stand beside other options
  wide?: true; // covers more than some of its words, so a no to those words is not a no to it
  weak?: true; // typed beside a more exact option, it adds nothing
  injury?: true; // a mechanism that has an injury date
  details?: Option[]; // offered once this is chosen
}

export const STEPS = [
  { id: "what", label: "Mechanism", icon: "event" },
  { id: "when", label: "Date and onset", icon: "when" },
  { id: "where", label: "Location", icon: "where" },
  { id: "symptoms", label: "Symptoms and function", icon: "symptoms" },
  { id: "tried", label: "Treatments tried", icon: "tried" },
  { id: "before", label: "Prior care", icon: "before" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

// Labels are for staff, in the words of a chart. "ask" is for the patient, in plain ones.

// Quick Capture on a phone shows steps that are asked in one breath on one screen.
export const PADS: Array<{ id: string; label: string; short?: string; steps: StepId[] }> = [
  { id: "event", label: "Injury", steps: ["what", "when"] },
  { id: "body", label: "Symptoms", steps: ["where", "symptoms"] },
  { id: "tried", label: "Treatments tried", short: "Treatments", steps: ["tried"] },
  { id: "before", label: "Prior care", steps: ["before"] },
];

export interface Question {
  id: string;
  step: StepId;
  label: string;
  topic: string; // in "Not asked: ..." and "...: unsure"
  ask: string; // suggested wording
  kind: "one" | "many" | "when" | "text";
  options: Option[];
  lead?: string; // before the choices in the preview
  group?: Group; // may be shared by concerns
  optional?: true; // a follow-up nobody is told is missing
  tucked?: true; // in Quick Capture, one press away until it is answered
  canDeny?: true; // single options can be denied
  say?: string[]; // names of the question in shorthand
}

const INJURY_DETAILS: Option[] = [
  { id: "sport", label: "Sports", text: "playing sports", hpi: "while playing sports", say: ["sports", "sport", "basketball", "soccer", "football", "volleyball"] },
  { id: "work", label: "Work", text: "at work", say: ["on the job"] },
];

export const MECHANISMS: Option[] = [
  {
    id: "fall",
    label: "Fall",
    text: "Fell",
    hpi: "a fall",
    injury: true,
    say: ["fell", "slipped", "slip", "fell down"],
    details: [
      { id: "on-ice", label: "On ice", text: "on ice", say: ["ice", "icy"] },
      { id: "tripped", label: "Tripped" },
      { id: "stairs-fall", label: "Stairs", text: "on stairs", say: ["down stairs", "down the stairs"] },
      { id: "height", label: "Height", text: "from a height", say: ["off a ladder", "off ladder"] },
      ...INJURY_DETAILS,
    ],
  },
  { id: "twist", label: "Twist", text: "Twisted it", hpi: "a twisting injury", injury: true, say: ["twisted", "rolled"], details: INJURY_DETAILS },
  { id: "hit", label: "Direct hit", text: "Direct hit", hpi: "a direct blow", injury: true, say: ["hit", "struck", "bumped", "jammed", "stubbed"], details: INJURY_DETAILS },
  { id: "lift", label: "Lifting", text: "Lifting or reaching", hpi: "lifting or reaching", injury: true, say: ["lifted", "reached"], details: INJURY_DETAILS },
  { id: "vehicle", label: "Vehicle", text: "Vehicle accident", hpi: "a vehicle accident", injury: true, say: ["mva", "mvc", "car accident", "vehicle accident"] },
  { id: "overuse", label: "Overuse", text: "Reports repeated use", say: ["repetitive", "repeated use"] },
  {
    id: "no-injury",
    label: "No injury",
    none: true,
    text: "Denies injury",
    say: ["no known injury", "nki", "atraumatic", "no trauma", "denies injury", "denies trauma", "denies any injury"],
  },
  {
    id: "ongoing",
    label: "No new injury",
    none: true,
    text: "Denies a new injury",
    say: ["denies new injury"],
  },
  { id: "after-surgery", label: "After surgery", text: "Concern after surgery", say: ["postop", "post op", "s/p surgery"] },
];

// Plain answers the front desk records that the rooming list has no choice for. They are shown
// where they were given and not offered otherwise. "No known injury" is not a denied injury.
const FROM_DESK: Record<string, Option[]> = {
  mechanism: [
    { id: "jammed", label: "Jammed", text: "Jammed it", hpi: "a jamming injury", injury: true },
    { id: "other-injury", label: "Other injury", text: "Another kind of injury", hpi: "an injury (type not recorded)", injury: true },
    { id: "no-known-injury", label: "No known injury", text: "Reports no known injury" },
  ],
  seen: [{ id: "seen-somewhere", label: "Seen, place not known", text: "an outside location (name not recorded)" }],
};

const TREATMENTS: Option[] = [
  { id: "ice", label: "Ice", say: ["icing", "iced"] },
  { id: "heat", label: "Heat", say: ["heating pad"] },
  { id: "tylenol", label: "Tylenol", text: "Tylenol", say: ["apap", "acetaminophen", "tyl"] },
  { id: "ibuprofen", label: "Ibuprofen", say: ["ibu", "advil", "motrin"] },
  { id: "naproxen", label: "Naproxen", say: ["aleve"] },
  { id: "brace", label: "Brace or wrap", text: "a brace or wrap", say: ["brace", "wrap", "splint", "sling", "ace wrap", "sleeve"] },
  { id: "rest", label: "Rest", say: ["resting"] },
  { id: "therapy", label: "Therapy or exercise", say: ["physical therapy", "therapy", "stretching", "exercises"] },
  { id: "injection", label: "Injection", say: ["injections", "cortisone"] },
  { id: "nothing", label: "Nothing yet", none: true, text: "Has not tried anything", say: ["nothing tried", "no treatment", "no tx", "tried nothing"] },
];

const RESPONSES: Option[] = [
  { id: "good", label: "Good relief", short: "Good", say: ["good", "helped a lot"] },
  { id: "some", label: "Some relief", short: "Some", say: ["mild relief", "some help"] },
  { id: "minimal", label: "Minimal relief", short: "Minimal", say: ["min relief", "little relief", "minimal"] },
  { id: "no-relief", label: "No relief", short: "None", say: ["no help", "without relief", "no improvement"] },
  { id: "worse", label: "Made it worse", short: "Worse" },
];

const PLACES: Option[] = [
  { id: "urgent-care", label: "Urgent care", text: "an urgent care clinic", say: ["uc"] },
  { id: "emergency", label: "Emergency room", text: "an emergency room", say: ["er", "ed", "emergency", "emergency department"] },
  { id: "other-clinic", label: "Another clinic", text: "another clinic", say: ["pcp", "primary care", "another office", "other clinic"] },
  { id: "surgeon", label: "Their surgeon", text: "the surgeon’s office", say: ["surgeon", "surgeons office"] },
  { id: "not-seen", label: "Not seen", none: true, text: "Denies outside evaluation for this", say: ["not seen elsewhere", "not evaluated"] },
];

export interface Asked {
  concern: Concern;
  answer: (id: string) => Answer | undefined; // the answer in effect, shared ones included
}

const sideWord = (side: Side) => (side === "both" ? "both" : side);
const plurals = { leg: "legs", foot: "feet", arm: "arms", hand: "hands" };
type Limb = keyof typeof plurals;

// Where numbness is felt, and what a "no" covers. The IDs name the body side itself, so a
// recorded answer keeps its meaning if the side of the concern is corrected later.
function limbOptions(limb: Limb, side: Side | undefined, what: string): Option[] {
  const none = (id: string, where: string): Option => ({
    id: `none-${id}-${limb}`,
    label: `None in ${where}`,
    none: true,
    text: `Denies ${what} in ${where}`,
  });
  const one = side === "left" || side === "right" ? side : undefined;
  const other = one === "left" ? "right" : "left";
  const felt = (s: "left" | "right"): Option => ({ id: `${s}-${limb}`, label: `${s === "left" ? "Left" : "Right"} ${limb}` });
  return [
    ...(one ? [none(one, `the ${one} ${limb}`)] : []),
    none("either", `either ${limb}`),
    ...(one ? [felt(one)] : [felt("left"), felt("right")]),
    { id: `both-${plurals[limb]}`, label: `Both ${plurals[limb]}` },
    ...(one ? [felt(other)] : []),
  ].slice(0, 4);
}

const GENERAL_SPOTS: Option[] = [
  { id: "all-over", label: "All over", only: true, say: ["diffuse", "generalized", "everywhere"], text: "all over" },
  { id: "one-spot", label: "No exact spot", only: true, weak: true, say: ["pain", "hurts", "hurt", "painful", "sore", "soreness", "aching", "ache"], text: "exact spot not recorded" },
  { id: "no-pain", label: "No pain", none: true, text: "Denies pain", say: ["denies pain"] },
];

const injuryOf = (a: Answer | undefined): Option | undefined =>
  [...MECHANISMS, ...FROM_DESK.mechanism].find((m) => m.injury && a?.picks.includes(m.id));

const isPlural = (noun: string) => noun === "feet" || (noun.endsWith("s") && noun !== "pelvis");
const severalOf = (noun: string) =>
  isPlural(noun) || noun === "pelvis" ? noun : ({ "foot or ankle": "feet or ankles", foot: "feet", calf: "calves" }[noun] ?? `${noun}s`);

export function titleOf(c: Pick<Concern, "region" | "side" | "area">): string {
  if (c.side === "both" && c.area === "finger") return "Fingers of both hands"; // not "both fingers"
  const noun = c.area ?? regionOf(c.region).noun;
  const many = c.side === "both" ? severalOf(noun) : noun;
  const text = c.side ? `${sideWord(c.side)} ${many}` : noun;
  return text[0].toUpperCase() + text.slice(1);
}
export const placeOf = (c: Pick<Concern, "region" | "side" | "area">): string => {
  const title = titleOf(c);
  const text = title[0].toLowerCase() + title.slice(1);
  return c.side === "both" ? text : `the ${text}`;
};

// The same in a denial. "Denies surgery on both knees" could be read as surgery on one.
export function eitherOf(c: Pick<Concern, "region" | "side" | "area">): string {
  if (c.side !== "both") return placeOf(c);
  const noun = c.area ?? regionOf(c.region).noun;
  if (noun === "finger") return "the fingers of either hand";
  return isPlural(noun) ? `the ${noun} on either side` : `either ${noun}`;
}

// The questions that apply to one concern now, in order. Follow-ups appear and disappear
// with the answers they depend on.
export function questionsFor({ concern, answer }: Asked): Question[] {
  const region = regionOf(concern.region);
  const place = placeOf(concern);
  const { side } = concern;
  const mechanism = answer("mechanism");
  const injury = injuryOf(mechanism);
  const tried = answer("treatments");
  const seen = answer("seen");
  const q: Question[] = [];

  q.push({
    id: "mechanism",
    step: "what",
    label: "Mechanism",
    topic: "what happened",
    ask: "What happened? Was there an injury, or did it come on by itself?",
    kind: "one",
    options: MECHANISMS,
    group: "event",
    say: ["mechanism", "how it happened"],
  });
  if (injury?.details)
    q.push({
      id: "details",
      step: "what",
      label: "Injury details",
      topic: "more about the injury",
      ask: "How did it happen exactly?",
      kind: "many",
      options: injury.details,
      group: "event",
      optional: true,
    });
  if (mechanism?.picks.includes("after-surgery"))
    q.push({
      id: "since-surgery",
      step: "what",
      label: "New injury since the surgery",
      topic: "a new injury since the surgery",
      ask: "Any fall or injury since the surgery?",
      kind: "one",
      options: [
        { id: "none-since", label: "None since", none: true, text: "Denies a fall or injury since surgery" },
        { id: "yes-since", label: "Yes", text: "Reports a new injury since surgery" },
      ],
      group: "event",
    });
  if (injury)
    q.push({
      id: "injury-date",
      step: "when",
      label: "Injury date",
      topic: "injury date",
      ask: "When did it happen?",
      kind: "when",
      options: [],
      lead: "Injury date",
      group: "event",
      say: ["injury date", "when"],
    });
  // Never the same thing as an injury date. Both can be recorded, and neither fills the other.
  q.push({
    id: "onset",
    step: "when",
    label: "Symptom onset",
    topic: "when symptoms started",
    ask: injury ? "Did you feel it right away, or did it start later?" : "When did you first notice it?",
    kind: "when",
    options: [],
    lead: "Symptoms started",
    say: ["onset", "start", "when"],
    ...(injury ? { optional: true, tucked: true } : {}),
  });

  if (side === "both")
    q.push({
      id: "worse-side",
      step: "where",
      label: "Worse side",
      topic: "which side is worse",
      ask: "Is one side worse than the other?",
      kind: "one",
      options: [
        { id: "worse-left", label: "Left worse", text: "Left worse than right", say: ["l worse than r", "left worse than right", "l worse"] },
        { id: "worse-right", label: "Right worse", text: "Right worse than left", say: ["r worse than l", "right worse than left", "r worse"] },
        { id: "worse-same", label: "About the same", text: "Both sides about the same" },
      ],
    });
  q.push({
    id: "spots",
    step: "where",
    label: "Pain location",
    topic: "where it hurts",
    ask: "Can you point to where it hurts?",
    kind: "many",
    options: [...region.spots, ...GENERAL_SPOTS],
    lead: "Pain:",
    say: ["location"],
  });

  q.push({
    id: "symptoms",
    step: "symptoms",
    label: "Associated symptoms",
    topic: "other symptoms",
    ask: "Have you noticed anything else, such as swelling or stiffness?",
    kind: "many",
    options: region.symptoms,
    lead: "Reports",
    canDeny: true,
  });
  q.push({
    id: "limits",
    step: "symptoms",
    label: "Functional limitations",
    topic: "what is hard to do",
    ask: "What is hard to do because of it?",
    kind: "many",
    options: [
      ...region.limits,
      { id: "no-limits", label: "No trouble", none: true, text: "Denies trouble with activities", say: ["no limitations"] },
    ],
    lead: "Difficulty with",
    canDeny: true,
  });
  if (region.travels) {
    const limb = region.travels;
    q.push({
      id: "travels",
      step: "symptoms",
      label: `Radiating pain, ${limb}`,
      topic: `pain going down the ${limb}s`,
      ask: `Does the pain go down either ${limb}?`,
      kind: "one",
      options: limbOptions(limb, undefined, "pain going down").map((o) =>
        o.none ? { ...o, label: `Neither ${limb}`, text: `Denies pain going down either ${limb}` } : o,
      ),
      lead: "Pain goes down",
    });
  }
  const limb = region.limb;
  q.push(
    limb
      ? {
          id: "sensation",
          step: "symptoms",
          label: "Numbness or tingling",
          topic: `numbness or tingling in the ${plurals[limb]}`,
          ask: `Any numbness or tingling in ${region.sided && side && side !== "both" ? `your ${side} ${limb}, or the other one` : `either ${limb}`}?`,
          kind: "one",
          options: limbOptions(limb, region.sided ? side : undefined, "numbness or tingling"),
          lead: "Numbness or tingling in",
          say: ["numbness or tingling", "numbness tingling", "numbness and tingling", "n/t", "numbness", "tingling", "numb", "paresthesia"],
        }
      : {
          id: "sensation",
          step: "symptoms",
          label: "Numbness or tingling",
          topic: "numbness or tingling",
          ask: "Any numbness or tingling there?",
          kind: "one",
          options: [
            { id: "none-there", label: "None there", none: true, text: "Denies numbness or tingling in the area" },
            { id: "there", label: "Yes, there", text: "the area" },
          ],
          lead: "Numbness or tingling in",
          say: ["numbness or tingling", "n/t", "numbness", "tingling"],
        },
  );

  q.push({
    id: "treatments",
    step: "tried",
    label: "Treatments tried",
    topic: "what was tried",
    ask: "What have you tried for it so far?",
    kind: "many",
    options: TREATMENTS,
    lead: "Tried",
    group: "care",
  });
  if (tried && tried.state === "answered")
    q.push({
      id: "response",
      step: "tried",
      label: "Response to treatment",
      topic: "whether treatment helped",
      ask: "Did any of that help?",
      kind: "one",
      options: RESPONSES,
      lead: "Response",
      group: "care",
      say: ["relief"],
    });

  q.push({
    id: "prior",
    step: "before",
    label: "Prior history",
    topic: "prior problems or injuries there",
    ask: `Before this, any problems or injuries with ${place}?`,
    kind: "many",
    options: [
      { id: "none-prior", label: "None", none: true, text: `Denies prior problems or injuries of ${eitherOf(concern)}`, say: ["no prior problems", "no prior problems or injuries", "no history", "no hx", "no pmh"] },
      { id: "prior-problem", label: "Prior problem", say: ["prior problems", "earlier problem"] },
      { id: "prior-injury", label: "Prior injury", say: ["prior injuries", "previous injury", "earlier injury"] },
    ],
    lead: "Reports",
    canDeny: true,
  });
  q.push({
    id: "surgery",
    step: "before",
    label: "Prior surgery",
    topic: "prior surgery there",
    ask: `Any surgery on ${place}?`,
    kind: "one",
    options: [
      { id: "no-surgery", label: "None", none: true, text: `Denies prior surgery on ${eitherOf(concern)}`, say: ["no prior surgery", "no surgery", "no surgeries", "denies surgery", "denies prior surgery"] },
      { id: "had-surgery", label: "Had surgery", text: `Reports prior surgery on ${place}`, say: ["prior surgery", "previous surgery", "surgery"] },
    ],
    say: ["surgery"],
  });
  if (answer("surgery")?.picks.includes("had-surgery"))
    q.push({
      id: "surgery-date",
      step: "before",
      label: "Surgery date",
      topic: "surgery date",
      ask: "When was the surgery, and what was done?",
      kind: "when",
      options: [],
      lead: "Surgery date",
    });
  q.push({
    id: "seen",
    step: "before",
    label: "Outside evaluation",
    topic: "whether evaluated elsewhere",
    ask: "Has anyone else looked at this already?",
    kind: "one",
    options: PLACES,
    lead: "Evaluated at",
    group: "care",
  });
  if (seen?.picks.length && seen.state === "answered") {
    q.push({
      id: "seen-date",
      step: "before",
      label: "Evaluation date",
      topic: "date of the outside evaluation",
      ask: "When were you there?",
      kind: "when",
      options: [],
      lead: "Outside evaluation",
      group: "care",
      optional: true,
      tucked: true,
    });
    q.push({
      id: "imaging",
      step: "before",
      label: "Outside imaging",
      topic: `images taken of ${place}`,
      ask: `Did they take any pictures of ${place}?`,
      kind: "many",
      options: [
        { id: "xray", label: "X-ray", text: "X-ray", say: ["xr", "xrays", "x-rays", "xray", "x ray"] },
        { id: "mri", label: "MRI", text: "MRI" },
        { id: "ct", label: "CT", text: "CT" },
        { id: "no-imaging", label: "None taken", none: true, text: `Reports no images taken of ${eitherOf(concern)}`, say: ["no imaging", "no xr", "no xray", "no x-ray", "no xrays", "no x-rays"] },
      ],
      lead: `Images of ${place} reported by the patient`,
      say: ["imaging", "images"],
    });
    q.push({
      id: "records",
      step: "before",
      label: "Outside records",
      topic: "whether a report or disc is here",
      ask: "Did you bring a report or a disc?",
      kind: "many",
      options: [
        { id: "report", label: "Report", say: ["has report", "brought report"] },
        { id: "disc", label: "Disc", say: ["has disc", "brought disc", "cd", "has cd"] },
        { id: "nothing-here", label: "Neither", only: true, text: "neither a report nor a disc", say: ["no records", "nothing brought"] },
      ],
      lead: "Brought today",
      group: "care",
    });
    q.push({
      id: "told",
      step: "before",
      label: "What they were told",
      topic: "what they were told",
      ask: "What did they tell you?",
      kind: "text",
      options: [],
      lead: "Patient’s account of what they were told, not a reviewed result",
      group: "care",
      optional: true,
      tucked: true,
    });
  }
  return q;
}

// Every question a concern could have, whatever has been answered. Shorthand reads its words
// from this, and set-aside answers their names.
export function allQuestionsFor(concern: Concern): Question[] {
  const every = (mechanism: string) =>
    questionsFor({
      concern,
      answer: (id) => {
        const pick = { mechanism, treatments: "ice", seen: "urgent-care", surgery: "had-surgery", onset: "" }[id];
        return pick === undefined ? undefined : { state: "answered", picks: [pick] };
      },
    });
  const list = every("fall");
  return [...list, ...every("after-surgery").filter((q) => !list.some((x) => x.id === q.id))];
}

// Every option there is, so that a recorded answer can be read after the region or side of
// its concern is corrected.
const LIBRARY = new Map<string, Option>();
for (const region of REGIONS)
  for (const side of ["left", "right", "both", undefined] as const)
    for (const q of allQuestionsFor({ id: "", region: region.id, side, answers: {}, shared: {}, notes: [] }))
      for (const o of q.options) if (!LIBRARY.has(o.id)) LIBRARY.set(o.id, o);

// Any question by its ID, for an answer whose question no longer applies.
const QUESTIONS = new Map<string, Question>();
for (const [region, side] of [["knee", "left"], ["knee", "both"], ["lumbar", undefined]] as const)
  for (const q of allQuestionsFor({ id: "", region, side, answers: {}, shared: {}, notes: [] }))
    if (!QUESTIONS.has(q.id)) QUESTIONS.set(q.id, q);
const CHOICES = new Map<string, Set<string>>();
for (const region of REGIONS)
  for (const side of ["left", "right", "both", undefined] as const)
    for (const q of allQuestionsFor({ id: "", region: region.id, side, answers: {}, shared: {}, notes: [] }))
      CHOICES.set(q.id, new Set([...(CHOICES.get(q.id) ?? []), ...q.options.map((o) => o.id)]));
for (const [question, options] of Object.entries(FROM_DESK))
  for (const o of options) {
    LIBRARY.set(o.id, o);
    CHOICES.get(question)!.add(o.id);
  }
// Whether an option belongs to a question, in any region and for any side.
export const isOption = (question: string, id: string) => Boolean(CHOICES.get(question)?.has(id));
export const isQuestion = (id: string) => QUESTIONS.has(id);
export const questionOf = (concern: Concern, id: string): Question =>
  allQuestionsFor(concern).find((q) => q.id === id) ?? QUESTIONS.get(id)!;

export const optionOf = (question: Pick<Question, "options">, id: string): Option =>
  question.options.find((o) => o.id === id) ?? LIBRARY.get(id) ?? { id, label: id };
