import { optionOf, questionOf, type Option } from "../questions";
import { REGIONS, regionOf, type Region } from "../regions";
import type { Concern, Side, When } from "../types";
import { daysBefore } from "../when";
import { spellOut } from "./spelling";
import { findTimes } from "./times";

// Reads ordinary sentences, clinic shorthand or a typed transcript into proposed answers.
//
// There is no model behind it, only word lists and rules, and it runs in the browser. It proposes
// and never records: staff confirm. What the text says plainly is proposed as such. What is
// hedged, contradicted or tied to another side is proposed as a question ("ask"). Words that no
// rule understood are listed, so that nothing typed is lost. What is not mentioned is never
// proposed, and a place in words never becomes a marker on the body map.

export interface Span {
  from: number;
  to: number;
}
export interface CapturedPlace extends Span {
  key: string;
  region: string;
  side?: Side;
  area?: string;
  ask?: string; // why the place or its side needs a look
  maybe?: true; // named, but not plainly as a complaint of its own
}
export interface Proposal extends Span {
  id: string;
  place: string; // the key of a captured place
  question: string;
  option?: string;
  deny?: true;
  state?: "unsure" | "declined";
  when?: When;
  about?: string[]; // the treatments a response is for
  ask?: string; // why it is a question and not ready to record
}
export interface Link {
  place: string;
  with: string;
  groups: Array<"event" | "care">;
  ask?: string;
}
export interface Draft {
  text: string;
  places: CapturedPlace[];
  links: Link[]; // places that the text says were hurt by one event
  proposals: Proposal[];
  unread: Span[];
}

// The same length as the text, so that positions stay true.
const plain = (text: string) => text.toLowerCase().replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/\s/g, (c) => (c === "\n" ? "\n" : " "));

// ---- Word lists. Options bring their own words from the question set. These are the ways of
// saying the same thing in a sentence. Each is a regular expression over lower case text.

const SYMPTOM_WORDS: Record<string, string> = {
  swelling: "swelling|swollen|swells(?: up)?|swelled(?: up)?|edema|puffy|puffiness|puffs up",
  bruising: "bruising|bruised|bruises?|ecchymosis|ecchymotic|black and blue",
  stiffness: "stiffness|stiff|stiffens(?: up)?",
  weakness: "(?:leg |arm |hand |grip )?weakness|weak",
  catching: "catching(?: (?:and|or|\\/) locking)?|locking(?: (?:and|or|\\/) catching)?|locks(?: up)?|locked up|catches|mechanical symptoms",
  tightness: "tightness|tight",
  buckling: "buckling|buckles|buckled|giving (?:out|way)|gives (?:out|way)|gave (?:out|way)|instability|unstable",
  loose: "(?:feels |feeling )?(?:loose|unstable)|instability|looseness",
  headache: "headaches?|ha(?= *(?:[,;.]|$))",
  "neck-symptoms": "neck (?:pain|stiffness|symptoms)",
};
const LIMIT_WORDS: Record<string, string> = {
  "bearing-weight": "(?:bear(?:ing)?|put(?:ting)?|tolerat(?:e|ing)) (?:any |much |full |his |her |their )?weight(?: bearing)?(?: on)?|weight[- ]?bear(?:ing)?|wb(?:ing)?|weightbear(?:ing)?",
  walking: "walk(?:s|ing)?|amb(?:ulat(?:e|ing|ion))?",
  stairs: "(?:(?:go(?:ing)?|climb(?:ing)?|using|do(?:ing)?|getting) )?(?:up (?:and|or) down |up |down )?(?:the )?(?:stairs|(?<!first )steps(?! (?:in|out)))",
  standing: "stand(?:s|ing)?(?! up from)(?: for (?:long|a while))?",
  sitting: "sit(?:s|ting)?(?! up)",
  sleeping: "sleep(?:s|ing)?",
  bending: "bend(?:s|ing)?|flexing|flexion",
  straightening: "straighten(?:s|ing)?|extend(?:ing)?|extension",
  twisting: "twisting|turning(?: a| the)? (?:doorknobs?|keys?|knobs?|handles?)|rotating|opening jars|open jars",
  lifting: "lift(?:ing)?|carry(?:ing)?",
  carrying: "carry(?:ing)?|lift(?:ing)?(?! (?:the |his |her |their )?(?:r |l |right |left )?arm)",
  "raising-arm": "(?:rais(?:e|ing)|lift(?:ing)?) (?:the |his |her |their )?(?:r |l |right |left )?arm(?: overhead| over (?:his|her|their|the) head| up)?|(?:reach(?:ing)?|lift(?:ing)?|work(?:ing)?) (?:up |above |over |overhead|the top shelf|a top shelf|high shelves)[a-z ]{0,8}?(?=\\b)|overhead(?: (?:activities|activity|reaching|lifting|work|reach))?|abduction|elevation",
  "lying-on-it": "(?:lying|laying|lie|lay|sleep(?:ing)?|roll(?:ing)?) (?:down )?(?:on|onto) (?:it|(?:the |that |his |her |their |either |both )?(?:affected |same )?(?:r |l |right |left )?(?:sides?|shoulders?|hips?))",
  gripping: "grip(?:s|ping)?(?! strength)|grasp(?:ing)?|opening jars|open jars",
  "pushing-up": "push(?:ing)?(?: (?:up|off|herself|himself|themselves|doors?))*",
  typing: "typ(?:e|ing)",
  "bending-finger": "(?:fully |completely )?(?:bend(?:ing)?|flex(?:ing)?)(?: (?:it|the finger|that finger|the thumb))?|mak(?:e|ing) a (?:full )?fist",
  "straightening-finger": "(?:fully |completely )?(?:straighten(?:ing)?|extend(?:ing)?)(?: (?:it|the finger|that finger|the thumb))?",
  holding: "hold(?:ing)?(?: (?:things|objects|onto things|on to things|a cup|cups|a pen))?|dropp(?:ing|ed)|drops",
  shoes: "(?:wear(?:ing)?|get(?:ting)?|put(?:ting)?)(?: on)? (?:a |his |her |their )?(?:regular |normal )?shoes?(?: on)?",
  socks: "(?:put(?:ting)?|get(?:ting)?|pull(?:ing)?) (?:on )?(?:his |her |their )?(?:socks?(?: (?:and|or|\\/) shoes?)?|shoes? (?:and|or|\\/) socks?)(?: on)?|socks(?: (?:and|or|\\/) shoes)?|shoes (?:and|or|\\/) socks",
  "turning-head": "(?:turn(?:ing)?|rotat(?:e|ing)) (?:the |his |her |their )?(?:head|neck)|look(?:ing)? over (?:the |his |her |their |either |a )?shoulder|check(?:ing)? (?:a |the |his |her |their )?blind spots?",
  looking: "look(?:ing)? (?:up|down)(?: (?:or|and) (?:up|down))?",
};
const SPOT_WORDS: Record<string, string> = {
  "knee-front": "anterior(?:ly)?(?: knee)?|ant\\b|(?:front|kneecap)(?: of (?:(?:the|his|her|their) )?knee)?|patellar?|under the kneecap",
  "knee-inner": "medial(?:ly)?|(?:the )?inner(?: side| part| aspect)?|(?:the )?inside(?: of (?:(?:the|his|her|their) )?knee)?",
  "knee-outer": "lateral(?:ly)?|(?:the )?outer(?: side| part| aspect)?|(?:the )?outside(?: of (?:(?:the|his|her|their) )?knee)?",
  "knee-back": "posterior(?:ly)?|post\\b(?![- ]?op)|(?:in |on )?(?:the )?back of (?:(?:the|his|her|their) )?(?:r |l |right |left )?knee|(?:in|on) the back\\b|behind (?:the|his|her|their) (?:r |l |right |left )?knee",
  "lumbar-middle": "midline|central(?:ly)?|(?:right )?(?:in |across )?the middle(?: of (?:(?:the|his|her|their) )?(?:low(?:er)? )?back)?",
  "lumbar-left": "(?<!\\bno (?:symptoms|pain|problems|issues|trouble|complaints) (?:on |to |in )?(?:the |his |her |their )?)(?<!\\bnothing (?:on |to |in )?(?:the |his |her |their )?)(?:(?:on |to )?(?:the |his |her |their )?(?:left|l|lt)[- ]?(?:side(?:d)?|low(?:er)? back|lumbar)|more on the left|(?:on |to )the left(?! (?:leg|calf|thigh|foot|buttock|knee|hip))|left[- ]sided)",
  "lumbar-right": "(?<!\\bno (?:symptoms|pain|problems|issues|trouble|complaints) (?:on |to |in )?(?:the |his |her |their )?)(?<!\\bnothing (?:on |to |in )?(?:the |his |her |their )?)(?:(?:on |to )?(?:the |his |her |their )?(?:right|r|rt)[- ]?(?:side(?:d)?|low(?:er)? back|lumbar)|more on the right|(?:on |to )the right(?! (?:leg|calf|thigh|foot|buttock|knee|hip))|right[- ]sided)",
  "lumbar-buttock": "buttocks?|glutes?|gluteal",
  "shoulder-front": "anterior(?:ly)?|ant\\b|(?:the )?front(?: of (?:(?:the|his|her|their) )?shoulder)?",
  "shoulder-outer": "lateral(?:ly)?|(?:the )?outer(?: side| part| aspect)?|(?:the )?outside(?: of (?:(?:the|his|her|their) )?shoulder)?|(?:on |over )the side(?: of (?:(?:the|his|her|their) )?shoulder)?",
  "shoulder-back": "posterior(?:ly)?|post\\b(?![- ]?op)|(?:in |on )?(?:the )?back of (?:(?:the|his|her|their) )?(?:r |l |right |left )?shoulder|(?:in|on) the back\\b|behind (?:the|his|her|their) shoulder",
  "shoulder-top": "superior(?:ly)?|sup\\b|(?:on |over |at )?(?:the )?top(?: of (?:(?:the|his|her|their) )?shoulder)?(?! shelf)",
  "wrist-thumb": "radial(?:ly)?(?: side)?|(?:the )?thumb[- ]side(?:d)?",
  "wrist-little": "ulnar(?:ly)?(?: side)?|(?:the )?(?:little finger|pinky|small finger)[- ]side",
  "wrist-palm": "volar(?:ly)?|palmar|(?:the )?palm[- ]side|(?:the )?underside",
  "wrist-back": "dorsal(?:ly)?|(?:the )?(?:back|top) of (?:(?:the|his|her|their) )?(?:r |l |right |left )?wrist|dorsum",
  "hand-palm": "palm(?:ar)?|volar",
  "hand-back": "dorsal(?:ly)?|(?:the )?back of (?:(?:the|his|her|their) )?(?:r |l |right |left )?hand|dorsum",
  "ankle-outer": "lateral(?:ly)?|(?:the )?outer(?: side| part| aspect| ankle)?|(?:the )?outside(?: of (?:(?:the|his|her|their) )?(?:ankle|foot))?",
  "ankle-inner": "medial(?:ly)?|(?:the )?inner(?: side| part| aspect| ankle)?|(?:the )?inside(?: of (?:(?:the|his|her|their) )?(?:ankle|foot))?",
  "foot-heel": "heel",
  "foot-bottom": "plantar(?! fasc)|(?:on )?(?:the )?(?:bottom|sole|arch)(?: of (?:(?:the|his|her|their) )?(?:r |l |right |left )?(?:foot|heel))?",
  "foot-top": "dorsal|dorsum|(?:on )?(?:the )?top of (?:(?:the|his|her|their) )?(?:r |l |right |left )?foot|on top(?! of)",
  "foot-toes": "toes",
  "hip-groin": "(?:in |into )?(?:the |his |her |their )?(?:r |l |right |left )?groin|anterior(?:ly)?",
  "hip-outer": "lateral(?:ly)?|(?:the )?outer(?: side| part| aspect| hip)?|(?:the )?outside(?: of (?:(?:the|his|her|their) )?hip)?|(?:on |over )the side(?: of (?:(?:the|his|her|their) )?hip)?",
  "hip-buttock": "buttocks?|glutes?|gluteal|posterior(?:ly)?",
  "elbow-outer": "lateral(?:ly)?|(?:the )?outer(?: side| part| aspect| elbow)?|(?:the )?outside(?: of (?:(?:the|his|her|their) )?elbow)?",
  "elbow-inner": "medial(?:ly)?|(?:the )?inner(?: side| part| aspect| elbow)?|(?:the )?inside(?: of (?:(?:the|his|her|their) )?elbow)?",
  "elbow-back": "posterior(?:ly)?|(?:the )?(?:back|tip|point) of (?:(?:the|his|her|their) )?(?:r |l |right |left )?elbow|(?:in|on) the back\\b",
  "elbow-front": "anterior(?:ly)?|(?:the )?front of (?:(?:the|his|her|their) )?(?:r |l |right |left )?elbow|(?:the )?crook of (?:(?:the|his|her|their) )?elbow",
  "cervical-middle": "midline|central(?:ly)?|(?:right )?(?:in )?the middle(?: of (?:(?:the|his|her|their) )?neck)?",
  "cervical-left": "(?:on |to )?(?:the |his |her |their )?(?:left|l|lt)[- ]?(?:side(?:d)?|neck)|more on the left|(?:on |to )the left(?! (?:arm|hand|shoulder|elbow))",
  "cervical-right": "(?:on |to )?(?:the |his |her |their )?(?:right|r|rt)[- ]?(?:side(?:d)?|neck)|more on the right|(?:on |to )the right(?! (?:arm|hand|shoulder|elbow))",
  "other-front": "(?:the )?front of (?:the|his|her|their) \\w+",
  "other-back": "(?:the )?back of (?:(?:the|his|her|their) )?\\w+",
  "other-side": "(?:on )?the side of (?:(?:the|his|her|their) )?\\w+",
  "all-over": "diffuse(?:ly)?|all over|generalized|everywhere|(?:the )?(?:whole|entire) (?:knee|shoulder|hand|wrist|foot|ankle|elbow|hip)|throughout",
};
const HAND_SPOTS: Record<string, string> = {
  "hand-thumb": "thumb", "hand-index": "index(?: finger)?|pointer(?: finger)?", "hand-middle": "middle(?: finger)?(?! (?:joint|knuckle|part|of|phalanx))|long finger", "hand-ring": "ring(?: finger)?", "hand-little": "(?:little|small|pinky)(?: finger)?|pinkie",
};
const TREATMENT_WORDS: Record<string, string> = {
  ice: "ice(?: packs?)?|icing|ices|iced(?: it)?",
  heat: "heat(?:ing)?(?: pads?)?|hot packs?",
  tylenol: "tylenol|tyl|acetaminophen|apap",
  ibuprofen: "ibuprofen|ibu(?:prof)?|advil|motrin",
  naproxen: "naproxen|aleve|naprosyn",
  brace: "(?:knee |wrist |ankle |back |elbow |thumb |compression |neoprene |elastic |ace )?(?:braces?|bracing|wrap(?:ped|ping|s)?|splint(?:ed|ing|s)?|sleeves?|strap)|sling|walking boot|ace bandage|boot",
  rest: "rest(?:ing|ed)?",
  therapy: "physical therapy|physio|pt(?= (?:helps?|helped|with|gave|gives|is|was|has|did|x|twice|2x|3x|2|3|years|last|before|sessions?|exercises?|in|and|some|good|no|for)\\b)|pt(?= w\\/|(?: (?:19|20)\\d\\d))|(?:formal |outpatient |home )pt(?=[,.;)]|$)|(?<=(?:tried|did|doing|with|w\\/|and|in|had|does|started|ice|[,+/;.]) ?)pt(?=[,.;)+/]|$)|therapy|(?:home |pt |at-home )?(?:exercises?|stretch(?:es|ing)?|hep)",
  injection: "(?:cortisone |steroid |corticosteroid )?(?:injections?|shots?)|cortisone|csi",
};
const OTHER_NAMES: Array<[string, string]> = [["groin", "hip"], ["kneecap", "knee"], ["patella", "knee"], ["achilles", "foot"], ["tka", "knee"], ["tkr", "knee"], ["tha", "hip"], ["thr", "hip"]];
const SPORTS = "playing \\w+|(?:at |during |in |from |@ ?)?(?:a |his |her |their |the )?(?:soccer|basketball|football|volleyball|baseball|softball|tennis|hockey|gymnastics|wrestling|lacrosse|rugby|pickleball|skiing|snowboarding|sports?)(?: (?:practice|game|match|tournament))?|during practice|at practice";

const A_SIDE = "(?:left|right|lt|rt|l|r|both|bilateral(?:ly)?|bilat|b\\/l|bl)";
const SIDES: Record<string, Side> = { left: "left", lt: "left", l: "left", right: "right", rt: "right", r: "right", both: "both", bilateral: "both", bilaterally: "both", bilat: "both", "b/l": "both", bl: "both" };
const sideOf = (word: string | undefined) => (word ? SIDES[word.replace(/[^a-z/]/g, "")] : undefined);
const opposite = (side: Side | undefined) => (side === "left" ? "right" : side === "right" ? "left" : undefined);

// A new statement begins. What was denied, hard or hedged before it is over.
const TURN = "\\b(?:but|however|though|although|reports?|states?|says?|endorses?|admits?|has|have|had|is|are|was|were|does|tried|tries|trying|using|uses|used|took|takes|taking|started|began|since|still|only|now|then|while|notes?|there's|it's|complains?|c\\/o|positive|hurts?|aches|seen|went|landed|who|which|that)\\b|\\+";

type Kind =
  | "place" | "pick" | "deny" | "state" | "injury" | "surgery" | "nosurgery" | "priorword" | "numb" | "travel" | "pain" | "response" | "neg" | "limit" | "hard" | "easy" | "hedge" | "gone" | "person" | "avoid" | "cue" | "time" | "since" | "link" | "xray";
interface Hit extends Span {
  kind: Kind;
  q?: string;
  option?: string;
  word: string;
  groups: Array<string | undefined>;
  when?: When;
  ask?: string;
  since?: true;
  year?: true;
}

interface Mention extends Span {
  region: Region;
  side?: Side;
  area?: string;
  strong: boolean;
  denied?: boolean;
  several?: boolean;
  fine?: boolean; // nothing is wrong with it
  plain?: boolean; // named with a side, and nothing explains why
  key?: string;
}

type Before = Array<Pick<Concern, "region" | "side" | "area">>;
export function readText(original: string, today: string, before: Before = []): Draft {
  const { text, at } = spellOut(original);
  const draft = read(text, today, before);
  // An ending stands for a whole word, so "surg" is quoted as it was typed.
  const back = <T extends Span>(x: T): T => {
    let to = at(x.to, true);
    if (text !== original) while (to < original.length && /[a-z]/i.test(original[to]) && /[a-z]/i.test(original[to - 1] ?? "") && !/[a-z]/i.test(text[x.to] ?? "")) to++;
    return { ...x, from: at(x.from), to };
  };
  return { ...draft, text: original, places: draft.places.map((p) => (p.to ? back(p) : p)), proposals: draft.proposals.map(back), unread: draft.unread.map(back) };
}

function read(original: string, today: string, before: Before): Draft {
  const text = plain(original);
  const taken = new Uint8Array(text.length); // letters that a rule has understood
  const hits: Hit[] = [];
  const isFree = (from: number, to: number) => !taken.subarray(from, to).some((x) => x);
  const mark = ({ from, to }: Span) => taken.fill(1, from, to);
  const scan = (kind: Kind, pattern: string, more: Partial<Hit> | ((m: RegExpMatchArray) => Partial<Hit> | null) = {}, keepFree = false) => {
    for (const m of text.matchAll(new RegExp(`(?<![a-z0-9'])(?:${pattern})(?![a-z0-9])`, "g"))) {
      const word = m[0].trimEnd();
      const from = m.index;
      const to = from + word.length;
      if (!word || !isFree(from, to)) continue;
      const extra = typeof more === "function" ? more(m) : more;
      if (!extra) continue;
      hits.push({ kind, from, to, word, groups: [...m].slice(1), ...extra });
      if (!keepFree) mark({ from, to });
    }
  };

  // ---- Sentences and clauses
  const ends = [...text.matchAll(/[;!?\n]+|\.(?=\s|$)(?<!\b(?:pt|approx|vs|dr|st)\.)/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, asks: m[0].includes("?") }));
  // "pt." may be the patient. "PT." at the end of a sentence is not.
  for (const m of original.matchAll(/\bPT\.(?= [A-Z]|$)/g)) ends.push({ at: m.index + 2, end: m.index + 3, asks: false });
  ends.sort((a, b) => a.at - b.at);
  const sentences: Array<Span & { asks: boolean }> = [];
  for (let from = 0, i = 0; from < text.length; i++) {
    const end = ends[i];
    sentences.push({ from, to: end?.at ?? text.length, asks: Boolean(end?.asks) });
    from = end?.end ?? text.length;
  }
  const sentenceOf = (at: number) => sentences.find((s) => at >= s.from && at <= s.to) ?? sentences.at(-1)!;
  const clauseOf = (at: number): Span => {
    const s = sentenceOf(at);
    const marks = [...text.slice(s.from, s.to).matchAll(/,|\(|\)|:|\bbut\b|\bhowever\b|\balthough\b|\bthough\b/g)].map((m) => s.from + m.index);
    return { from: Math.max(s.from, ...marks.filter((m) => m < at)), to: Math.min(s.to, ...marks.filter((m) => m > at)) };
  };
  const between = (a: number, b: number) => text.slice(Math.min(a, b), Math.max(a, b));

  // ---- Corrections while speaking: "left, no sorry, right". What was taken back is not read.
  const corrected: Array<Span & { now: number }> = [];
  const FIX = "(?:no(?:,? (?:wait|sorry|actually|i mean|make that|excuse me|it's|its))+|sorry(?:,? (?:i mean|make that|it's|no))*|i mean(?:t)?|wait(?:,? no)?|actually(?:,? no)?|correction|scratch that|strike that|excuse me|make that|i'm sorry|rather)";
  for (const m of text.matchAll(new RegExp(`\\b(left|right)\\b(?: [a-z]+)?[,.\\- ]*(?:uh |um |er )*(?:${FIX}|no(?=,? (?:the|it's|its) (?:left|right)))[,.:\\- ]*(?:it's |its |it is |that's |the )*(left|right)\\b`, "g"))) {
    if (m[1] === m[2]) continue;
    const now = m.index + m[0].length - m[2].length;
    corrected.push({ from: m.index, to: now, now });
  }
  // "Left wrist no right wrist pain": the same part twice, and only the second with the complaint
  for (const m of text.matchAll(/\b(left|right) (\w+),? no,? (?=(left|right) \2 (?:pain|hurts?|ache|sore|swelling|injury|problem))/g))
    if (m[1] !== m[3]) corrected.push({ from: m.index, to: m.index + m[0].length, now: m.index + m[0].length });
  const unit = "(?:days?|weeks?|months?|years?)";
  const num = "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten)";
  for (const m of text.matchAll(new RegExp(`\\b(?:about |for )?${num} ${unit}(?: ago)?[,.\\- ]*(?:uh |um )*${FIX}[,.:\\- ]*(?=(?:about |more like |like )?${num} ${unit})`, "g")))
    corrected.push({ from: m.index, to: m.index + m[0].length, now: m.index + m[0].length });
  const dayWord = "(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|yesterday|today)";
  for (const m of text.matchAll(new RegExp(`\\b(?:on )?${dayWord}[,.\\- ]*(?:uh |um )*${FIX}[,.:\\- ]*(?=(?:on |it was )?${dayWord})`, "g")))
    corrected.push({ from: m.index, to: m.index + m[0].length, now: m.index + m[0].length });
  for (const c of corrected) mark(c);
  // Any other correction: whatever stands right before it may have been taken back.
  const fixes = [...text.matchAll(new RegExp(`(?<![a-z])${FIX}(?![a-z])`, "g"))].filter((m) => /sorry|i mean|wait|scratch|strike|correction|make that/.test(m[0]) && isFree(m.index, m.index + m[0].length)).map((m) => ({ from: m.index, to: m.index + m[0].length }));
  fixes.forEach(mark);

  // ---- Whole phrases first, so that their words are not read one by one
  scan("state", "(?:(?:declin(?:es?|ed|ing)|refus(?:es?|ed|ing)|prefers? not|would rather not|(?:does not|doesn't|didn't|did not) (?:want|wish) to|won't|would not|wouldn't)(?: to)? (?:say|tell (?:me|us)|discuss|explain|share|talk about|go into|elaborate on|state|describe|give|disclose|answer)?(?: about)? ?(?:how|what|the mechanism|mechanism|moi)(?: (?:it|this|the injury|exactly|of injury))*(?: (?:happened|started|occurred|was|got hurt))?)", { q: "mechanism", option: "declined" });
  scan("state", "(?<=\\b(?:what happened|how (?:it|this) happened|how|mechanism)\\b[^.;]{0,20})(?:(?:would|'d) rather not(?: say| answer| discuss it| talk about it)?|(?:didn't|did not|doesn't|does not) want to (?:say|talk about it|discuss it|answer)|(?:declined|refused)(?: to (?:say|answer))?)", { q: "mechanism", option: "declined" });
  const DONT_KNOW = "(?:can't|cannot|can not|couldn't|could not|doesn't|does not|didn't|did not|unable to|not able to|not|isn't|is|was)? ?(?:really |exactly |honestly |quite )?(?:recall|remember|know|say|tell(?: you| me)?|sure|certain|unsure|uncertain|unknown|pinpoint)(?: of| about)?";
  scan("state", "onset(?: is| was)? (?:unk|unknown|unclear|unsure|uncertain|not known)(?: (?:per|to) (?:pt|patient))?", { q: "onset", option: "unsure" });
  scan("state", `(?:${DONT_KNOW}|unsure(?: of| about)?|unclear|unknown) (?:exactly |the exact |exact |of )*(?:when(?: exactly)?(?: (?:it|this|the pain|the \\w+|they|symptoms|that|\\w+ \\w+))?(?: (?:all|first|really|actually))?(?: (?:start(?:ed)?|began|happened|came on))?|onset|start date)`, (m) => (/^(?:is |was )?(?:recall|remember|know|say|tell|sure|certain)/.test(m[0].trim()) ? null : { q: "onset", option: "unsure" }));
  scan("state", `(?:${DONT_KNOW}|unsure|unclear) (?:how|what)(?: (?:it|this|exactly|she|he|they|happened|the \\w+|did it))*(?: (?:happened|started|occurred|hurt it|did|did it|caused it))?`, (m) => (/^(?:is |was )?(?:recall|remember|know|say|tell|sure|certain)/.test(m[0].trim()) ? null : { q: "mechanism", option: "unsure" }));
  scan("cue", "nothing else|no other (?:complaints?|concerns?|symptoms?|injuries|issues|problems)|(?:no|denies) (?:known )?(?:drug |medication )?allergies");
  scan("avoid", "allerg(?:y|ic)(?: to)?|intoleran\\w+(?: to)?|can't take|cannot take|(?:is |was )?not (?:currently )?(?:taking|using)|(?:isn't|hasn't been|has not been|wasn't) (?:taking|using)|ask(?:s|ed|ing)? (?:about|for|if)|want(?:s|ed|ing)?(?: to)?|would like(?: to)?|interested in|wonder(?:s|ing)?(?: if| about)?|hop(?:es?|ing) (?:for|to)|request(?:s|ing|ed)?|refills?(?: of| on)?|plans? to|will try|going to (?:try|start)|afraid of|worried (?:about|that|it)|worries|concerned(?: about| that| it)?|recommend(?:ed|s)?|told (?:to|her to|him to|them to)|advised(?: to)?|suggested|thinking (?:about|of)|consider(?:s|ing|ed)?|discuss(?:es|ing|ed)?|open to|due for|talk(?:s|ed|ing)? about|hesitant about|curious about|thinks about|ran out of|stopped taking because|avoids?|offered|declined|prescribed|scheduled (?:for|to)|(?:going to |to )(?:start|begin)|start(?:s|ing) next|waiting (?:for|on)|supposed to");

  // Surgery
  scan("state", "(?:declin(?:es?|ed)|refus(?:es?|ed)|prefers? not|would rather not|won't) (?:to )?(?:say|discuss|answer|talk about|share)[a-z ]{0,24}? (?:surgery|surgeries|surgical history|sx)", { q: "surgery", option: "declined" });
  const OPERATION = "(?:(?:total |partial )?(?:knee |hip |shoulder )?(?:replacement|arthroplasty)|total (?:knee|hip|shoulder)|new (?:knee|hip)(?! (?:pain|problem|injur|brace))|replaced|tka|tha|tkr|thr|arthroscop(?:y|ic surgery)|(?:knee )?scope(?:d)?|(?:acl|rotator cuff|meniscus|meniscal|labral|tendon) (?:reconstruction|repair|surgery)|orif|fusion|fused|laminectomy|(?:carpal tunnel )?release|operations?|operated on|surger(?:y|ies)|surgical (?:procedure|history))";
  const SX = `(?:${OPERATION}|sx)`;
  scan("state", "(?:unsure|not sure|unknown)(?: (?:if|whether|about|of))?(?: (?:any|there was|they had|she had|he had))* (?:prior |previous )?(?:surger(?:y|ies)|sx)", { q: "surgery", option: "unsure" });
  scan("deny", "(?:den(?:ies|ied|ying)|no|without|w\\/o)(?: any| known| new| further)* (?:falls?(?:,| or|\\/| and)* ?(?:injur(?:y|ies)|trauma)|injur(?:y|ies)|trauma|injur(?:y|ies) or falls?|new injur(?:y|ies)) since(?: the| her| his| their)?(?: \\w+)? ?(?:surgery|operation|sx|replacement|procedure|then)|no (?:falls?|trips?)(?:,| or|\\/| and)* ?(?:new )?injur(?:y|ies) since(?: then)?", { q: "since-surgery", option: "none-since" });
  scan("deny", "no (?:falls?|trips?)(?: or \\w+)? since(?: the| her| his| their)? ?(?:surgery|operation|sx|replacement|procedure|then)?", { q: "since-surgery", option: "none-since", ask: "“No falls” does not say that there was no other injury" });
  scan("deny", "(?:hasn't|has not|haven't|have not|never|not) (?:fallen|had (?:a|any) (?:falls?|injur(?:y|ies)))(?: or (?:anything|hurt it|injured it|been hurt|had any injur(?:y|ies)))(?: since(?: then)?)?|(?:nothing (?:has )?happened|no (?:falls?|injur(?:y|ies)|problems?)) since(?: (?:the|her|his|their) (?:surgery|operation|replacement)| then)?", (m) => (new RegExp(OPERATION).test(text) ? { q: "since-surgery", option: "none-since", ...(/injur|nothing|anything|hurt/.test(m[0]) ? {} : { ask: "“No falls” does not say that there was no other injury" }) } : null));
  scan("nosurgery", "(?<=\\b(?:no|den(?:y|ies|ied)|without|never)\\b(?: (?:any|known))*(?: (?:prior|previous|past))?(?: (?:left|right|l|r))?(?: (?:knee|hip|shoulder|wrist|hand|back|neck|elbow|foot|ankle))? (?:injur(?:y|ies)|inj|trauma|problems?|issues?|knee problems?|back problems?)(?: with)? ?)(?:or|nor|and|\\/) ?(?:any )?(?:prior |previous )?(?:sx|surger(?:y|ies))(?! since)", { q: "surgery", option: "no-surgery" });
  scan("nosurgery", `(?:no|den(?:y|ies|ied)|never|without|w\\/o|(?:has|have|had)(?:n't| not| never)(?: had)?)(?: had| been)?(?: any| a| h\\/o| hx of| history of)*(?: prior| previous| past| earlier)?(?: (?:hx|h\\/o|history|hx of|history of))?(?: (?:left|right|l|r))?(?: (?:knee|hip|shoulder|wrist|hand|back|neck|elbow|foot|ankle|spine|spinal))?(?: (?:or|\\/|and)(?: (?:knee|back|neck|spine))?)? ?${SX}`, (m) => {
    // "no prior hx or sx" denies both
    if (/\b(?:hx|history) ?(?:or|nor|\/|and) /.test(m[0])) hits.push({ kind: "deny", q: "prior", option: "none-prior", from: m.index!, to: m.index! + m[0].length, word: m[0], groups: [] });
    return { q: "surgery", option: "no-surgery" };
  });
  scan("deny", "(?:\\+ )?(?:status[- ]post|s\\/p|post[- ]?op(?:erative(?:ly)?)?|pod ?#?\\d+|after (?:her|his|their|the) (?:surgery|operation|replacement)|since (?:her|his|their|the) (?:surgery|operation|replacement))(?! (?:fall|slip|inj|mva|mvc|twist|jam|hit|ground|foosh|trip|lift))", { kind: "cue", q: "after-surgery" });
  scan("surgery", `(?:had (?:a |an |his |her |their )?|prior |previous |past |hx (?:of )?|h\\/o |history of |with )*(?:(?:left|right|l|r) (?:knee|hip|shoulder|wrist|hand|elbow|ankle|foot) )?(?:(?:knee|hip|shoulder|back|neck|lumbar|spine|wrist|hand|elbow|ankle|foot) )?${OPERATION}`);

  // What is known not to have happened
  const NO = "(?:no|den(?:y|ies|ied|ying)|without|w\\/o|(?:doesn't|does not|didn't|did not|can't|cannot) (?:recall|remember|report|have))";
  scan("deny", `${NO}(?: any| known| a| specific)* (?:new|recent) (?:(?:fall|falls|trauma)(?:,| or|\\/| and) ?(?:or )?)?(?:injur(?:y|ies)|trauma|inj|incident|event|accident)|nothing new happened|no new inj`, { q: "mechanism", option: "ongoing" });
  scan("deny", `${NO}(?: any| known| specific| obvious| a| particular| precipitating| inciting| acute| real)*(?: (?:falls?)(?:,| or|\\/| and) ?(?:or )?)? ?(?:(?:known )?(?:injur(?:y|ies)|trauma|inj|incident|accident|injury or fall|inciting event|event|moi))(?! (?:since|there before|before that))(?: or (?:trauma|injury|falls?|accident))*|no (?:falls?|accidents?),? (?:or|nor|and)?,? ?(?:nothing(?: (?:like that|happened|else))?|anything(?: like that)?|injur(?:y|ies)|trauma)|(?:didn't|did not) (?:fall|hurt it|hit it|injure it) or (?:do anything(?: to it)?|anything|injure it|hit it|twist it)|(?:can't|cannot|doesn't|does not) (?:think of|recall|remember) (?:anything|any|an|a)(?: \\w+)? (?:that )?(?:happened|injury|caused it|did it)|atraumatic|nki|non-?traumatic|nothing (?:specific |in particular |really )?happened(?: to (?:it|him|her|them))?|(?:didn't|did not) (?:do anything to (?:it|injure it|hurt it|cause it)|hurt it|injure it)|(?<=\\b(?:he|she|they|patient|pt) )(?:didn't|did not) do anything|(?:came on|started|began) (?:without|w\\/o|with no)(?: any)? (?:injury|trauma)`, { q: "mechanism", option: "no-injury" });

  // Response to treatment. A help without a degree is asked about, never given one.
  const RESPONSES: Array<[string, string, string?]> = [
    ["worse", "(?:made|makes|making|make) (?:it|things|the pain|them) (?:much |a lot |even )?worse|worsen(?:s|ed)(?: it)?|aggravate[sd] it"],
    ["unsure", "(?:unsure|not sure|isn't sure|can't tell|cannot tell|couldn't tell|can't say|(?:can't|cannot|couldn't) tell (?:me|us|you)|doesn't know|does not know|hard to say|unclear)(?: of)?(?: if| whether)?(?: (?:it|that|this|they|any of it|the \\w+|\\w+))?(?: (?:really|actually|even))?(?: (?:is|are|was))? ?(?:help(?:s|ed|ing)?|making a difference|made a difference|did anything|did (?:much|a thing|much of anything)|does anything|does much|(?:is|was) doing anything|response|relief|effect)|unsure response"],
    ["no-relief", "(?:(?:isn't|not|hasn't|doesn't|didn't|never) (?:really )?(?:touch(?:ing|ed)?|cut(?:ting)?)(?: (?:it|the pain))?)|(?:without|no|zero|w\\/o|not any|(?:didn't|did not|doesn't|does not|don't|hasn't|has not|haven't|not) (?:get|give|gave|given|provide|provided|have|had|gotten|getting|much)(?: any| her| him| them)*) (?:significant |real |any )?(?:relief|help|improvement|benefit|change|effect)|(?:doesn't|does not|didn't|did not|don't|do not|isn't|is not|aren't|hasn't|has not|haven't|not|never)(?: really| been)? help(?:s|ed|ing)?(?! much| a lot| a ton| enough)(?: (?:at all|any|it|him|her|them))?|(?:hasn't|has not|haven't|didn't|did not|doesn't|does not)(?: really)? (?:done|do) (?:anything|much of anything|a thing)|(?:nothing|neither|none of (?:it|them|that|these|those))(?: (?:has|have|is|really|seems to|one))*(?: \\w+)? help(?:s|ed|ing)?|(?:hasn't|has not|haven't|have not|didn't|did not|doesn't|does not|not) (?:made|make|making) (?:a|any|much of a) (?:difference|dent)|no better|(?:doesn't|didn't|hasn't|does not|did not|has not)(?= *(?:[.,;]|$))"],
    ["minimal", "(?:minimal|min\\.?|little|very little|slight|not much|barely any|hardly any|minor|only a little|just a little) (?:to no )?(?:relief|help|improvement|benefit|change|effect)|(?:barely|hardly|minimally)(?: even)? (?:help(?:s|ed|ing)?|touch(?:es|ed)?(?: (?:it|the pain))?)|(?:doesn't|does not|didn't|did not|isn't|hasn't|not) (?:really )?help(?:ed|ing)? much|help(?:s|ed|ing)? (?:just |only )?(?:slightly|very little|minimally|a tiny bit)|takes the edge off a little"],
    ["some", "(?:takes?|took|taking) (?:some|a bit|part) of (?:it|the pain|the edge)(?: (?:away|off))?|(?:helps?|helped) some(?: |$)"],
    ["good", "(?:good|great|significant|excellent|substantial|major|marked|lots of|a lot of|much|complete|full|total) (?:relief|help|improvement|benefit|response)|(?:really |definitely )?help(?:s|ed|ing)? (?:a lot|a ton|significantly|tremendously|greatly|quite a bit|very much|well)|works? (?:great|well|really well)|significantly better with"],
    ["some", "(?:some|mild|partial|a bit of|fair|modest) (?:relief|help|improvement|benefit)|(?:kind of |sort of )?help(?:s|ed|ing)? (?:some(?:what)?|a bit|partially|a fair amount|out some)(?! at)|(?:somewhat|partially|partly) (?:helpful|relieved|helps?|helped)"],
    ["some", "help(?:s|ed|ing)? (?:just |only )?a little(?: bit)?|(?:moderate|temporary|short[- ]term|brief|intermittent|transient) relief|(?:takes?|took|taking) the edge off|helps (?:for a (?:while|bit|few hours|couple hours)|temporarily|briefly|sometimes|at night|when)|relief for|(?:is |are |was |were |been )?(?:help(?:s|ed|ing|ful)|(?<!(?:needs?|for|to|get|the|a) )help|relieve[sd](?: it)?)(?! (?:if|with))|relief", "How much it helped is not clear"],
  ];
  for (const [option, pattern, ask] of RESPONSES) scan("response", `(?:with |w\\/ ?|and (?:got|had|has|gets) |which |that |gives?(?: (?:her|him|them))? |gave(?: (?:her|him|them))? |provid(?:es|ed|ing) |has |have |had |got |gets |getting |only )*(?:${pattern})`, { q: "response", option, ...(ask ? { ask } : {}) });
  scan("deny", "(?:hasn't|has not|haven't|have not|hadn't|not|never|didn't|did not)(?: really)?(?: yet)? (?:tried|try|taken|done|used|had)(?: (?:anything|any treatments?|any(?! med)))(?: (?:for it|yet|so far|at home|else))*|(?:has )?tried nothing(?: (?:yet|so far|for it))*|no (?:treatments?|tx|home treatment)(?: (?:yet|so far|tried|to date|attempted))*|nothing (?:tried|yet|so far|for it)(?: (?:yet|so far|for it))*|not tried anything", { q: "treatments", option: "nothing" });

  // Both sides
  const X = "(?: (?:one|side|knee|hip|shoulder|hand|wrist|foot|ankle|elbow))?";
  scan("pick", `(?:right|rt|r)${X}(?: is| are| being| hurts| feels)?(?: (?:much|a little|a bit|slightly|usually|always|definitely|the))* worse(?: one| side)?(?: than(?: the)? (?:left|lt|l)${X})?|r ?> ?l|worse (?:on|in) the (?:right|r)\\b${X}(?! (?:leg|arm))|(?:right|r) (?:greater|more) than (?:the )?(?:left|l)`, { q: "worse-side", option: "worse-right" });
  scan("pick", `(?:left|lt|l)${X}(?: is| are| being| hurts| feels)?(?: (?:much|a little|a bit|slightly|usually|always|definitely|the))* worse(?: one| side)?(?: than(?: the)? (?:right|rt|r)${X})?|l ?> ?r|worse (?:on|in) the (?:left|l)\\b${X}(?! (?:leg|arm))|(?:left|l) (?:greater|more) than (?:the )?(?:right|r)`, { q: "worse-side", option: "worse-left" });
  scan("pick", "(?:both (?:sides |knees |hips |hands )?(?:are |hurt |feel )?(?:about )?(?:the same|equal(?:ly)?)|(?:about )?equal(?:ly)? (?:bad |painful )?(?:on )?both sides|r ?= ?l|l ?= ?r|neither (?:one |side )?is worse|about the same on both sides)", { q: "worse-side", option: "worse-same" });

  // Numbness and radiation. Where it is follows after the word.
  const LIMBS = "(?:legs?|les?|arms?|ues?|hands?|feet|foot|fingers?|toes?|thumb|calf|calves|thighs?|shins?|forearms?|upper arms?|extremit(?:y|ies)|ble|bue|lle|rle|lue|rue|heel|buttocks?|knees?|elbow|wrist|ankle)";
  const WHICH = `(?:(?:the|his|her|their|my|either|neither|any|one|same|affected|lower|upper|entire|whole|back of the|back of his|back of her|outside of the|down|into|${A_SIDE}) )*`;
  const WHERE = `(?: (?:or|and|\\/) (?:weakness|pain))?(?: (?:sensation|sensations|symptoms|feeling))?(?: (?:that )?(?:goes|going|runs|radiating|radiates|extending|traveling))?(?:,? (?:(?:in|down|to|into|of|along|through|throughout|at|from|on|over)(?: (?:the|his|her|their))? ?)?((?:${WHICH})${LIMBS}(?: (?:and|or|\\/|to|into) (?:the |his |her |their )?(?:${A_SIDE} )?${LIMBS})*))?(?: (on the (?:left|right)|bilaterally|b\\/l|on (?:both|either) sides?))?`;
  const NUMB = "(?:n\\/t|n&t|numb(?:ness|ing)?(?:,? ?(?:and|or|\\/|&|nor|no|and\\/or)? ?(?:no |any )?(?:tingling|tingles|tingly))?|tingl(?:ing|es|y)(?:,? ?(?:and|or|\\/|&|nor)? ?numb(?:ness)?)?|paresthesias?|pins (?:and|&|n) needles|(?:goes|going|went|falls|falling|gets|getting|feels) (?:numb|asleep|to sleep)(?: (?:and|or) ting(?:ly|ling|les))?)";
  scan("numb", `${NUMB}${WHERE}`);
  const GO = "(?:radiat(?:es?|ed|ing|ion)|shoot(?:s|ing)?|shot|runs?|running|goes|going|go|travel(?:s|ing|led)?|moves|moving|spreads?|spreading|extends?|extending|refers?|referred|sciatica)";
  scan("travel", `(?:pain )?${GO}(?: pain)?(?: (?:that )?(?:sometimes|also|occasionally))?(?:,? ?(?:(?:across|over)(?: \\w+){1,4} (?:and|then) )?(?:(?:down|into|to|through|in|along|towards?|past|from|of|about)(?: (?:the|his|her|their|back of|side of|outside of|front of|about|around))* ?)*((?:${WHICH})${LIMBS}(?: (?:and|or|\\/|to|into|down to|past|all the way to|toward|to about|to around|to just below) (?:the |his |her |their )?(?:${A_SIDE} )?${LIMBS})*))`);
  scan("travel", "(?:pain )?(?:radiat(?:es?|ing|ion)|radicular (?:symptoms|pain)|radiculopathy|sciatica)");
  scan("pain", "(?:pain|stays|staying)[a-z ]{0,8}(?:stays|staying) (?:in|put|local)[a-z ]{0,16}|localized", { kind: "cue" });

  // Seen elsewhere, pictures and papers
  scan("deny", "(?:no one|nobody)(?: else)?(?: has|'s)? (?:looked at|seen|checked|evaluated|examined) (?:it|this|him|her|them)(?: (?:yet|for this))?", { q: "seen", option: "not-seen" });
  scan("deny", "(?:hasn't|has not|haven't|have not|never) (?:been|gone) (?:anywhere|to (?:a|any|another) (?:doctor|clinic|provider)|in)(?: else)?(?: (?:for|about) (?:it|this|that|either(?: one)?))?|(?:hasn't|has not|haven't|have not|didn't|did not) (?:seen?|gone to|go to|been to) (?:anybody|anyone|any ?body|a doctor|anywhere)(?: else)?(?: (?:for|about) (?:it|this|that|either(?: one)?))?", { q: "seen", option: "not-seen" });
  scan("deny", "(?:hasn't|has not|haven't|not|never|(?:den(?:ies|ied)|no)(?: any)?)(?: yet)?(?: been)?(?: to)? (?:(?:prior |previous |outside |other )?(?:seen|evaluated|checked|looked at|eval(?:uation)?s?|been seen|visits?|care|medical (?:care|attention))|see a (?:doctor|provider))(?: (?:anywhere|anyone|by anyone|elsewhere|for (?:this|it)|else|yet|by (?:a |another )?(?:doctor|provider)|at any other \\w+))*(?! (?:by|at))", (m) => (/^(?:not|no) (?:care|visits?)$/.test(m[0].trim()) ? null : { q: "seen", option: "not-seen" }));
  const SEEN_BY: Array<[string, string]> = [
    ["urgent-care", "urgent care(?: clinic| center)?|uc|walk-in clinic|minute ?clinic"],
    ["emergency", "(?:the )?(?:emergency (?:room|department|dept)|er|ed|emergency)(?! of)"],
    ["surgeon", "(?:(?:the|her|his|their) )?surgeon(?:'s)?(?: office)?"],
    ["other-clinic", "(?:(?:the|her|his|their) )?(?:pcp|primary(?: care)?(?: (?:doctor|provider|physician|office))?|family (?:doctor|doc))|(?:another|a different|other|an outside|a|an)(?: \\w+){0,2} (?:clinic|office|orthopedist|orthopedic office|ortho(?! intake))|outside (?:clinic|office|ortho)"],
  ];
  for (const [option, pattern] of SEEN_BY) scan("pick", `(?:(?:was |were |been |got )?(?:seen|saw|evaluated|checked(?: out)?|went|taken|treated|presented)(?: (?:in|at|by|to|for (?:this|it) (?:in|at|by)))?(?: the| an| a| her| his| their)? )?(?:${pattern})(?: (?:visit|eval(?:uation)?|trip))?`, { q: "seen", option });
  const IMAGE = "x-?rays?|x rays?|xrs?|films|radiographs|mri?s?(?<=mris?)|ct(?: scan)?s?|imaging|images|pictures";
  scan("deny", `(?:no|without|w\\/o|(?:didn't|did not|weren't|were not|wasn't|not)(?: (?:do|take|get|have|taken|done|given))?)(?: any| an| a)? (?:${IMAGE})(?: (?:were |was )?(?:taken|done|obtained|performed|yet))?`, (m) => (/images|pictures/.test(m[0]) && /bring|brought/.test(text.slice(Math.max(0, m.index! - 30), m.index)) ? null : { q: "imaging", option: "no-imaging" }));
  scan("state", `(?:unsure|not sure|doesn't (?:know|remember|recall)|can't (?:recall|remember))(?: (?:if|whether|about))?(?: (?:any|there (?:was|were)|they (?:did|took|had|got)|she had|he had|an|a))* ?(?:${IMAGE})(?: (?:was|were) (?:done|taken|obtained))?`, { q: "imaging", option: "unsure" });
  scan("cue", "(?:didn't|did not|doesn't|does not|don't) (?:bring|have) (?:the |any |a )?(?:(?:report|disc|cd|images|records|films|paperwork)(?:(?:,? (?:or|and|nor) |\\/)(?:the |a )?)?){2,}(?: with (?:them|her|him))?|no (?:outside )?records(?: (?:available|brought|with \\w+|today|here))*|brought nothing(?: with (?:them|her|him))?|(?:no|neither) (?:report|disc|cd) (?:or|nor|and|\\/) (?:report|disc|cd|images)|no (?:report|disc|cd) ?\\/ ?(?:report|disc|cd)|no (?:report|disc|cd)(?: (?:with (?:her|him|them)|today))? (?:and|or) no (?:report|disc|cd)|didn't bring (?:anything|any records|records)", { kind: "pick", q: "records", option: "nothing-here" });
  for (const [option, noun] of [["disc", "(?:disc|disk|cd)"], ["report", "(?:report|paperwork)"]] as const)
    scan("pick", `(?<!(?:didn't|not|doesn't|don't) )(?:brought|has|have|with)(?: in)?(?: along)?(?: the| a| her| his| their)?(?: (?:report|disc|disk|cd|paperwork)(?:,| and)(?: the| a)?)? (?:x-?ray |mri |imaging )?${noun}(?: (?:with (?:them|her|him)|today|here))*`, { q: "records", option }, true);
  for (const h of hits.filter((x) => x.q === "records")) mark(h);
  scan("xray", "x-?rays?|x rays?|xrs?|films|radiographs", { q: "imaging", option: "xray" });
  scan("xray", "mris?", { q: "imaging", option: "mri" });
  scan("xray", "ct(?: scans?)?|cat scan", { q: "imaging", option: "ct" });

  // Earlier trouble with the same place
  const PAST = "(?:prior|previous|past|earlier|old|hx of|h\\/o|history of|hx|history)";
  const HURT = "(?:injur(?:y|ies|ed)|inj|dislocat(?:ions?|ed)|sprain(?:s|ed)?|fractures?|fractured|fx|broke|broken|tears?|tore|torn|strain(?:s|ed)?|subluxations?)";
  const SAME_AGAIN = "(?:(?:did|had|happened) )?(?:the )?(?:exact )?same (?:exact )?(?:thing|injury)(?: (?:happened|to it|to this one))*(?: \\w+){0,3}? (?:before|years? (?:ago|back)|in (?:19|20)\\d\\d|last \\w+)";
  const EARLIER = "(?:prior|previous|past|earlier|hx of|h\\/o|history of|hx|history)";
  const TROUBLE = "(?:problems?|issues?|trouble|complaints?|episodes?|pain|flares?|flare-?ups?|arthritis|oa)";
  const PARTS = "(?:(?:left|right|l|r|lt|rt) )?(?:knee |back |neck |hip |shoulder |wrist |hand |ankle |foot |elbow |similar |same |other |such )?";
  const NOT = "(?:no|den(?:y|ies|ied|ying)|never(?: had)?(?: any)?|without|w\\/o|(?:hasn't|has not|haven't)(?: had)?(?: any)?)";
  scan("deny", `${NOT}(?: any| known| significant)* (?:${PAST}|problems) ${PARTS}(?:(?:${TROUBLE}|probs?)(?:,| or|\\/| and| nor)+ ?(?:any )?(?:prior )?(?:${HURT})|(?:${HURT})(?:,| or|\\/| and| nor)+ ?(?:any )?(?:prior )?(?:${TROUBLE}|probs?))`, { q: "prior", option: "none-prior" });
  scan("deny", `${NOT}(?: any| known| significant)* (?:${PAST})(?: ${PAST})* ${PARTS}(?:${HURT})`, { q: "prior", option: "-prior-injury" });
  scan("deny", `${NOT}(?: any| known| significant)* (?:${PAST})(?: ${PAST})* ${PARTS}(?:problems?|issues?|trouble|probs?)(?! (?:like|of))|never had (?:any )?${PARTS}(?:problems?|issues?|trouble)(?: (?:with (?:it|this|that|the \\w+|her \\w+|his \\w+)|before|there))*|(?:this one|it|this knee|this side)(?:'s| has) never been a problem|${NOT}(?: any| known| significant)* (?:${PAST}) (?:${PARTS.slice(3, -2)})(?:hx|history|pmh)(?! of)`, { q: "prior", option: "none-prior" });
  scan("state", "(?:unsure|not sure|unclear|(?:doesn't|does not|can't|cannot) (?:know|remember|recall)|unknown)(?: (?:if|of|about|whether|any|there|they|she|he|was|were|had|has|a|the))* (?:prior|previous|past|earlier) (?:knee |back |neck |hip |shoulder |wrist |hand |ankle |foot |elbow )?(?:dx|diagnos[ie]s|problems?|injur(?:y|ies)|inj|issues?|hx|history|episodes?)", { q: "prior", option: "unsure" });
  scan("deny", `(?:${NOT}(?: any| known| significant)* (?:${PAST})(?: ${PAST})* ${PARTS}(?:${TROUBLE}|probs?)|never had (?:any )?${PARTS}(?:problems?|issues?|trouble|pain)(?: (?:with (?:it|this|that|the \\w+|her \\w+|his \\w+|their \\w+)|before|there|like this))*|no (?:problems?|issues?) (?:before|prior|with (?:it|the \\w+|this \\w+) before)|first time (?:this has happened|having this))`, { q: "prior", option: "-prior-problem" });
  scan("deny", "no (?:prior |previous |past |significant )?(?:hx|history|pmh)(?! of)", { q: "prior", option: "none-prior" });
  scan("priorword", `(?:${PAST})(?: ${PAST})* ${PARTS}${HURT}(?: (?:of|to|in|on))?|(?:hurt|injured|sprained|broke|tore|fractured|dislocated|strained|twisted|rolled|tweaked|did (?:it|this|the same thing))(?: (?:the|his|her|their|this|that|it|same|exact|${A_SIDE}|\\w+))* (?:before|previously|last (?:year|yr|season|summer|winter|spring|fall)|in (?:19\\d\\d|20(?:[01]\\d|2[0-5]))|(?:several |a few |many |some |\\d+ )?(?:years|yrs) (?:ago|back))|(?:an? )?(?:injur(?:y|ies)|sprain|fracture|break|dislocation) (?:to|of|in) (?:the |his |her |their )?(?:same |this |that |${A_SIDE} )*\\w+ (?:last (?:year|yr|season|summer|winter|spring|fall)|(?:several |a few |many |some |two |three |\\d+ )?(?:years|yrs) (?:ago|back)|in (?:19|20)\\d\\d)|(?:it )?(?:came out|popped out|went out|dislocated)(?: of (?:the )?(?:socket|place))? (?:last year|before|previously|(?:a few |several |two |three |\\d+ )?years ago|in (?:19|20)\\d\\d)`, { q: "prior", option: "prior-injury" });
  scan("priorword", "(?:the |his |her |their )?(?:second|third|fourth|fifth|2nd|3rd|4th|5th) time (?:it|this|that|the \\w+)(?:'s| has| is)? ?(?:come out|came out|popped out|dislocated|happened|happening|been out)?|(?:popped|came|went|slipped) out again|dislocated (?:it )?again", { q: "prior", option: "prior-injury", ask: "Was this an earlier injury of the same place?" }, true);
  scan("priorword", `${SAME_AGAIN}`, { q: "prior", option: "prior-problem", groups: ["same"] });
  scan("priorword", `(?:similar|same) (?:episodes?|problems?|pain|issues?|trouble|symptoms)(?= (?:a )?(?:few |several |couple |\\w+ )?(?:years?|yrs?|months?|mos?) (?:ago|back)| (?:before|previously|in the past|in (?:19|20)\\d\\d|last))(?: (?:before|previously|in the past))?|(?<!(?:day|week|month|year|long)s? )(?:${EARLIER}) ${PARTS}${TROUBLE}(?: (?:with|in))?|(?:had|has had|having)(?: the)? (?:same|similar)(?: \\w+)?(?: \\w+)? ?(?:before|previously|(?:a few |several |\\w+ )?years (?:ago|back)|in (?:19|20)\\d\\d)|same (?:thing|pain|problem)(?: (?:happened|as))?(?: \\w+){0,3}? (?:before|years (?:ago|back)|in (?:19|20)\\d\\d|last \\w+)|(?:happened|flared up|came on|gone through this) (?:before|previously)|(?:was )?told (?:\\w+ ){0,3}(?:had|has|have|it was|something about|about) (?:\\w+ )?arthritis`, { q: "prior", option: "prior-problem" });
  scan("priorword", "(?<!tylenol )arthritis|oa\\b", { q: "prior", option: "prior-problem", ask: "Was this an earlier problem with the same place?" });

  // How it happened
  const fallGround = "(?:on|onto|in) (?:the |some |a |a patch of |patch of |black |wet )*(?:ice|icy \\w+)";
  const injury = (option: string, pattern: string, extra: Partial<Hit> = {}) => scan("injury", pattern, { q: "mechanism", option, ...extra });
  for (const m of text.matchAll(/\b(?:fell (?:asleep|behind|ill|apart)|falls? (?:asleep|risk)|(?:in|since|during|early|late|last|this) (?:the )?fall(?= *(?:[.,;]|$|season|of\b))|slipped (?:disc|disk)|hit or miss|left (?:the|work|her|his|their|it|at|for|early|home|off|over|untreated|alone)\b(?! (?:knee|hip|shoulder|wrist|hand|foot|ankle|elbow|leg|arm))|right (?:now|away|after|before|when|as|there|handed|hand dominant|at the|back)|all right|(?:left|right|r|l)[- ]?(?:hand)?(?:ed|[- ]dom(?:inant)?)|(?:left|right|r|l)[- ]handed|dominant hand(?: is)?(?: the)? (?:left|right)|rhd|lhd|hit (?:his|her|their|the)? ?(?:head|limit))\b/g)) {
    if (!isFree(m.index, m.index + m[0].length)) continue;
    if (/^hit/.test(m[0]) && !/limit|miss/.test(m[0])) continue;
    hits.push({ kind: "cue", from: m.index, to: m.index + m[0].length, word: m[0], groups: [] });
    if (!/^(left|right) (the|after|before|when|as|at|away|there|back|now)/.test(m[0])) mark({ from: m.index, to: m.index + m[0].length });
    else mark({ from: m.index, to: m.index! + 5 });
  }
  injury("fall", `(?:tripped and fell|trip and fall|tripp(?:ed|ing)|fell (?:after|when|while)(?: \\w+){0,3} tripp(?:ed|ing))`, { groups: ["tripped"] });
  injury("fall", "(?:slip(?:ped|ping)?(?: and (?:fell|fall|landed))?|(?:fell|fall(?:ing|en)?)(?: down| over| onto| out| backwards?| forwards?)?|glf|foosh|took a (?:fall|spill|tumble)|went down|wiped out|landed (?:hard )?(?:on|directly))(?! (?:risk|season))");
  injury("vehicle", "mva|mvc|(?:car|motor vehicle|vehicle|auto|motorcycle|bike) (?:accident|crash|wreck|collision)|rear[- ]ended|(?:got|was) hit by a car");
  injury("twist", "(?:inversion|eversion|twisting(?= (?:the|his|her|their|my|an) (?:left |right |l |r )?(?:ankle|knee|wrist|foot|back|elbow|hip|shoulder|thumb|finger))|twist(?:ed|ing injury|ing inj| inj(?:ury)?|s)|roll(?:ed|ing(?= (?:the|his|her|their|an?|it|ankle)\\b))|turned (?:the|his|her|their|an) (?=ankle)|pivot(?:ed|ing)|planted and (?:twisted|turned|pivoted)|inverted|tweaked)(?: (?:it|the|his|her|their|an))?(?! over in bed)");
  injury("lift", "(?:threw|put|throwing|blew) (?:(?:his|her|their|the|my) )?(?:low(?:er)? )?back out(?= (?:\\w+ )?(?:while |when |after |from |by )?(?:moving|lifting|picking|carrying|reaching|pulling|pushing|shoveling|bending))|(?<=back )(?:went|gave|goes) out(?= (?:\\w+ )?(?:while |when |after |from |by )?(?:moving|lifting|picking|carrying|reaching|pulling|pushing|shoveling|bending))");
  injury("hit", "(?<=\\b(?:after|from|when|while|by|s\\/p) )(?:stubbing|jamming|hitting|bumping|banging|smashing|slamming|dropping \\w+(?: \\w+)? on)(?: (?:it|the|his|her|their|a|on|against|into))*|(?:ball|basketball|football|baseball|softball|volleyball|elbow|door|bat|puck) to (?:the |his |her |their )?(?=\\w)|dropped (?:an? |the |some |his |her |their )?\\w+(?: \\w+)? on|(?:hit|struck|bumped|banged|jammed|stubbed|kicked|smashed|slammed|whacked|got hit|direct (?:blow|hit)|crushed|tackled|elbowed)(?: (?:it|by|with|on|in|against|the|his|her|their|a))*");
  injury("lift", "(?:(?:after|from|when|while|started|began|by|s\\/p|was) )?(?:lifted|(?<=(?:after|from|when|while|started|began|by|s\\/p|was) )(?:lifting|reaching|picking up|moving)|picked up|(?<=\\b(?:was|were) )reaching(?: (?:up|out|behind|back|for|overhead|over|to))*(?: lift)?|reached(?: (?:up|out|behind|back|for|overhead))*)(?: (?:a|an|the|some|for|up))*");
  injury("lift", "(?<=\\b(?:back out|inj|injury|injured|strained|hurt (?:it|his|her|their) ?\\w*)\\b[^.;,]{0,20} )(?:lifting|reaching|moving|picking up|carrying)");
  injury("overuse", "overuse|repetitive(?: \\w+)?|repeated use|overdid it", { ask: "Was this what started it?" });
  injury("overuse", "(?:after |from |while )?(?:painting|raking|shoveling|gardening|yard ?work|typing all day|running more)(?: (?:a|the|his|her|their) \\w+)?", { ask: "Was this what started it?" });
  injury("other-injury", "dislocated|popped out|came out(?: of (?:the )?(?:socket|place))?", { ask: "How it was injured is not clear" });
  injury("other-injury", "(?:stepped|stepping) (?:in|into|wrong|off|on)(?: (?:a|the|an))?|landed wrong|came down wrong|moved (?:it )?wrong", { ask: "How it was injured is not clear" });
  injury("other-injury", "(?:sprain(?:ed)?|strain(?:ed)?|inj(?:ury|ured)?|got hurt|hurt (?:it|his|her|their|the|my)\\b)", { ask: "How it was injured is not clear" });
  scan("pick", fallGround, { q: "details", option: "on-ice" });
  scan("pick", "(?:down|on|off)(?: of)? (?:the |some |a few |a flight of |his |her |their |\\d |two |three )*(?:stairs|steps|staircase)|down (?:\\d|two|three|four|five|a few) (?:stairs|steps)", (m) => (hits.some((h) => h.option === "fall" && h.to <= m.index! && m.index! - h.to < 25) ? { q: "details", option: "stairs-fall" } : null));
  scan("pick", "(?:off|from)(?: of)? (?:a |the |his |her |their )?(?:ladder|roof|height|scaffold(?:ing)?|tree)", { q: "details", option: "height" });
  scan("pick", SPORTS, { q: "details", option: "sport" });
  scan("pick", "at (?:his |her |their )?(?:work|job)|on the job|@ ?work", { q: "details", option: "work" });

  for (const t of findTimes(text, today)) {
    if (!isFree(t.from, t.to)) continue;
    hits.push({ kind: "time", word: text.slice(t.from, t.to), groups: [], ...t });
    mark(t);
  }

  // ---- Which body parts it is about
  const FINE = /\b(?:is|are|feels?|was|has been) (?:totally |completely |just |perfectly |doing )?(?:fine|ok|okay|good|normal|unaffected|great|not (?:bothering|involved|affected|hurting|a problem))\b|\bno (?:problems?|issues?|pain|symptoms?) (?:in|with|on)\b|\bnot? (?:in |on )?(?:the )?$/;
  const OLD = /\b(?:broke|broken|fractured|fx|hx|history|years ago|previously|replaced|surgery|prior|previous|last year|used to|back in|in (?:19|20)\d\d|before)\b/;
  const unsaid = (t: string) => corrected.reduce((u, c) => (c.to <= u.length ? u.slice(0, c.from) + " ".repeat(c.to - c.from) + u.slice(c.to) : u), t);
  const names = REGIONS.flatMap((region) => [...region.say, ...(region.areas ?? [])].map((name) => ({ region, name }))).concat(OTHER_NAMES.map(([name, id]) => ({ region: regionOf(id), name }))).sort((a, b) => b.name.length - a.name.length);
  const mentions: Mention[] = [];
  // "The appointment says left shoulder, but he told me it's the right"
  const paper = /\b(?:appointment|appt|schedul\w*|chart|referral|order|paperwork|form|ticket|front desk|intake sheet|note)(?: \w+)? (?:says|said|lists?|listed|has|had|for|as|shows?|reads?|was for|put)(?: (?:the|his|her|their|it's|it as))* (left|right|l|r)\b/.exec(text);
  const meant = paper && /\b(?:it's|its|it is|actually|really|confirms?|confirmed|means|meant|is|says)(?: (?:the|his|her|their|it's|its|for|on))* (left|right|l|r)\b/.exec(text.slice(paper.index + paper[0].length));
  const wrongly = paper && meant && sideOf(paper[1]) !== sideOf(meant[1]) ? { at: paper.index, to: paper.index + paper[0].length, side: sideOf(meant[1]) } : undefined;
  const COMPLAINT = "(?:pain(?:s|ful)?|hurt(?:s|ing)?|sore(?:ness)?|ache(?:s|y)?|aching|inj(?:ury|ured|uries)?|stiff(?:ness)?|swollen|swelling|problems?|issues?|complaints?|bother(?:s|ing)|bugging|bruis(?:ed|ing)|scraped|killing|discomfort|tender|throbbing|burning)";
  const nameList = names.map((n) => n.name.replace(/[-/]/g, "\\$&"));
  // "right lateral elbow pain", "left total knee arthroplasty"
  const ADJECTIVE = "(?:lateral|medial|anterior|posterior|ant|post|lat|med|inner|outer|dorsal|volar|plantar|radial|ulnar|distal|proximal|total|partial|whole|entire|sided)";
  const placePattern = new RegExp(`(?<![a-z0-9'])(?:(${A_SIDE})(?: (?:and|&|\\+) (${A_SIDE}))?[ -]+)?(?:${ADJECTIVE} )?(?:(?:big|great|upper|2nd|second|3rd|third|4th|fourth|5th|fifth) (?=toe|arm|back|finger))?(${[...new Set(nameList)].join("|")})(?![a-z0-9])(?:[, (-]+(?:the |on the )?(${A_SIDE})(?![a-z0-9'/])(?! (?:${[...new Set(nameList)].join("|")}|leg|arm|side|worse|is worse|hand|greater|more|>)))?`, "g");
  for (const m of text.matchAll(placePattern)) {
    const [, one, two] = m;
    let [, , , name, after] = m;
    const from = m.index;
    let to = from + m[0].length;
    if (name === "toe" && /\b(?:big|great) toe/.test(m[0])) name = "big toe";
    const nth = /\b(?:(2nd|second)|(3rd|third)|(4th|fourth)|(?:5th|fifth)) finger/.exec(m[0]);
    if (nth) name = nth[1] ? "index finger" : nth[2] ? "middle finger" : nth[3] ? "ring finger" : "little finger";
    if (name === "arm") continue;
    // "a wrist brace" is a treatment, not a place
    if (/^ (?:brace|bracing|sleeve|splint|strap|wrap|immobili[sz]er|support|compression|exercises|stretch)/.test(text.slice(to))) continue;
    if (after && /^(?:l|r|both)$/.test(after) && !/[,(-]/.test(m[0].slice(-after.length - 2))) { to -= after.length; after = undefined as unknown as string; }
    const { region } = names.find((n) => n.name === name)!;
    if (nth) name = m[3];
    if (/(?:somebody|someone|teammate|player|opponent|friend|kid|guy)(?:'s|s'|s) (?:\w+ )?$/.test(text.slice(0, from)) || /\b(?:planted|caught) (?:his|her|their|the) (?:left |right )?$/.test(text.slice(0, from))) continue;
    if (/thumb/.test(name) && /\b(?:by|near|toward|towards|below|base of) (?:the |his |her |their )?$/.test(text.slice(0, from)) && /wrist/.test(text)) continue;
    if (/thumb|finger|pinky/.test(name) && /^ ?-?side/.test(text.slice(to))) continue; // the thumb side of a wrist
    // "back" is the low back only if it is not "came back", "the back of" or "back in"
    if (name === "back") {
      if (/^ ?(?:of|side|part|aspect|half|in\b(?! pain)|to\b|at work|again|then|home|when)/.test(text.slice(to)) || /(?:come|came|comes|went|go|goes|going|get|gets|got|the front and the|put|call|called|brought|held|dates?|upper|mid|few \w+|years) $/.test(text.slice(Math.max(0, from - 20), from))) continue;
    }
    if ((name === "side" || name === "toe") && /^ ?(?:touch|walk|raises)/.test(text.slice(to))) continue;
    if (!isFree(to - name.length - (after ? after.length + 1 : 0), to) && !isFree(from, to)) {
      // A rule has read it already, as in "right knee surgery". It may still name the place.
      if (hits.some((h) => h.kind === "cue" && h.from < to && from < h.to && h.to - h.from > 5)) continue; // "right hand dominant"
      if (!/^(?:right|left|r|l)/.test(m[0]) && !hits.some((h) => ["numb", "surgery", "injury"].includes(h.kind) && h.from <= from && to <= h.to)) continue;
    }
    const both = (one && two && sideOf(one) !== sideOf(two)) || sideOf(one) === "both" || (after && sideOf(after) === "both");
    const fixed = corrected.find((c) => c.from <= from && from < c.to);
    if (fixed && fixed.now >= to) continue;
    const side = wrongly && from < wrongly.to && to > wrongly.at ? wrongly.side : both ? "both" : sideOf(one) ?? sideOf(after);
    const area = nth ? (nth[1] ? "index finger" : nth[2] ? "middle finger" : nth[3] ? "ring finger" : "little finger") : region.areas?.includes(name) ? name.replace(/^feet$/, "foot").replace(/^heel$/, "heel").replace(/s$/, "") : undefined;
    const clause = clauseOf(from + 1);
    const near = text.slice(Math.max(clause.from, from - 30), Math.min(sentenceOf(from + 1).to, to + 26));
    const led = text.slice(Math.max(0, from - 24), from);
    const landing = /(?:landed|land(?:ing)?|caught|(?:came|went) down|onto|against|hand on|fell on|(?:hit|struck|kicked|blow)(?: \w+)? (?:with|by))(?: (?:\w+self|(?:directly |hard )?on|with|the|his|her|their|an outstretched|outstretched|it))* $/.test(led);
    const starts = new RegExp(`^[\\s,.:-]*(?:(?:\\d+ ?(?:yo?|year old)? ?[mf]?|pt|patient|so|ok(?:ay)?|um|uh|it'?s|it is|mostly|mainly|really|primarily|just|this|is|a|the|here|for|with|w\\/|c\\/o|complains? of|reports?|presents?|presenting|has|having|cc|follow[- ]?up|f\\/u|new|and|also|her|his|their|on|visit|who|she|he|they|comes? in|came in|today|secondary|primary|also|other|plus|second complaint|:|-|status post|s\\/p|nontraumatic|atraumatic|acute|chronic|persistent|ongoing|worsening|old|year|male|female|\\+|as well) ?)*$`).test(text.slice(sentenceOf(from + 1).from, from));
    const hurt = /\b(?:twist(?:ed)?|hurt|injured|sprained|jammed|stubbed|rolled|tweaked|dislocated|strained|smashed|crushed|bumped|banged|hit|inj)(?: (?:the|his|her|their|a|my))?(?: (?:back|front|top|side|end|tip) of (?:the|his|her|their))? *$/.test(unsaid(text.slice(0, from)));
    const idle = /^ (?:stayed |was |got )?(?:planted|caught|stuck|out\b)/.test(text.slice(to));
    const own = clause.to - clause.from > 90 ? text.slice(Math.max(clause.from, from - 30), Math.min(clause.to, to + 30)) : text.slice(clause.from, clause.to);
    const fine = /^(?: ?[:=-])? (?:sensation |feeling |strength |motion |rom |pulses? )?(?:is |are |was |feels? |seems? )?(?:totally |completely |just |perfectly |doing )?(?:fine|ok|okay|good|normal|unaffected|great|unremarkable|intact|asymptomatic|asx|wnl|within normal limits|not (?:bothering|involved|affected|hurting|a problem|the problem))\b/.test(text.slice(to));
    const past = fine || Boolean(side) && (FINE.test(own) || (OLD.test(own) && !/\b(?:pain|hurts|sore)\b/.test(own)));
    const last = mentions.at(-1);
    const joined = Boolean(last?.strong) && /^ ?(?:,|\+|&|and|also|as well as|plus|the|his|her|their| )*$/.test(between(last!.to, from));
    const denied = /^ (?:isn't|is not|aren't|are not|not|wasn't|doesn't|does not) (?:\w+ )?(?:swollen|swelling|sore|painful|tender|hurt|hurting|stiff|bruised|red|warm|involved|affected|bother\w*)\b/.test(text.slice(to)) || /\b(?:no|not|isn't|rather than|instead of|den(?:y|ies|ied|ying)|without|negative for)(?: (?:any|other|associated|prior|previous|new|significant|pain|numbness|tingling|swelling|weakness|symptoms|problems|issues|injury|trauma|in|of|with|to|the|his|her|their|or|and|either))* *$/.test(unsaid(text.slice(0, from)).slice(clause.from))
      // "She denies weakness, stiffness, neck pain and paresthesias"
      || (!one && !region.sided && /\b(?:den(?:y|ies|ied|ying)|no|without)(?:(?: \w+){1,3},)+ (?:or |and )?$/.test(text.slice(sentenceOf(from + 1).from, from)) && /^ (?:pain|stiffness|problems|symptoms|trouble)(?:,| and| or|\.)/.test(text.slice(to)));
    const reached = /\b(?:radiat\w+|shoot\w*|goes|going|runs?|travel\w*|spread\w*|extend\w*|refer\w*)(?: \w+){0,2} $/.test(text.slice(0, from));
    // "His neck was stiff first": over, or only how it began
    const began = /^ (?:(?:was|were|had been) )?\w+(?: \w+)? (?:prior to|first|at first|before|earlier|initially|too at first)\b/.test(text.slice(to));
    const here = /\b(?:here|in|come|comes|came|visit|appointment) (?:\w+ )?(?:for|about|because of) (?:the |his |her |their )?$/.test(text.slice(0, from));
    const itIs = Boolean(one) && /\b(?:it'?s|it is|is)(?: (?:mostly|mainly|really|just|actually|definitely|only))? (?:the |his |her |their )?$/.test(text.slice(0, from)) && !fine;
    const shown = here || itIs || /^,? (?:that )?(?:she|he|they) (?:just |also )?(?:stubbed|hit|jammed|hurt|twisted|rolled|injured|bumped|banged|smashed|sprained|broke|landed on)\b/.test(text.slice(to)) || (Boolean(one) && /\b(?:slipped|fell|tripped|crashed|rear-ended|accident|went down)\b[^.;]{0,34}$/.test(text.slice(0, from)) && !/\b(?:on|onto|against) (?:the |his |her |their )?$/.test(text.slice(0, from))) || /^,? (?:too|as well)\b/.test(text.slice(to)) || /^,? (?:looked at|checked|evaluated|examined|seen)/.test(text.slice(to)) && /\b(?:wants?|would like|needs?|have|get|asks?)\b/.test(text.slice(clause.from, from));
    const other = OTHER_NAMES.some(([n]) => n === name) && !/groin|kneecap|patella|achilles/.test(name);
    const strong = !began && !denied && !reached && !other && !landing && !idle && !past && (joined || hurt || starts || shown || new RegExp(`\\b${COMPLAINT}\\b`).test(near));
    mentions.push({ region, side, area, from, to, strong, denied, fine, plain: !strong && Boolean(side) && region.sided && !began && !denied && !reached && !landing && !idle && !past });
  }
  // "Thumb, index and middle finger" is the hand, and not one finger of it.
  mentions.forEach((m, i) => {
    const next = mentions[i + 1];
    if (next && m.region.id === "hand" && next.region.id === "hand" && m.area && next.area && m.area !== next.area && /^(?: ?(?:,|\/|and|&|\+) ?)+(?:the )?$|^ $/.test(between(m.to, next.from))) m.several = next.several = true;
  });
  for (const m of mentions) if (m.several || (m.region.id === "hand" && m.area && /\b(?:thumb|index|middle|ring|little|pinky|small)(?: finger)?(?: ?,| and| ?\/| ?&| ?\+)* $/.test(text.slice(0, m.from)))) delete m.area;
  // "Left knee and uh right wrist hurts" names both.
  mentions.forEach((m, i) => {
    const next = mentions[i + 1];
    if (next?.strong && !m.strong && !m.denied && !m.fine && m.plain && /^ ?(?:,|\+|&|and|also|as well as|plus|uh|um|the|his|her|their| )*$/.test(between(m.to, next.from))) m.strong = true;
  });
  // "Her left knee is okay, it's the right one that hurts"
  for (const m of text.matchAll(/\b(left|right)(?: one| side)?(?: (?:that|which|who|is|also|still|really|actually))* (?:hurts|bothers|aches|is sore|sore|painful|swollen|stiff|is the problem)\b/g)) {
    const before = mentions.filter((x) => x.to <= m.index).at(-1);
    if (!before?.region.sided || mentions.some((x) => x.from < m.index + 5 && m.index < x.to)) continue;
    mentions.push({ region: before.region, area: before.area, side: m[1] as Side, from: m.index, to: m.index + m[1].length, strong: true });
  }
  mentions.sort((a, b) => a.from - b.from);

  // ---- Which mentions are complaints
  const places: CapturedPlace[] = [];
  const related = (m: Mention, p: { region: string; side?: Side; area?: string }) =>
    p.region === m.region.id && (!m.side || !p.side || p.side === m.side || p.side === "both") && (m.region.id !== "other" || !m.area || !p.area || p.area === m.area);
  const reachedBy = (m: Mention) => hits.some((h) => ["numb", "travel"].includes(h.kind) && h.from < m.from && m.from < h.to);
  // The plainest naming there is: a complaint, else any that is not denied, else whatever there is.
  const strong = mentions.filter((m) => m.strong);
  const ordered = [strong.length ? [...strong, ...mentions.filter((m) => m.plain)] : [], mentions.filter((m) => !m.denied && !m.fine), mentions.filter((m) => !m.fine)].find((list) => list.length) ?? [];
  const reachedOnly = ordered.every(reachedBy);
  // "Mother had both hips replaced" is not about the patient. "Mother says it is swollen" is.
  const RELATIVE = "(?:husband|wife|spouse|partner|mother|father|mom|dad|brother|sister|son|daughter|friend|roommate|cousin|aunt|uncle|grand\\w+|neighbor|coworker)";
  const personal = new RegExp(`\\b${RELATIVE}(?:(?:'s)? (?:also |just |recently |once )*(?:has|had|have|got|needed|broke|tore|takes|took|uses|used|is having|went through|with the same|with a|with bad|knee|hip|shoulder|back|wrist)\\b|'s\\b)|\\bfamily (?:hx|history)\\b|\\b(?:like|same as) (?:his|her|their) ${RELATIVE}\\b`);
// In a long stretch without commas, only up to where the patient is the subject again.
  const persons: Span[] = [];
  for (const s of sentences)
    for (const part of text.slice(s.from, s.to).matchAll(/[^,;]+/g)) {
      const hit = personal.exec(part[0]);
      if (!hit) continue;
      const from = s.from + part.index;
      const to = from + part[0].length;
      const at = from + hit.index;
      const own = /^(?:his|her|their|my|the) $/.test(text.slice(at - 4, at)) ? at - 4 : /\b(?:his|her|their) $/.exec(text.slice(0, at))?.index ?? at;
      const next = /\b(?:he|she|they|but|it's|its|patient|pt)\b/.exec(text.slice(at + hit[0].length, to));
      persons.push({ from: own, to: next ? at + hit[0].length + next.index : to });
    }
  const personIn = (span: Span): boolean => persons.some((p) => p.from <= span.from && span.to <= p.to);
  for (const m of ordered) {
    const clause = clauseOf(m.from + 1);
    const words = text.slice(clause.from, clause.to);
    const same = places.find((p) => p.region === m.region.id);
    const match = places.find((p) => related(m, p));
    // "Left knee is swollen. Right shoulder pain. Right knee hurts.": said of each in a sentence of its own
    const apart = same && !match && m.strong && m.side && same.side && same.side !== "both" && m.side !== "both" && !same.ask && !wrongly && !corrected.length && sentenceOf(m.from + 1).from > same.to && !FINE.test(words) && !OLD.test(words) && new RegExp(`\\b${COMPLAINT}\\b`).test(words) && new RegExp(`\\b${COMPLAINT}\\b`).test(text.slice(sentenceOf(same.from + 1).from, sentenceOf(same.from + 1).to));
    if (personIn(m) || (reachedBy(m) && !reachedOnly)) continue;
    if (match) {
      m.key = match.key;
      // "The one with the old plate in it, and that one's fine" does not name the side
      const about = text.slice(sentenceOf(m.from + 1).from, sentenceOf(m.from + 1).to);
      const well = /\b(?:that|this) (?:one|side)(?:'s| is| has been| feels) (?:fine|ok|okay|good|normal)\b|\bthe (?:one|side) with the old\b/.test(about);
      if (!match.side && m.side && !well) match.side = m.side;
      if (match.area && m.area && m.area !== match.area && ((match.area === "finger" && /finger|thumb|pinky/.test(m.area)) || (match.area === "foot" && m.area !== "foot"))) match.area = m.area;
      if (!match.area && m.area && m.region.id !== "hand") match.area = m.area;
      continue;
    }
    // The other side, and it is only said to be well or to have been hurt long ago
    if (same && m.side && !apart) {
      if (FINE.test(words) || OLD.test(words) || new RegExp(`\\bnot?\\b[^,]*$`).test(text.slice(clause.from, m.from))) continue;
      if (same.side && opposite(same.side) === m.side && new RegExp(`\\b${COMPLAINT}\\b`).test(words) && /\b(?:also|too|as well|and|now|other)\b/.test(words)) {
        // a second complaint of its own
      } else {
        m.key = undefined;
        same.ask = `The text says ${same.side} and ${m.side}`;
        continue;
      }
    }
    if (places.length && !same) {
      // "Goes to about the calf" is where the pain of the back travels
      const part = m.region.id === "other" && /calf|thigh|shin|forearm|upper arm/.test(m.area ?? "");
      if (part && places.some((p) => regionOf(p.region).travels === (/arm/.test(m.area!) ? "arm" : "leg")) && !/\b(?:also|too|second|separate)\b/.test(words)) continue;
      const known = [...places].some((p) => regionOf(p.region).limb === ({ foot: "foot", hand: "hand" } as Record<string, string>)[m.region.id]);
      // "Left foot feels numb" belongs to the back that it comes from
      const limbOf: Record<string, string[]> = { foot: ["leg", "foot"], hand: ["arm", "hand"] };
      if (places.some((p) => limbOf[m.region.id]?.includes(regionOf(p.region).limb ?? "")) && /\b(?:numb\w*|tingl\w*|asleep)\b/.test(words) && !/\b(?:pain\w*|hurts?|sore|aches?|swollen|swelling)\b/.test(words)) continue;
      if (known && !new RegExp(`\\b(?:also|too|second|other|and|plus|\\+)\\b`).test(text.slice(Math.max(0, clause.from - 3), m.to + 12)) && !m.side) continue;
      if (OLD.test(words) && !/\b(?:pain|hurts|sore)\b/.test(words)) continue;
    }
    // Named beside another, and nothing says that it hurts: someone has to say so.
    const maybe = (places.length > 0 && !m.strong) || apart || m.denied;
    const key = `p${places.length + 1}`;
    m.key = key;
    places.push({ key, region: m.region.id, from: m.from, to: m.to, ...(m.region.sided && m.side ? { side: m.side } : {}), ...(m.area ? { area: m.area } : {}), ...(maybe ? { maybe } : {}) });
  }
  // "Hand pain. Right thumb." The second names the first more exactly.
  for (const m of mentions) {
    const p = places.find((x) => related(m, x));
    if (m.key || (reachedBy(m) && !(p && !p.side && m.side))) continue;
    if (!p || personIn(m) || FINE.test(text.slice(clauseOf(m.from + 1).from, clauseOf(m.from + 1).to))) continue;
    m.key = p.key;
    if (!p.side && m.side && !regionOf(p.region).sided === false) p.side = m.side;
    if (!p.area && m.area && m.strong) p.area = m.area;
  }
  // A side on its own completes a place that has none: "knee pain, left"
  for (const p of places) {
    const region = regionOf(p.region);
    if (p.side || !region.sided) continue;
    // "Knee pain. Left."
    const alone = /^[^.;]*[.;]\s*(left|right|both)(?: (?:one|side|knee|hip))?(?= *[.;,]|$)/.exec(text.slice(p.to));
    if (alone) { p.side = alone[1] as Side; continue; }
    const near = new RegExp(`\\b(?:the |on the )?(left|right)(?: one| side)?\\b(?! (?:leg|arm|hand|foot))`).exec(unsaid(text).slice(p.to, sentenceOf(p.from + 1).to));
    if (near) {
      const clause = clauseOf(p.to + near.index + 1);
      const beside = /^(?:[\s,.:()-]|\b(?:pain|ache|aches|hurts|sore|soreness|swelling|injury|problem|on|the|his|her|their)\b)*$/.test(unsaid(text).slice(p.to, p.to + near.index));
      if (!beside && !/^[\s,.:(]*(?:(?:the|on|one|side|left|right) ?)+[\s)]*$/.test(unsaid(text).slice(clause.from, clause.to))) p.ask = `Is “${near[1]}” the side of the ${region.noun}?`;
      else p.side = near[1] as Side;
    }
  }
  // Without a body part in the text, it is about the one that is open.
  const open = before[0];
  const assumed = !places.length && open;
  if (assumed) places.push({ key: "p1", region: open.region, from: 0, to: 0, ...(open.side ? { side: open.side } : {}), ...(open.area ? { area: open.area } : {}) });
  for (const c of corrected) {
    const p = places.find((x) => x.side && Math.abs(x.from - c.now) < 30 && between(c.now, c.now + 6).startsWith(x.side));
    if (p) p.ask = undefined;
  }
  // Two sides, and nothing says which: neither is taken.
  for (const p of places) if (p.ask?.startsWith("The text says")) delete p.side;
  for (const m of mentions) {
    if (!m.key) m.key = places.find((p) => related(m, p) && (m.side === p.side || !m.side))?.key;
    if (m.key && !OTHER_NAMES.some(([n]) => text.slice(m.from, m.to).endsWith(n)) && !hits.some((h) => h.from < m.to && m.from < h.to && h.kind !== "cue")) {
      if (!m.region.sided && m.side && new RegExp(`^${A_SIDE}[- ]sided `).test(text.slice(m.from, m.to))) {
        mark({ from: m.from + text.slice(m.from, m.to).indexOf("sided") + 6, to: m.to }); // "left-sided low back pain"
        continue;
      }
      const adjective = new RegExp(`^(?:${A_SIDE}[ -]+)?(${ADJECTIVE}) `).exec(text.slice(m.from, m.to));
      mark(m);
      if (adjective) for (let i = m.from + adjective[0].length - adjective[1].length - 1; i < m.from + adjective[0].length; i++) taken[i] = 0;
    }
  }
  if (!places.length) return { text: original, places, links: [], proposals: [], unread: leftovers(text, taken, sentences) };

  const foreign: Span[] = [];
  // Without commas, "he had the left one scoped in 2018" ends where the next one speaks.
  const longClip = (span: Span, at: number): Span => {
    if (span.to - span.from < 70) return span;
    const before = [...text.slice(span.from, at).matchAll(/\b(?:he|she|they|but|and|patient|pt)\b/g)].at(-1);
    const after = /\b(?:he|she|they|but|and|it's|its|now|this)\b/.exec(text.slice(at + 10, span.to));
    return { from: before && at - span.from - before.index < 34 ? span.from + before.index : at, to: after ? at + 10 + after.index : span.to };
  };
  // "Calf isn't swollen" beside a knee says nothing about the knee. A limb that feels numb does
  // say something about the back.
  for (const m of mentions) {
    if (m.key || places.some((p) => p.region === m.region.id)) continue;
    const clause = clauseOf(m.from + 1);
    const words = text.slice(clause.from, clause.to);
    if (!/^ (?:is|isn't|was|wasn't|are|aren't|were|has|hasn't|does|doesn't|feels|looks|hurts|aches|not|ok|okay|fine|swollen|sore|stiff|bruised|nontender|non-tender)\b/.test(text.slice(m.to)) || /\b(?:numb\w*|tingl\w*|asleep|n\/t)\b/.test(words)) continue;
    const clip = longClip(clause, m.from);
    if (!mentions.some((x) => x.key && x.from >= clip.from && x.to <= clip.to)) foreign.push(clip);
  }
  // Another side or another person's: what is said there is not about the patient's complaint.
  foreign.push(...persons);
  for (const m of mentions) {
    if (m.key || !m.side) continue;
    const p = places.find((x) => x.region === m.region.id);
    if (p) foreign.push(longClip(clauseOf(m.from + 1), m.from));
  }
  // "denies neck pain" beside a shoulder is not about pain in the shoulder
  const elsewhere = mentions.filter((m) => !m.key && !places.some((p) => p.region === m.region.id) && !OTHER_NAMES.some(([n]) => n === text.slice(m.from, m.to))).map((m) => clauseOf(m.from + 1));
  // "broke the left one years ago" beside a right wrist
  for (const m of text.matchAll(/\b(?:the |his |her |their )?(left|right|[lr](?= (?:side|one)\b)|other|opposite)(?: one| side| knee| wrist| hip| shoulder| ankle| hand| foot| elbow)?\b/g)) {
    const clause = clauseOf(m.index + 1);
    const clip = longClip(clause, m.index);
    const words = text.slice(clip.from, clip.to);
    const sided = places.filter((p) => p.side === "left" || p.side === "right");
    if (sided.length !== places.length || !sided.length) continue;
    const isOther = /other|opposite/.test(m[1]) ? /\b(?:other|opposite) (?:one|side|knee|wrist|hip|shoulder|ankle|hand|foot|elbow)\b/.test(m[0]) : sided.every((p) => p.side !== sideOf(m[1]));
    if (isOther && (FINE.test(words) || OLD.test(words)) && !corrected.some((c) => c.from <= m.index && m.index < c.to)) foreign.push(longClip(clause, m.index));
  }
  const isForeign = (h: Span) => foreign.some((f) => h.from >= f.from && h.to <= f.to + 1);

  // ---- What is found beside each place. The words depend on the region.
  const placeAt = (at: number, to = at): CapturedPlace => {
    const s = sentenceOf(at);
    // "swelling of the left knee"
const verb = /^(?:hit|struck|bump|bang|jam|stub|smash|twist|roll|sprain|hurt|injur|tweak|strain|drop|crush|kick)/.test(text.slice(at, to));
    const predicate = !verb && /\b(?:is|are|was|were|it's|its|looks|feels|feel|look)(?: \w+)? $/.test(text.slice(Math.max(0, at - 24), at));
    const next = predicate ? undefined : mentions.find((m) => m.key && m.from >= to && m.from - to < 22 && (verb ? /^ ?(?:(?:of|in|on|to|at|over|around|for|with|by) )?(?:the |his |her |their )?(?:(?:back|front|top|side|tip|end|inside|outside) of )?(?:the |his |her |their )?$/ : /^(?: ?(?:of|in|on|to|at|over|around|for|with)(?: (?:the|his|her|their|that|this))? ?| )$/).test(between(to, m.from)));
    const inClause = mentions.filter((m) => m.key && m.from <= at && m.from >= s.from).at(-1);
    const earlier = mentions.filter((m) => m.key && m.from <= at).at(-1);
    const later = mentions.find((m) => m.key && m.from > at);
    const within = mentions.find((m) => m.key && m.from < to && at < m.to);
    return places.find((p) => p.key === (within ?? next ?? inClause ?? earlier ?? later)?.key) ?? places[0];
  };
  // "Difficulty pushing up" in a sentence of its own is about the place that has this answer.
  const placeFor = (h: Span, q: string, option: string): CapturedPlace => {
    const p = placeAt(h.from, h.to);
    const offers = (x: CapturedPlace) => (q === "limits" ? regionOf(x.region).limits : q === "symptoms" ? regionOf(x.region).symptoms : []).some((o) => o.id === option);
    const s = sentenceOf(h.from);
    if (offers(p) || mentions.some((m) => m.key && m.from >= s.from && m.to <= s.to)) return p;
    const others = places.filter(offers);
    return others.length === 1 ? others[0] : p;
  };
  const IT = (id: string) => {
    const word = { front: "front", back: "back", top: "top", inner: "inside|inner side", outer: "outside|outer side|side", palm: "palm side", middle: "middle", bottom: "bottom" }[id.split("-")[1] ?? ""];
    return word ? `|(?:on )?(?:the )?(?:${word})(?: part| side)? of (?:it|that)|(?:on )?(?:the )?(?:${word.replace(/\|(?:outside|inside) side|\|side$/g, "")}) (?:part|side|aspect)` : "";
  };
  const optionsAt = (regionId: string, words: Record<string, string>, options: Option[], q: string) => {
    for (const option of options) {
      const pattern = words[option.id];
      if (!pattern) continue;
      for (const m of text.matchAll(new RegExp(`(?<![a-z0-9'])(?:${pattern}${q === "spots" ? IT(option.id) : ""})(?![a-z0-9])`, "g"))) {
        let word = m[0].trimEnd();
        const lead = /^(?:on |in )?(?:the |his |her |their )/.exec(word)?.[0].length ?? 0;
        // "Bumped the back of her head": the article went with the word before
        if (lead && word.length > lead && !isFree(m.index, m.index + lead)) word = word.slice(lead);
        const to = m.index + m[0].trimEnd().length;
        const from = to - word.length;
        if (!word || placeFor({ from, to }, q, option.id).region !== regionId) continue;
        // "cannot turn the head to the left" is not where it hurts
        if (q === "spots" && /\b(?:turn|look|rotat|lean|bend|tilt|twist)\w*\b[^,;.]*$/.test(text.slice(sentenceOf(from).from, from)) && /left|right/.test(word)) continue;
        const clash = mentions.some((x) => x.key && from < x.to && x.from < to && from >= x.from && to <= x.to);
        if (clash && q !== "spots") continue;
        const named = (i: number) => mentions.some((x) => x.from <= i && i < x.to);
        if (taken.subarray(from, to).some((x, i) => x && !(q !== "symptoms" && !clash && named(from + i)))) continue;
        hits.push({ kind: q === "limits" ? "limit" : "pick", q, option: option.id, from, to, word, groups: [] });
        mark({ from, to });
      }
    }
  };
  const regions = [...new Set(places.map((p) => p.region))].map(regionOf);
  for (const r of regions) optionsAt(r.id, LIMIT_WORDS, [...r.limits].sort((a, b) => (LIMIT_WORDS[b.id]?.length ?? 0) - (LIMIT_WORDS[a.id]?.length ?? 0)), "limits");
  for (const r of regions) optionsAt(r.id, SYMPTOM_WORDS, r.symptoms, "symptoms");
  for (const r of regions) optionsAt(r.id, r.id === "hand" ? { ...SPOT_WORDS, ...HAND_SPOTS } : SPOT_WORDS, [...r.spots, { id: "all-over", label: "" }], "spots");
  for (const [option, pattern] of Object.entries(TREATMENT_WORDS)) scan("pick", pattern, (m) => {
    // "Pt is a 52 year old" is the patient. "PT is going well" is physical therapy.
    if (option === "therapy" && /^pt$/.test(m[0].trim())) {
      const [at, rest] = [original.slice(m.index, m.index! + 2), text.slice(m.index! + 2)];
      if (at === "pt" && /(?:w\/|with|per|by|from|to) $/.test(text.slice(0, m.index)) && !/relief|help|better|improv/.test(text.slice(Math.max(0, m.index! - 30), m.index))) return null;
      if (at === "Pt" || /^ (?:is|was) (?:an?|here|in|seen|\d)\b/.test(rest)) return null;
      if (at === "pt" && /(?:^|[.;\n] *)$/.test(text.slice(0, m.index)) && /^ (?:is|was|has|had|did|with|in|for|gives|gave|and)\b/.test(rest)) return null;
    }
    return { q: "treatments", option };
  });
  scan("pain", "pain(?:s|ful)?|hurt(?:s|ing)?|sore(?:ness)?|ach(?:es?|y|ing|iness)|discomfort|tender(?:ness)?|throbb(?:ing|s)|burning");

  // ---- Words that change what stands beside them
  const cues = (pattern: string) => [...text.matchAll(new RegExp(`(?<![a-z0-9'])(?:${pattern})(?![a-z0-9])`, "g"))].map((m) => ({ from: m.index, to: m.index + m[0].length, word: m[0] }));
  const MINUS = [...text.matchAll(/\(-\) ?(?=[a-z])|(?<=[,;] ?)- ?(?=[a-z])/g)].map((m) => ({ from: m.index, to: m.index + m[0].length, word: "no" })); // "+ swelling, - bruising"
  const NEGS = [...MINUS, ...cues("den(?:y|ies|ied|ying)|no|nothing|not|without|w\\/o|never|nor|neither|(?:is|are|was|were|does|do|did|has|have|had)n't|negative(?: for)?(?= [a-z])|neg(?: for)?(?= [a-z])|absent|free of")].sort((a, b) => a.from - b.from).filter((n) => !(n.word === "no" && /^ *(?:[,;.)]|$)/.test(text.slice(n.to)))) // "swelling: no, weakness: yes"
    .filter((n) => !/^not$/.test(n.word) || !/^ (?:only|just|sure|certain)/.test(text.slice(n.to)));
  const HEDGES = cues("maybe|might(?: be| have)?|possibl[ey]|perhaps|may (?:be|have)|not (?:really )?sure|unsure|thinks?|questionable|\\?|could be|seems?(?: like)?|probably|if|unclear|i guess|sometimes wonders|suspects?|sort of|kind of|supposedly|borderline|equivocal|some days maybe");
  const GONE = cues("resolved|gone(?: now| away)?|went away|went down|gone down|no longer|used to(?: have| be)?|at first|initially|better now|(?:has |is |has been )?improv(?:ed|ing)|(?:is |much |getting )?better|stopped|subsided|cleared up|went back to normal|for a few (?:minutes|hours|days)|right after|afterwards?|earlier(?: this| last)?|(?:was|were|had been)(?= (?:swollen|bruised|stiff|numb))|not anymore|any ?more|faded|mostly gone");
  const HARD = "(?:difficult(?:y|ies)?(?: with| in)?|diff(?: w\\/| with)?|trouble(?: with)?|(?:a )?hard time|hard to|(?:doesn't|does not|didn't|did not|won't) (?:want|like) to(?= (?:put|bear|walk|stand|use|move|bend|lift|grip|straighten))|(?:can|able to) only|(?:partial|reduced|decreased)(?= (?:flexion|extension|bending|grip))|unable(?: to)?|can't|cannot|can not|can barely|barely able to|struggl(?:es|ing|ed)(?: to| with)?|painful to|hurts to|hurts (?:when|with|while)|painful with|problems? (?:with )?|tough to|limited(?: with| in| by)?|not able to|isn't able to|couldn't|could not|pain (?:with|when|while|on)|worse (?:with|when|on|after|going)|aggravated by|limits?|inability to|issues with|refuses to|avoid(?:s|ing)|hesitant to|worst (?:with|when)|increase[sd]? with|interferes with|won't|no longer able to)";
  const hardBefore = cues(HARD);
  // "pain with stairs" makes the pain worse. It is not said to be hard to do.
  const worsens = (w: string) => /^(?:pain |painful with|worse |worst |aggravated|increase|hurts (?:when|with|while))/.test(w);
  const HARD_AFTER = /^(?:[a-z ]{0,12}?) (?:bothers?|aggravates?|kills|irritates)\b|^(?:[a-z0-9> ]{0,28}?)?(?: is| are| was| gets| has been|'s| being)(?: \w+)? (?:hard|difficult|tough|a problem|painful|rough|a struggle|impossible|limited|challenging|the worst|the hard part|the hardest(?: part)?|miserable|awful|terrible|an issue|a pain|bad)\b|^ diff\b|^(?: (?:more than|over|for|>)? ?\d+ ?(?:min(?:ute)?s?|hours?|hrs?))? (?:hurts|difficult|difficulty|limited|painful)\b/;
  const EASY_AFTER = /^(?:[a-z ]{0,20}?)?(?: is| are)(?: \w+)? (?:fine|ok|okay|no problem|not (?:a )?(?:problem|hard|difficult|an issue)|normal|unaffected|unlimited|good)\b|^(?: on it| around)? (?:ok|okay|fine|normally|without (?:difficulty|trouble|a problem|pain|issue))\b/;

  const inOrder = [...hits].sort((a, b) => a.from - b.from);
  const findings = inOrder.filter((h) => !["cue", "avoid", "time"].includes(h.kind));
  const asList = (from: number, to: number) => /^(?:[\s,/&+]|\b(?:and|or|nor|any|no|the|a|an|in|on|of|to|his|her|their|other|associated|significant|much|new|current|recent|known|obvious|overlying|visible|also|with|some|real|legs?|arms?|hands?|it|radiating|numbness|tingling)\b)*$/.test(between(from, to));

  // "no" reaches the first thing after it, and on through a list. A denial reaches further. What
  // may or may not belong to the list is asked.
  const polarity = (h: Hit): "yes" | "no" | "ask" => {
    const s = sentenceOf(h.from);
    if ((["symptoms", "limits", "spots"].includes(h.q ?? "") || ["numb", "pain", "travel"].includes(h.kind)) && /^ *(?:[:=-]|is|are|was|were)? *(?:none|no|absent|negative|neg|denied|not present|not reported|,? ?(?:and |but )?(?:she|he|they|the patient|patient|pt) (?:said|says) (?:no|not|none))(?= *(?:[,;.)]|$))/.test(text.slice(h.to, s.to + 1))) return "no";
    if (/^ *[:=?-]? *(?:yes|present|positive)\b/.test(text.slice(h.to, s.to))) return "yes";
    // "swollen yes bruised no numb no"
    if (/^ no\b(?! (?:longer|more))/.test(text.slice(h.to)) && /\b(?:yes|no) $/.test(text.slice(s.from, h.from))) return "no";
    const neg = NEGS.filter((n) => n.to <= h.from && n.from >= s.from && !hits.some((x) => x !== h && ["deny", "nosurgery", "state", "response", "injury"].includes(x.kind) && x.from <= n.from && n.to <= x.to)).at(-1)
      // the list goes on after a whole phrase such as "denies injury"
      ?? undefined;
    const phrase = hits.filter((x) => ["deny", "nosurgery"].includes(x.kind) && x.from >= s.from && x.to <= h.from && /^(?:den|no\b|never|without|w\/o|neg)/.test(x.word)).at(-1);
    const isPhrase = Boolean(phrase && (!neg || phrase.to > neg.to));
    const start = isPhrase ? phrase : neg;
    if (!start) return "yes";
    // "right shoulder (not the left), pain": what is in brackets ends there
    if (/^[^(]*\)/.test(between(start.to, h.from))) return "yes";
    const word = start.word;
    let gap = between(start.to, h.from);
    // What stands in between as a finding of its own is part of the list.
    for (const x of findings.filter((f) => f.from >= start.to && f.to <= h.from)) gap = gap.replace(text.slice(x.from, x.to), " ".repeat(2));
    for (const x of mentions.filter((f) => f.from >= start.to && f.to <= h.from)) gap = gap.replace(text.slice(x.from, x.to), "  ");
    if (new RegExp(TURN).test(gap)) return "yes";
    const inList = findings.filter((f) => f.from >= start.to && f.to <= h.from);
    const denies = /^den|^neg/.test(word);
    const last = inList.at(-1);
    // "no injury, woke up with foot pain, toe swollen": the list ended before
    if (last && last !== start && polarity(last) === "yes") return "yes";
    const joint = last ? between(last.to, h.from) : gap;
    const first = !last && !isPhrase;
    if (first || (isPhrase && !last && !/,/.test(joint) && /\b(?:or|nor)\b|\//.test(joint))) {
      const between = gap.replace(/\b(?:any|a|an|the|no|more|or|nor|much|other|using|used|taking|taken|tried|try|really|in|on|at|of|to|current|significant|has|have|had|been|did|does|gotten|done|formal|yet)\b/g, "");
      if (/[()]/.test(gap) || /\w[^,]*,/.test(between)) {
        // "No deformity, swelling, or discoloration": a word that is not known stands in the list
        if (/[()]/.test(gap)) return "yes";
        return /^[^.;]*?, ?(?:or|nor) /.test(text.slice(h.to, s.to)) && !new RegExp(TURN).test(gap) && /^ ?(?:\w+(?: \w+)?, ?)+$/.test(gap) ? "no" : denies || /^ ?\w+(?: \w+)?, ?$/.test(gap) ? "ask" : "yes";
      }
      if (h.q === "treatments" || h.q === "spots") return first && !/\w/.test(between) ? "no" : "yes";
      if (/,/.test(gap)) return "ask";
      // "no significant swelling", but not "no one has looked at the swelling"
      return gap.trim().split(/\s+/).filter(Boolean).length <= 4 ? "no" : "ask";
    }
    if (h.q === "treatments") return last?.q === "treatments" && /,|\b(?:or|nor)\b/.test(joint) ? "ask" : "yes";
    if (["response", "details", "seen", "imaging", "worse-side"].includes(h.q ?? "") || h.kind === "injury") return /\bor\b|\bnor\b/.test(joint) ? "ask" : "yes";
    if (h.q === "spots") return /\bor\b/.test(joint) ? "ask" : "yes";
    if (h.kind === "pain") return /\b(?:or|nor)\b/.test(joint) ? "no" : /,/.test(joint) ? (denies ? "ask" : "yes") : "yes";
    if (!asList(0, 0) || !/^[^]*$/.test(joint)) return "ask";
    const loose = joint.replace(/\b(?:and|or|nor|any|no|the|a|in|on|of|to|his|her|their|other|associated|significant|new|also|with|either|both|legs?|arms?|left|right)\b|[\s,/&+]/g, "");
    if (/\b(?:or|nor)\b|\//.test(joint) && !loose) return "no";
    const rest = text.slice(h.to, s.to);
    const closes = / (?:or|nor) /.test(h.word) || /^[^.;]*?,? (?:or|nor) /.test(rest) && !new RegExp(`^[^.;]*?(?:${TURN})[^.;]*? or `).test(rest);
    if (/,/.test(joint)) return denies || isPhrase ? (closes && !loose ? "no" : "ask") : closes && !loose ? "no" : "ask";
    if (closes && !loose) return "no"; // "no arm pain numbness or weakness"
    if (/\band\b|&|\+/.test(joint)) return denies && !loose ? "no" : loose ? "yes" : "ask";
    return "yes"; // "no bruising stairs are hard"
  };

  const proposals: Proposal[] = [];
  const propose = (place: string, h: Span, question: string, rest: Partial<Proposal>) =>
    void proposals.push({ id: "", place, question, from: h.from, to: h.to, ...rest });

  // Why a finding cannot be taken as said. Undefined if it can.
  const doubt = (h: Hit): string | undefined => {
    const s = sentenceOf(h.from);
    if (s.asks) return "The text asks this";
    const clause = clauseOf(h.from);
    const others = findings.filter((f) => f !== h && f.from >= clause.from && f.to <= clause.to);
    const free = (from: number, to: number) => !others.some((f) => f.from >= from && f.to <= to && !asList(Math.min(f.to, h.from), Math.max(f.to, h.from) === f.to ? h.from : h.from));
    const hedge = HEDGES.find((c) => c.from >= clause.from - 1 && c.to <= clause.to + 1 && !hits.some((x) => ["state", "response"].includes(x.kind) && x.from <= c.from && c.to <= x.to) && ((c.to <= h.from && h.from - c.to < 40 && free(c.to, h.from)) || (c.from >= h.to && c.from - h.to < 24 && free(h.to, c.from) && (/not|unsure|unclear|\?|thinks|guess/.test(c.word) || (/maybe|possibl|probabl/.test(c.word) && /^ *(?:[,;.)]|$|(?:he|she|they|it|but|and)\b)/.test(text.slice(c.to)))))));
    if (hedge) return `“${original.slice(hedge.from, hedge.to)}” leaves it open`;
    if (fixes.some((f) => f.from >= h.to && f.from - h.to < 12)) return "It may have been taken back";
    if (["symptoms", "limits", "sensation", "spots"].includes(h.q ?? "") || h.kind === "numb" || h.kind === "travel") {
      const gone = GONE.find((c) => !(h.kind === "limit" && /any ?more/.test(c.word)) && c.from >= s.from && c.to <= s.to && ((c.from >= h.to && c.from - h.to < 45 && free(h.to, c.from) && !(/^(?:right after|afterwards?|earlier|at first|initially)/.test(c.word) && c.from - h.to > 14)) || (c.to <= h.from && h.from - c.to < 14 && free(c.to, h.from))));
      if (gone) return `“${original.slice(gone.from, gone.to)}”: is it still there?`;
    }
    return undefined;
  };
  const avoided = (h: Hit) => {
    const clause = clauseOf(h.from);
    return hits.some((a) => a.kind === "avoid" && a.from >= clause.from && a.to <= h.from && !new RegExp("\\b(?:tried|helps?|helped|because|she|he|they|it|says?|said)\\b").test(between(a.to, h.from)));
  };
  const withNo = (h: Hit, ask: string | undefined) => {
    const p = polarity(h);
    // "Denies injury, swelling, numbness": most likely all of it, but it is asked.
    const word = NEGS.filter((n) => n.to <= h.from && n.from >= sentenceOf(h.from).from).at(-1)?.word ?? "";
    return { no: p === "no" || (p === "ask" && /^den/.test(word)), ask: ask ?? (p === "ask" ? (/^den/.test(word) ? "Is this denied too?" : "Is this part of what is denied?") : undefined) };
  };
  const limitedTo = (h: Span, q: string, place: CapturedPlace) => {
    const concern = { id: "", region: place.region, side: place.side, area: place.area, answers: {}, shared: {}, notes: [] } as Concern;
    return questionOf(concern, q)?.options ?? [];
  };

  // ---- Events
  const injuries = findings.filter((h) => h.kind === "injury" && !isForeign(h) && !avoided(h));
  const isOld = (h: Hit) => {
    const clause = clauseOf(h.from);
    const words = clause.to - clause.from > 90 ? text.slice(Math.max(clause.from, h.from - 30), Math.min(clause.to, h.to + 32)) : text.slice(clause.from, clause.to);
    return /\b(?:years ago|prior|previous|previously|hx|h\/o|history|last (?:year|season)|in (?:19|20)(?:[01]\d|2[0-5]))\b/.test(words);
  };
  for (const h of injuries) if (h.option === "fall" && /^(?:slip|trip|stumbl)/.test(h.word) && /^[^.;]{0,40}\b(?:(?:didn't|did not|never) (?:actually |really )?fall|without falling|no fall|not fall|caught (?:him|her|them)self(?! (?:with|on)))\b/.test(text.slice(h.to))) h.ask = "The text says that there was no fall";
  const real = injuries.filter((h) => polarity(h) === "yes" && !isOld(h));
  const joinedTo = new Set(places.filter((p) => mentions.some((m) => m.key && m.to <= p.from && m.to > p.from - 40 && /^ ?(?:,|\+|&|and|also|as well as|plus|the|his|her|their| )*$/.test(between(m.to, p.from)))).map((p) => p.key));
  const separate = (p: CapturedPlace) => !joinedTo.has(p.key) && /\b(?:also|separate(?:ly)?|unrelated|another|second|in addition|while (?:here|she's here|he's here)|different)\b/.test(text.slice(Math.max(0, sentenceOf(p.from + 1).from), p.from));
  const strongest = (list: Hit[]) => list.find((h) => h.option !== "other-injury" && !h.ask) ?? list.find((h) => h.option === "other-injury") ?? list[0];
  const links: Link[] = [];
  const causeOf = new Map<string, Hit>();
  const main = strongest(real);
  const isNone = (h: Hit) => h.kind === "deny" && h.q === "mechanism";
  const noInjury = hits.filter((h) => isNone(h) && !isForeign(h));
  const stated = hits.filter((h) => h.kind === "state" && h.q === "mechanism");
  if (places.length > 1) {
    const own = new Map(places.map((p) => [p.key, [...real, ...noInjury].filter((h) => placeAt(h.from, h.to).key === p.key)]));
    const [first, ...rest] = places;
    const together = (p: CapturedPlace) => main && !separate(p) && (sentenceOf(main.from).from <= p.from || p.from < main.from);
    // One event is told and no other. Each place that is not set apart was hurt by it.
    const events = real.filter((h) => h.option !== "other-injury" || h === main);
    const apart = rest.filter((p) => separate(p) || (own.get(p.key) ?? []).some((h) => h !== main && isNone(h)) || (main && noInjury.length > 0));
    // "1) Knee pain for 3 months. 2) Shoulder pain after lifting a box": that event is the shoulder's.
    const names = (span: Span, key: string) => mentions.some((m) => m.key === key && m.from >= span.from && m.to <= span.to);
    const its = main && places.find((p) => p !== first && names(sentenceOf(main.from), p.key) && !names(sentenceOf(main.from), first.key) && first.from < main.from);
    if (main && its) causeOf.set(its.key, main);
    else if (main && events.length >= 1) {
      causeOf.set(first.key, main);
      for (const p of rest) {
        if (apart.includes(p) || !together(p)) continue;
        const s = sentenceOf(main.from);
        const named = [first, p].every((x) => mentions.some((m) => m.key === x.key && m.from >= s.from && m.to <= s.to));
        const ahead = main.from < first.from;
        const listed = sentenceOf(first.from + 1) === sentenceOf(p.from + 1);
        links.push({ place: p.key, with: first.key, groups: ["event"], ...(named || ahead || listed ? {} : { ask: "Did the same event hurt both?" }) });
      }
    }
    for (const p of places) {
      if (links.some((l) => l.place === p.key)) continue;
      const mine = strongest((own.get(p.key) ?? []).filter((h) => !isNone(h)));
      if (mine) causeOf.set(p.key, mine);
      else if (p === first && apart.length && causeOf.get(p.key) && placeAt(main.from, main.to).key !== p.key) causeOf.delete(p.key);
    }
  } else if (main) causeOf.set(places[0].key, main);

  for (const [key, h] of causeOf) {
    const own = real.filter((x) => x !== h && !x.ask && x.option !== h.option && x.option !== "other-injury" && !["fall", "vehicle"].includes(h.option!) && placeAt(x.from, x.to).key === key);
    propose(key, h, "mechanism", { option: h.option, ...(doubt(h) || h.ask || own.length ? { ask: doubt(h) ?? h.ask ?? "The text names more than one cause" } : {}) });
    if (h.groups.includes("tripped") || real.some((x) => x.groups.includes("tripped"))) propose(key, h, "details", { option: "tripped" });
    for (const d of hits.filter((x) => x.q === "details" && !isForeign(x))) {
      const s = sentenceOf(h.from);
      const near = d.from >= s.from && d.to <= s.to;
      if (!near && !(d.option === "sport" && !["work"].includes(d.option!))) continue;
      if (places.length > 1 && !near) continue;
      if (!["fall", "twist", "hit", "lift"].includes(h.option!) || (d.option && ["on-ice", "stairs-fall", "height"].includes(d.option) && h.option !== "fall")) continue;
      propose(key, d, "details", { option: d.option, ...(near && !h.ask ? {} : { ask: "Is this how it happened?" }) });
    }
  }
  const mechanismFor = (key: string) => proposals.some((p) => p.place === key && p.question === "mechanism");
  for (const h of [...noInjury, ...stated]) {
    const all = places.length > 1 && /\b(?:either|both|neither)\b/.test(text.slice(h.to, h.to + 20));
    for (const p of all ? places : [places.length > 1 && h.from < places[0].from ? places[0] : placeAt(h.from, h.to)]) {
      const value = h.kind === "state" ? { state: h.option as "unsure" | "declined" } : { option: h.option };
      const now = proposals.find((x) => x.place === p.key && x.question === "mechanism" && !x.state);
      if (h.kind === "deny" && h.option === "no-injury" && /^no (?:falls?|accident)/.test(h.word) && injuries.some((x) => x.option === "overuse")) h.ask = "Was it the work that started it?";
      if (now && (now.option === h.option || (h.kind === "state" && h.option === "unsure"))) continue;
      if (now && now.ask && now.option !== "no-injury") {
        if (now.option === "overuse" && !h.ask) { now.ask = "Was this what started it?"; }
      }
      const clash = now && !now.ask;
      if (clash) now.ask = "The text says both that there was an injury and that there was none";
      propose(p.key, h, "mechanism", { ...value, ...(clash || h.ask || doubt(h) ? { ask: clash ? now.ask : (h.ask ?? doubt(h)) } : {}) });
    }
  }

  // ---- Surgery
  // "Not up for surgery" says nothing about an earlier one.
  const denied = (h: Hit) => {
    const neg = NEGS.filter((n) => n.to <= h.from).at(-1);
    return Boolean(neg) && !/[a-z]/.test(between(neg!.to, h.from).replace(/\b(?:any|prior|previous|past|other|had|have|has|a|an|or|nor|and|the|of|history|hx|on|to|his|her|their|known|injur\w*|problems?|been|knee|hip|shoulder|wrist|hand|back|neck|foot|ankle|elbow|left|right)\b/g, ""));
  };
  const surgeries = hits.filter((h) => h.kind === "surgery" && !isForeign(h) && !avoided(h) && polarity(h) !== "no");
  for (const h of hits.filter((x) => x.kind === "nosurgery" || (x.kind === "surgery" && !isForeign(x) && polarity(x) === "no" && denied(x)) || (x.kind === "state" && x.q === "surgery"))) {
    if (isForeign(h)) continue;
    const after = text.slice(h.to, h.to + 24);
    const all = places.length > 1 && (/\b(?:either|both|any of)\b/.test(after) || h.from > places.at(-1)!.from && /\bno (?:prior )?surger(?:y|ies)\b/.test(h.word) && !mentions.some((m) => m.key && m.from > h.to && m.from < h.to + 24) && links.length > 0 && sentenceOf(h.from) !== sentenceOf(places.at(-1)!.from + 1));
    for (const p of all ? places : [placeAt(h.from, h.to)]) propose(p.key, h, "surgery", h.kind === "state" ? { state: h.option as "unsure" | "declined" } : { option: "no-surgery", ...(doubt(h) ? { ask: doubt(h) } : {}) });
  }
  const operation = new Map<string, Hit>();
  for (const h of surgeries) {
    if (/^(?:surger(?:y|ies)|sx|operations?)$/.test(h.word) && /\b(?:since|after|before)\b[a-z ]{0,8}$/.test(text.slice(Math.max(0, h.from - 16), h.from))) continue;
    const named = new RegExp(`\\b${A_SIDE}\\b`).exec(h.word);
    const p = placeAt(h.from, h.to);
    const side = sideOf(named?.[0]);
    const part = /\b(knee|hip|shoulder|wrist|hand|back|neck|elbow|ankle|foot|lumbar|spine)\b/.exec(h.word)?.[1] ?? /^ (?:on |of |to )?(?:the |his |her |their )?(?:left |right |l |r )?(knee|hip|shoulder|wrist|hand|back|neck|elbow|ankle|foot)\b/.exec(text.slice(h.to))?.[1];
    const mine = part ? regionOf(p.region).say.some((w) => w === part || w.endsWith(` ${part}`)) || (p.region === "lumbar" && /back|lumbar|spine/.test(part)) : true;
    if (!mine || (side && p.side && p.side !== "both" && side !== p.side)) continue;
    const earlier = operation.get(p.key);
    if (earlier) continue;
    operation.set(p.key, h);
    const ask = polarity(h) === "ask" ? "Is this part of what is denied?" : doubt(h);
    propose(p.key, h, "surgery", { option: "had-surgery", ...(ask ? { ask } : {}) });
  }
  const post = hits.find((h) => h.q === "after-surgery");
  for (const [key, h] of operation) {
    if (mechanismFor(key) && !proposals.some((p) => p.place === key && p.option === "after-surgery")) {
      const now = proposals.find((p) => p.place === key && p.question === "mechanism")!;
      if (now.option !== "no-injury") continue;
    }
    if (mechanismFor(key)) continue;
    const near = post && Math.abs(post.to - h.from) < 30;
    // An operation of years ago is history.
    const date = hits.filter((t) => t.kind === "time" && sentenceOf(t.from) === sentenceOf(h.from)).sort((a, b) => Math.abs(a.from - h.to) - Math.abs(b.from - h.to))[0]?.when;
    const recent = date && ((date.kind === "date" && date.date >= daysBefore(today, 365)) || (date.kind === "ago" && date.unit !== "year"));
    if (!near && !recent) continue;
    propose(key, near ? { from: post.from, to: h.to } : h, "mechanism", { option: "after-surgery", ...(near ? {} : { ask: "Is this visit about the surgery?" }) });
  }
  if (post && !operation.size && !causeOf.size) {
    const p = placeAt(post.from, post.to);
    if (!mechanismFor(p.key)) propose(p.key, post, "mechanism", { option: "after-surgery" });
  }
  for (const h of hits.filter((x) => x.q === "since-surgery")) {
    const p = placeAt(h.from, h.to);
    const sure = proposals.find((x) => x.place === p.key && x.option === "after-surgery");
    if (sure && operation.size) sure.ask = undefined;
    if (!sure && !mechanismFor(p.key)) propose(p.key, h, "mechanism", { option: "after-surgery", ...(h.ask ? { ask: "Is this visit about the surgery?" } : {}) });
    propose(p.key, h, "since-surgery", { option: "none-since", ...(h.ask ? { ask: h.ask } : {}) });
  }

  // ---- Seen elsewhere
  const sharedCare = links.length > 0 && links.every((l) => !l.ask);
  const careOf = (h: Hit) => {
    const p = placeAt(h.from, h.to);
    return places.length > 1 && sharedCare && (p === places.at(-1) || links.some((l) => l.place === p.key)) ? places[0] : p;
  };
  const visits = hits.filter((h) => h.q === "seen" && h.kind === "pick" && !isForeign(h) && !avoided(h) && polarity(h) !== "no" && !/\b(?:has|have|follows? (?:up )?with|referred (?:here )?(?:by|from)|sent (?:here )?by|closed|see)\b[a-z ]{0,8}$/.test(text.slice(Math.max(0, h.from - 24), h.from)) && !/^(?:'s)? (?:is |was )?closed/.test(text.slice(h.to)));
  const visited = new Map<string, Hit[]>();
  for (const h of visits) {
    const key = careOf(h).key;
    visited.set(key, [...(visited.get(key) ?? []), h]);
  }
  for (const [key, list] of visited) {
    const places1 = [...new Set(list.map((h) => h.option))];
    for (const option of places1) {
      const h = list.find((x) => x.option === option)!;
      // An office without a word for a visit may only be mentioned.
      const plainly = /^(?:was |were |been |got )?(?:seen|saw|evaluated|checked|went|taken|treated|presented)/.test(h.word) || /\b(?:seen|went|visit|evaluated|at|to)\b/.test(text.slice(Math.max(clauseOf(h.from).from, h.from - 30), h.from)) || ["urgent-care", "emergency"].includes(option!) || hits.some((x) => x.kind === "xray" && sentenceOf(x.from) === sentenceOf(h.from));
      const ask = places1.length > 1 ? "The text names more than one place" : (doubt(h) ?? (plainly ? undefined : "Were they seen there for this?"));
      propose(key, h, "seen", { option, ...(ask ? { ask } : {}) });
    }
  }
  for (const h of hits.filter((x) => x.q === "seen" && x.kind === "deny")) if (!visited.size)
    for (const key of places.length > 1 && /\b(?:either|both|neither)\b/.test(h.word + text.slice(h.to, h.to + 16)) ? places.map((p) => p.key) : [careOf(h).key]) propose(key, h, "seen", { option: "not-seen", ...(doubt(h) ? { ask: doubt(h) } : {}) });
  if (visited.size) {
    for (const h of hits.filter((x) => x.q === "imaging" && !isForeign(x))) {
      const p = placeAt(h.from, h.to);
      if (!visited.has(careOf(h).key) || avoided(h)) continue;
      // Two complaints, and the sentence does not say which one the picture was of.
      const s = sentenceOf(h.from);
      const which = places.length > 1 && !mentions.some((m) => m.key && m.from >= s.from && m.to <= s.to) ? "Which of them was it of?" : undefined;
      if (h.kind === "state") propose(p.key, h, "imaging", { state: "unsure" });
      else {
        const none = h.kind === "deny" || polarity(h) === "no";
        propose(p.key, h, "imaging", { option: none ? "no-imaging" : h.option, ...(doubt(h) ?? which ? { ask: doubt(h) ?? which } : {}) });
      }
    }
    for (const m of text.matchAll(/\b(?:the )?(?:same|that) (?:day|night|evening|afternoon)\b/g)) {
      const visit = visits.find((h) => sentenceOf(h.from) === sentenceOf(m.index) && Math.min(Math.abs(h.from - m.index), Math.abs(h.to - m.index)) < 30);
      const days = hits.filter((h) => h.kind === "time" && h.to <= m.index);
      if (visit && days.length === 1 && days[0].when?.kind === "date" && visited.has(careOf(visit).key)) { const span = { from: m.index, to: m.index + m[0].length }; mark(span); propose(careOf(visit).key, { ...visit, ...span }, "seen-date", { when: days[0].when }); }
    }
    for (const h of hits.filter((x) => x.q === "records")) propose(careOf(h).key, h, "records", { option: h.option });
  }

  // ---- Treatments and what came of them
  const TRIED = /\b(?:tried|iced|trying|tries|using|uses|used|use|taking|takes|took|taken|with|w\/|has been|have been|been|wearing|wears|wore|on|doing|does|did|got|had|gets|getting|treated|managing|relief|helps?|helped|gives?|gave|applied|applying|alternating|attempted|home|rx|tx|treatments?|including)\b/;
  const meds = hits.filter((h) => h.q === "treatments" && h.kind === "pick" && !isForeign(h));
  const answers = hits.filter((h) => h.kind === "response" && !isForeign(h)).sort((a, b) => a.from - b.from);
  const used: Hit[] = [];
  // "Ice to the wrist" was for the wrist alone.
  const only = new Map<Hit, string>();
  for (const h of meds) {
    const m = mentions.find((x) => x.key && x.from >= h.to && (/^(?: packs?)? (?:to|on|for|over) (?:the |his |her |their )?$/.test(between(h.to, x.from)) || (/ed$/.test(h.word) && /^ (?:the |his |her |their )?$/.test(between(h.to, x.from)))));
    if (m && places.length > 1) only.set(h, m.key!);
  }
  const keyFor = (h: Hit) => only.get(h) ?? careOf(h).key;
  for (const h of meds) {
    const clause = clauseOf(h.from);
    const s = sentenceOf(h.from);
    if (avoided(h)) continue;
    const p = polarity(h);
    const before = text.slice(clause.from, h.from);
    if (/^rest/.test(h.word) && (/\b(?:at|the|for|no|getting|of) $/.test(before) || /^ (?:of|pain)/.test(text.slice(h.to)))) continue;
    if (h.word === "ice" && /\b(?:on|the) $/.test(before) && !/^ (?:gives?|gave|helps?|helped|does|did|is|was|seems)\b/.test(text.slice(h.to))) continue;
    const beside = meds.some((m) => m !== h && (m.from > h.from ? m.from - h.to : h.from - m.to) < 24) || answers.some((a) => a.from >= s.from && a.to <= s.to);
    const bare = !/[a-z]{3,}/.test(text.slice(clause.from, clause.to).replace(h.word, "").replace(/\b(?:and|daily|prn|qhs|at night|nightly|with|for|night|the|some|otc|bid|mg|only|helps?)\b/g, ""));
    if (p === "no") continue;
    const old = /\b(?:years ago|last year|in (?:19|20)\d\d)\b/.test(text.slice(clause.from, clause.to)) && !beside;
    const asks = doubt(h) ?? (p === "ask" ? "Is this part of what is denied?" : old ? "Was this for the current problem?" : !beside && !bare && !TRIED.test(text.slice(s.from, h.from) + (h.word.startsWith("iced") ? "iced" : "")) && !TRIED.test(text.slice(h.to, clause.to)) ? "Was this tried?" : undefined);
    used.push(h);
    const key = keyFor(h);
    // Two complaints with a care of their own, and the sentence names neither.
    const whose = places.length > 1 && !sharedCare && !only.has(h) && !mentions.some((m) => m.key && m.from >= s.from && m.to <= s.to) ? "Which of them was it for?" : undefined;
    if (!proposals.some((x) => x.place === key && x.question === "treatments" && x.option === h.option)) propose(key, h, "treatments", { option: h.option, ...(asks ?? whose ? { ask: asks ?? whose } : {}) });
  }
  if (!used.length) for (const h of hits.filter((x) => x.q === "treatments" && x.kind === "deny")) propose(careOf(h).key, h, "treatments", { option: "nothing" });
  const given = new Set<Hit>();
  for (const [i, r] of answers.entries()) {
    const s = sentenceOf(r.from);
    const key = keyFor;
    const from = Math.max(s.from, answers[i - 1]?.to ?? 0);
    const nextR = answers[i + 1]?.from ?? Infinity;
    let about = used.filter((t) => t.from >= from && t.to <= r.from);
    if (/^(?:doesn't|didn't|hasn't|(?:does|did|has) not)$/.test(r.word) && !used.some((t) => t.to <= r.from && r.from - t.to < 3)) continue; // "Aleve doesn't"
    const linked = used.filter((t) => t.from >= r.to && t.from < Math.min(s.to, nextR) && /^[^,]*?\b(?:with|from|w\/|by|for|to|using)\b/.test(text.slice(r.to, t.from)));
    if (linked.length && (!about.length || /^ ?(?:with|from|w\/|by|for|to|using)\b/.test(text.slice(r.to)))) about = linked.filter((t) => !/,[^,]*\b(?:but|no)\b/.test(between(r.to, t.from)));
    // "no relief from ice" is not followed by a treatment with a response of its own
    if (!about.length) {
      const previous = used.filter((t) => t.to <= r.from && !given.has(t));
      const s0 = sentences[sentences.indexOf(s) - 1];
      // "Percocet helps" is not about the sling before it
      const subject = text.slice(s.from, r.from).replace(/\b(?:it|that|this|these|they|both|all|which|and|with|but|only|just|overall|the|has|have|had|is|was|are|so|far|now|gives?|gave|gets?|got|patient|pt|says?|states?|reports?|he|she|none|nothing|neither|either|of|them)\b|[^a-z]/g, "");
      if (subject) continue;
      about = previous.filter((t) => t.from >= (s0?.from ?? 0));
      if (!about.length && /\b(?:nothing|none|any of)\b/.test(r.word + text.slice(r.to, r.to + 14))) about = used.filter((t) => t.to <= r.from);
    }
    // "She does her exercises and ices it, and the ice gives some relief"
    const own = about.find((t) => t.to <= r.from && /^ *$/.test(between(t.to, r.from)) && /(?:,|\band\b|\bbut\b) (?:and |but )?the $/.test(text.slice(s.from, t.from)));
    if (own) about = [own];
    if (!about.length) continue;
    about.forEach((t) => given.add(t));
    const hedged = doubt(r);
    propose(key(about[0]), r, "response", {
      about: [...new Set(about.map((t) => t.option!))],
      ...(r.option === "unsure" ? { state: "unsure" } : { option: r.option }),
      ...(r.ask || (hedged && r.option !== "unsure") ? { ask: r.ask ?? hedged } : {}),
    });
  }
  if (only.size) links.forEach((l) => { l.groups = ["event"]; });
  else if (links.length && used.length && used.every((t) => careOf(t).key === places[0].key)) links.forEach((l) => { l.groups = ["event", "care"]; });
  else if (links.length && visited.size) links.forEach((l) => { l.groups = ["event", "care"]; });

  // ---- Symptoms, limits and places
  const painful = new Map<string, Hit>();
  const noPain: Hit[] = [];
  for (const h of hits.filter((x) => x.kind === "pain")) {
    if (isForeign(h) || elsewhere.some((c) => h.from >= c.from && h.to <= c.to && !mentions.some((m) => m.key && m.from >= c.from && m.to <= c.to))) continue;
    const p = placeAt(h.from, h.to);
    if (polarity(h) === "no") {
      const qualified = /^ (?:at|with|when|while|in|on|down|during|medially|laterally|unless|until|if|right now|today)\b/.test(text.slice(h.to));
      if (!qualified && /\b(?:no|denies|denied|without|not) (?:any )?$/.test(text.slice(Math.max(0, h.from - 14), h.from))) noPain.push(h);
    } else if (!painful.has(p.key) && !doubt(h)) painful.set(p.key, h);
  }
  for (const h of hits.filter((x) => x.q === "spots")) {
    if (isForeign(h)) continue;
    const p = placeAt(h.from, h.to);
    const clause = clauseOf(h.from);
    if (!limitedTo(h, "spots", p).some((o) => o.id === h.option)) continue;
    const pol = polarity(h);
    if (pol === "no") continue;
    const words = text.slice(clause.from, clause.to);
    const hasPain = hits.some((x) => x.kind === "pain" && x.from >= clause.from && x.to <= clause.to);
    const beside = hits.find((x) => (x.q === "symptoms" || x.kind === "numb") && x.from >= clause.from && x.to <= clause.to && /^[a-z ]{0,14}$/.test(between(Math.min(x.to, h.to), Math.max(x.from, h.from))));
    const numb = !hasPain && hits.some((x) => x.kind === "numb" && ((x.from >= clause.from && x.to <= clause.to && Math.abs(x.from - h.from) < 60) || (x.to <= h.from && x.from >= sentenceOf(h.from).from && !hits.some((y) => y.kind === "pain" && y.from > x.to && y.to < h.from))));
    const fingerOf = p.region === "hand" && p.area && h.option && new RegExp(HAND_SPOTS[h.option] ?? "$^").test(p.area);
    if (fingerOf && !hasPain) continue;
    const ask = doubt(h) ?? (pol === "ask" ? "Is this part of what is denied?" : numb ? "Is there pain there, or only numbness?" : beside && !hasPain ? "Is there pain there?" : /\b(?:scar|mass|lump|cyst|incision|rash|landed|hit|struck)\b/.test(words) && !hasPain ? "Is there pain there?" : undefined);
    propose(p.key, h, "spots", { option: h.option, ...(ask ? { ask } : {}) });
  }
  for (const a of proposals.filter((x) => x.question === "spots" && x.option === "all-over" && !x.ask)) if (proposals.some((b) => b !== a && b.place === a.place && b.question === "spots" && !b.ask)) a.ask = "The text also names an exact spot";
  for (const h of noPain) {
    const p = placeAt(h.from, h.to);
    const clash = painful.has(p.key) || proposals.some((x) => x.place === p.key && x.question === "spots");
    propose(p.key, h, "spots", { option: "no-pain", ...(clash ? { ask: "The text also says that there is pain" } : {}) });
  }
  for (const [key, h] of painful) if (!proposals.some((x) => x.place === key && x.question === "spots")) propose(key, h, "spots", { option: places.find((x) => x.key === key)?.area === "heel" ? "foot-heel" : "one-spot" });

  for (const h of hits.filter((x) => x.q === "symptoms")) {
    if (isForeign(h) || avoided(h)) continue;
    const p = placeFor(h, "symptoms", h.option!);
    const { no, ask } = withNo(h, doubt(h));
    if (isOld(h) && !no) continue;
    // "No catching" does not deny the locking as well.
    const option = optionOf({ options: limitedTo(h, "symptoms", p) }, h.option!);
    const half = no && option.wide && !/ (?:and|or|\/) /.test(h.word) && !/mechanical/.test(h.word);
    // "left knee and right wrist, both swollen"
    const every = places.length > 1 && /\bboth(?: (?:are|feel|look|were))? $/.test(text.slice(0, h.from)) ? places.filter((x) => limitedTo(h, "symptoms", x).some((o) => o.id === h.option)) : [p];
    for (const x of every) propose(x.key, h, "symptoms", { option: h.option, ...(no ? { deny: true } : {}), ...(ask || half ? { ask: ask ?? `Does this deny all of “${option.label.toLowerCase()}”?` } : {}) });
  }
  let carried: { to: number; key: string } | undefined;
  for (const h of hits.filter((x) => x.kind === "limit").sort((a, b) => a.from - b.from)) {
    if (isForeign(h)) continue;
    const p = placeFor(h, "limits", h.option!);
    const s = sentenceOf(h.from);
    const lead = hardBefore.filter((c) => c.to <= h.from + 1 && c.from >= s.from).at(-1);
    const gap = lead ? between(lead.to, h.from) : "";
    const others = (from: number) => hits.some((x) => !["limit", "cue", "time", "avoid"].includes(x.kind) && x.from >= from && x.to <= h.from);
    const postfix = (HARD_AFTER.test(text.slice(h.to, clauseOf(h.to).to)) || EASY_AFTER.test(text.slice(h.to, clauseOf(h.to).to))) && hits.some((x) => x.kind === "limit" && lead && x.from >= lead.to && x.to <= h.from && /^ *$/.test(between(x.to, h.from)));
    const near = lead && !postfix && !others(lead.to) && !new RegExp(TURN.replace("|that", "")).test(gap) && (gap.trim().split(/\s+/).length <= 5 || (carried && carried.to > lead.to && asList(carried.to, h.from))) && !/,/.test(gap.replace(/, ?(?:and |or )?$/, carried ? "" : ","));
    const listed = !near && !postfix && carried && carried.key === p.key && carried.to >= s.from && asList(carried.to, h.from) && between(carried.to, h.from).trim() !== "";
    const rest = text.slice(h.to, clauseOf(h.to).to);
    const nextLimit = hits.filter((x) => x.kind === "limit" && x.from > h.from).sort((a, b) => a.from - b.from)[0];
    const until = nextLimit && !asList(h.to, nextLimit.from) ? rest.slice(0, nextLimit.from - h.to) : rest;
    const hardAfter = HARD_AFTER.test(until) && !EASY_AFTER.test(until);
    const easy = EASY_AFTER.test(until);
    const canDo = new RegExp(`\\b(?:can|able to|still)(?: still)? (?:${between(h.from, h.to).replace(/[^a-z ]/g, ".")})$`).test(text.slice(s.from, h.to)) && !/\b(?:not|un)(?: )?able to/.test(text.slice(s.from, h.to));
    const hedge = doubt(h);
    if (/^ (?:is|are|is still) (?:ok|okay|fine|no problem|not a problem|normal|good)\b/.test(rest) && gap.trim()) {
      propose(p.key, h, "limits", { option: h.option, deny: true, ...(hedge ? { ask: hedge } : {}) });
    } else if (near || listed) {
      const denied = lead && !worsens(lead.word) && NEGS.some((n) => !hits.some((x) => ["deny", "nosurgery", "state", "response"].includes(x.kind) && x.from <= n.from && n.to <= x.to) && n.to <= lead.from && n.from >= s.from && between(n.to, lead.from).trim().split(/\s+/).filter(Boolean).length <= 2 && !/,/.test(between(n.to, lead.from)));
      const only = lead && worsens(lead.word);
      const spotOn = /^hurts to|^painful to/.test(lead?.word ?? "");
      carried = { to: h.to, key: p.key };
      propose(p.key, h, "limits", { option: h.option, ...(denied ? { deny: true } : {}), ...(hedge || (only && !spotOn) ? { ask: hedge ?? "It is said to hurt then. Is it hard to do?" } : {}) });
    } else if (hardAfter) {
      carried = undefined;
      const notHard = /\bnot\b|n't\b/.test(until.match(HARD_AFTER)?.[0] ?? "");
      propose(p.key, h, "limits", { option: h.option, ...(notHard ? { deny: true } : {}), ...(hedge ? { ask: hedge } : {}) });
    } else if (easy) {
      propose(p.key, h, "limits", { option: h.option, deny: true, ...(hedge ? { ask: hedge } : {}) });
    } else if (canDo && /\b(?:block|minutes?|feet|limp|short|only|few|cane|crutch|walker|slow)/.test(rest)) {
      propose(p.key, h, "limits", { option: h.option, ask: "Is this hard to do?" });
    } else if (canDo && h.option === "walking" && !/\b(?:barely|only|but|with|if|unless|hurts|pain|though|slowly|short)\b/.test(rest + text.slice(h.to, h.to + 22)) && /\b(?:can|able to|still)(?: still)? walk$/.test(text.slice(s.from, h.to))) {
      propose(p.key, h, "limits", { option: h.option, deny: true, ...(hedge ? { ask: hedge } : {}) });
    } else if (h.option === "holding" && /^drop/.test(h.word)) {
      const { no, ask } = withNo(h, hedge);
      propose(p.key, h, "limits", { option: h.option, ...(no ? { deny: true } : {}), ...(ask ? { ask } : {}) });
    } else {
      for (let i = h.from; i < h.to; i++) taken[i] = 0; // the word says nothing about this question here
    }
  }

  // ---- Numbness and radiation
  const LIMB_IS: Record<string, RegExp> = {
    leg: /\b(?:legs?|les?|lle|rle|ble|calf|calves|thighs?|shins?|extremit|knees?|lower)\b/, arm: /\b(?:arms?|ues?|lue|rue|bue|forearms?|upper|extremit|elbow)\b/, hand: /\b(?:hands?|fingers?|thumb)\b/, foot: /\b(?:foot|feet|toes?|heel|ankle)\b/,
  };
  const sidesIn = (where: string, p: CapturedPlace): { side?: Side; either?: boolean; assumed?: boolean } => {
    if (/\b(?:either|neither|any|both|b\/l|bilat\w*|ble|bue|bl)\b|either side|both sides/.test(where)) return { side: "both", either: true };
    const left = /\b(?:left|lt|l|lle|lue)\b/.test(where);
    const right = /\b(?:right|rt|r|rle|rue)\b/.test(where);
    if (left && right) return { side: "both", either: true };
    if (left || right) return { side: left ? "left" : "right" };
    if (/\b(?:legs|arms|hands|feet|les|ues|extremities|calves|thighs|fingers|toes)\b/.test(where) && !/\b(?:fingers|toes)\b/.test(where)) return { side: "both", either: true };
    return { side: p.side, assumed: true };
  };
  for (const h of hits.filter((x) => x.kind === "numb")) {
    if (isForeign(h)) continue;
    // "no tingling in the legs", said after the wrist, is about the knee
    const limbs = h.groups.filter(Boolean).join(" ");
    const here = placeAt(h.from, h.from);
    const p = !limbs || LIMB_IS[regionOf(here.region).limb ?? ""]?.test(limbs) ? here : (places.find((x) => LIMB_IS[regionOf(x.region).limb ?? ""]?.test(limbs)) ?? here);
    const region = regionOf(p.region);
    const options = limitedTo(h, "sensation", p).map((o) => o.id);
    const own = mentions.find((m) => m.key === p.key && m.to <= h.from && h.from - m.to < 14);
    const ahead = own || limbs ? undefined : new RegExp(`((?:${A_SIDE} )?${LIMBS})(?: (?:also|feels?|feeling|is|are|goes|gets|has been|has|with|some|a bit|a little))* $`).exec(text.slice(sentenceOf(h.from).from, h.from))?.[1];
    const where = (limbs || ahead || "").trim();
    const { no, ask } = withNo(h, doubt(h));
    const nothing = /^(?:,? (?:or|and|nor))? ?$/.test(where);
    const limb = region.limb;
    const right = !where || !limb || LIMB_IS[limb].test(where);
    const close = where && limb && !right && ((limb === "leg" && LIMB_IS.foot.test(where)) || (limb === "arm" && LIMB_IS.hand.test(where)) || (limb === "hand" && /fingers?|thumb|arm/.test(where)));
    if (!right && !close) { for (let i = h.from; i < h.to; i++) taken[i] = 0; continue; }
    const { side, either, assumed: guessed } = sidesIn(where, p);
    let option: string | undefined;
    if (no) option = !limb ? "none-there" : either || (nothing && !region.sided) || (side === "both") || !side ? options.find((o) => o.startsWith("none-either")) : options.find((o) => o.startsWith(`none-${side}-`));
    else option = !limb ? "there" : side === "both" ? options.find((o) => o.startsWith("both-")) : options.find((o) => o.startsWith(`${side}-`));
    let why = ask;
    const goes = hits.find((x) => x.kind === "travel" && placeAt(x.from, x.from).key === p.key);
    const toward = goes && sidesIn(goes.groups.filter(Boolean).join(" "), p).side;
    if (!option && !no && limb) { option = `${side ?? (toward === "both" ? undefined : toward) ?? "left"}-${limb}`; why ??= "Which side is it?"; }
    if (!option) { for (let i = h.from; i < h.to; i++) taken[i] = 0; continue; }
    const sameLimb = (limb === "hand" && ["wrist", "hand"].includes(p.region) && /fingers?|thumb/.test(where)) || (limb === "foot" && /toes/.test(where)) || (limb === "hand" && ["hand"].includes(p.region)) || (limb === "foot" && p.region === "foot") || Boolean(own && limb && new RegExp(`\\b${limb}`).test(text.slice(own.from, own.to)));
    if (!no && !why && nothing && !sameLimb && limb) why = "Where is it felt?";
    if (!why && region.sided && !p.side && nothing && limb) why = "Which side is it?";
    if (!no && !why && where && guessed && !sameLimb && limb) why = "Which side is it?";
    if (close && !why) why = no ? `It is only denied for the ${where.replace(/^(?:the|his|her|their) /, "")}` : `The text says ${where}`;
    propose(p.key, h, "sensation", { option, ...(why ? { ask: why } : {}) });
  }
  for (const h of hits.filter((x) => x.kind === "travel")) {
    if (isForeign(h)) continue;
    const p = places.find((x) => regionOf(x.region).travels && x === placeAt(h.from, h.from)) ?? undefined;
    const limb = p && regionOf(p.region).travels;
    const where = h.groups.filter(Boolean).join(" ").trim();
    const { no, ask } = withNo(h, doubt(h));
    const fits = limb && (!where || LIMB_IS[limb].test(where) || (limb === "leg" ? LIMB_IS.foot : LIMB_IS.hand).test(where));
    const onward = !where && /^ (?:to|into|down|in|toward) /.test(text.slice(h.to)); // to a place that is not the limb
    if (!p || !limb || !fits || onward || (!where && !/radi|sciat/.test(h.word))) { for (let i = h.from; i < h.to; i++) taken[i] = 0; continue; }
    const { side, either, assumed: guessed } = where ? sidesIn(where, p) : { side: undefined, either: false, assumed: true };
    if (no) {
      if (side && !either && !guessed) propose(p.key, h, "travels", { option: `none-either-${limb}`, ask: `It is only denied for the ${side} side` });
      else propose(p.key, h, "travels", { option: `none-either-${limb}`, ...(ask ? { ask } : {}) });
    } else if (!where || guessed || !side) propose(p.key, h, "travels", { option: `left-${limb}`, ask: "Which side does it go down?" });
    else propose(p.key, h, "travels", { option: side === "both" ? `both-${limb}s` : `${side}-${limb}`, ...(ask ? { ask } : {}) });
  }

  // ---- Earlier trouble, worse side, unsure onset
  for (const h of hits.filter((x) => x.q === "prior")) {
    if (isForeign(h)) continue;
    const p = placeAt(h.from, h.to);
    const other = mentions.some((m) => !m.key && m.from >= clauseOf(h.from).from && m.to <= clauseOf(h.from).to);
    if (other) continue;
    const all = places.length > 1 && /\b(?:either|both)\b/.test(text.slice(h.to, h.to + 20));
    for (const x of all ? places : [p]) {
      if (h.kind === "deny") propose(x.key, h, "prior", h.option === "none-prior" ? { option: "none-prior" } : { option: h.option!.slice(1), deny: true, ...(doubt(h) ? { ask: doubt(h) } : {}) });
      else {
        const pol = polarity(h);
        if (h.groups[0] === "same" && ["fall", "twist", "hit", "lift"].includes(causeOf.get(x.key)?.option ?? "")) h.option = "prior-injury"; // "she did the same thing last year"
        const ask = h.ask ?? (/told/.test(h.word) ? "Was this about the same place?" : undefined) ?? doubt(h) ?? (pol === "ask" ? "Is this part of what is denied?" : undefined);
        if (!proposals.some((y) => y.place === x.key && y.question === "prior" && y.option === h.option)) propose(x.key, h, "prior", { option: h.option, ...(pol === "no" ? { deny: true } : {}), ...(ask ? { ask } : {}) });
      }
    }
  }
  for (const h of hits.filter((x) => x.q === "worse-side")) {
    const p = places.find((x) => x.side === "both");
    if (p) propose(p.key, h, "worse-side", { option: h.option, ...(doubt(h) ? { ask: doubt(h) } : {}) });
    else {
      // "Low back pain, left more than right"
      const q = placeAt(h.from, h.to);
      const spot = `${q.region}-${h.option!.slice(6)}`;
      if (["lumbar", "cervical"].includes(q.region) && /left|right/.test(spot) && ((/>/.test(h.word) && mentions.some((m) => m.key === q.key && h.from - m.to >= 0 && h.from - m.to < 7)) || !hits.some((x) => ["travel", "numb"].includes(x.kind) && sentenceOf(x.from) === sentenceOf(h.from)))) propose(q.key, h, "spots", { option: spot, ...(doubt(h) ? { ask: doubt(h) } : {}) });
      else for (let i = h.from; i < h.to; i++) taken[i] = 0;
    }
  }

  // ---- Times belong to the nearest thing that has a date
  const dated = new Set<string>();
  const times = hits.filter((h) => h.kind === "time").sort((a, b) => a.from - b.from);
  for (const t of times) {
    if (isForeign(t)) continue;
    const s = sentenceOf(t.from);
    const clause = clauseOf(t.from);
    const p = placeAt(t.from, t.to);
    const same = (h: Span) => h.from >= s.from && h.to <= s.to;
    const distance = (h: Span) => (h.to <= t.from ? t.from - h.to : h.from - t.to) + (h.from >= clause.from && h.to <= clause.to ? 0 : 14);
    const cause = hits.filter((h) => h.kind === "injury" && same(h) && [...causeOf.values()].some((c) => c === h || c.option === h.option || h.option !== "overuse")).filter((h) => !isOld(h) || !t.year);
    const began = cues("start(?:ed|ing)?|began|onset|came on|noticed|since|going on").filter((c) => same(c) && (c.to <= t.from || c.from >= t.to)).map((c) => ({ ...c, far: 2 }));
    const felt = cues("pain|hurt(?:s|ing)?|bothering|bugging|sore|ach(?:es|ing|y)|been|symptoms|stiff(?:ness)?|swelling|swollen").filter(same).map((c) => ({ ...c, far: cause.length && !t.since ? -25 : 2 }));
    const anchors = [
      ...cause.map((h) => ({ type: "injury-date" as const, d: distance(h) - 6 })),
      ...[...operation.values(), ...surgeries].filter(same).map((h) => ({ type: "surgery-date" as const, d: distance(h) - 8 })),
      ...visits.filter(same).map((h) => ({ type: "seen-date" as const, d: distance(h) - 4 })),
      ...hits.filter((h) => h.kind === "priorword" && same(h)).map((h) => ({ type: "none" as const, d: distance(h) - 8 })),
      ...used.filter(same).map((h) => ({ type: "none" as const, d: distance(h) + (t.since ? 30 : -6) })),
      ...answers.filter(same).map((h) => ({ type: "none" as const, d: distance(h) - 8 })),
      ...hits.filter((h) => h.kind === "avoid" && same(h)).map((h) => ({ type: "none" as const, d: distance(h) })),
      ...hits.filter((h) => h.kind === "xray" && same(h)).map((h) => ({ type: "seen-date" as const, d: distance(h) + 2 })),
      ...hits.filter((h) => h.kind === "limit" && same(h)).map((h) => ({ type: "none" as const, d: distance(h) })),
      ...[...began, ...felt].map((h) => ({ type: "onset" as const, d: distance(h) - h.far })),
    ].sort((a, b) => a.d - b.d);
    let type: string = t.since && !anchors.some((a) => a.type !== "onset" && a.d <= 0) ? (anchors.some((a) => a.type === "injury-date" && (a.d < 10 || (times.filter(same).length === 1 && t.when?.kind === "date"))) ? "injury-date" : "onset") : (anchors[0]?.type ?? "onset");
    // "Flying home was 12/27": a day, and nothing that it is the day of
    const told = [...text.slice(s.from, s.to).matchAll(/[a-z][a-z'-]+/g)].some((w) => !taken[s.from + w.index] && !EMPTY.has(w[0]));
    if (!anchors.length && !t.since && (s.to - s.from > 60 || told)) type = "none";
    // "swelling started two days later", "pain worse since Monday"
    if (type === "onset" && /\b(?:worse|better|worsening|improving|increas\w+|flared?)\b[a-z ]{0,14}$/.test(text.slice(s.from, t.from))) type = "none";
    if (type === "onset" && t.year && !t.since && !began.length) type = "none";
    if (type === "none") { if (!hits.some((h) => h.kind === "priorword" && same(h))) for (let i = t.from; i < t.to; i++) taken[i] = 0; continue; }
    if (t.year && type === "injury-date") continue;
    const target = type === "seen-date" ? careOf(t).key : type === "injury-date" ? (links.some((l) => l.place === p.key) || !causeOf.has(p.key) ? (causeOf.has(places[0].key) ? places[0].key : p.key) : p.key) : p.key;
    if (type === "surgery-date" && !operation.has(target)) continue;
    if (type === "seen-date" && !visited.has(target)) continue;
    if (type === "injury-date" && !proposals.some((x) => x.place === target && x.question === "mechanism" && x.option && ["fall", "twist", "hit", "lift", "vehicle", "other-injury"].includes(x.option))) {
      type = "onset";
    }
    const id = `${target}:${type}`;
    const first = proposals.find((x) => x.place === target && x.question === type);
    if (dated.has(id)) {
      // "Two days ago, on December 28" is one day, and "for months … four months" one time.
      const [a, b] = [first?.when, t.when];
      const day = (w?: When) => (w?.kind === "date" ? w.date : w?.kind === "ago" && w.unit === "day" && w.count ? daysBefore(today, w.count) : undefined);
      if (first && a && b && day(a) && day(a) === day(b)) { if (b.kind === "date") first.when = b; continue; }
      if (first && a?.kind === "ago" && b?.kind === "ago" && a.unit === b.unit && (!a.count || !b.count)) { first.when = a.count ? a : b; continue; }
      if (first && JSON.stringify(first.when) !== JSON.stringify(t.when) && !t.year) { first.ask = "The text gives more than one time"; propose(target, t, type, { when: t.when, ask: "The text gives more than one time" }); }
      continue;
    }
    dated.add(id);
    const cause2 = proposals.find((x) => x.place === target && x.question === "mechanism");
    const ask = t.ask ?? doubt(t) ?? (type === "injury-date" && cause2?.ask && cause2.option === "overuse" ? cause2.ask : undefined);
    // "Ankle pain after … yesterday": a day, and no rule understood what happened then
    const unclear = !ask && type === "onset" && t.when?.kind === "date" && t.when.date.length === 10 && !t.since && !began.length && !mechanismFor(target) ? "Did it start then, or was it hurt then?" : undefined;
    const every = type === "onset" && places.length > 1 && /\bboth(?: \w+)? $/.test(text.slice(0, t.from)) ? places.map((x) => x.key) : [target];
    for (const key of every) propose(key, t, type, { when: t.when, ...(ask ?? unclear ? { ask: ask ?? unclear } : {}) });
  }
  for (const h of hits.filter((x) => x.kind === "state" && x.q === "onset")) {
    const p = placeAt(h.from, h.to);
    const now = proposals.find((x) => x.place === p.key && x.question === "onset");
    const type = causeOf.has(p.key) ? "injury-date" : "onset";
    if (now) now.ask = "The text also says that they are unsure";
    propose(p.key, h, type, { state: "unsure", ...(now ? { ask: "The text also gives a time" } : {}) });
  }

  // Whatever a rule recognized and no answer came from goes back to the text.
  const unused = hits.filter((h) => !["cue", "avoid", "pain", "neg"].includes(h.kind) && !proposals.some((p) => p.from < h.to && h.from < p.to) && !proposals.some((p) => p.question === h.q && p.option === h.option && h.kind !== "time" && !p.deny === (polarity(h) !== "no")));
  for (const h of unused) for (let i = h.from; i < h.to; i++) taken[i] = 0;
  // What belongs to another side or person, or is only planned or not tolerated, stays as text.
  const keep: Span[] = [...hits.filter((h) => h.kind === "cue" && /\bfall$/.test(h.word)), ...foreign, ...unused, ...hits.filter((h) => h.kind === "avoid").map((h) => clauseOf(h.from)), ...hits.filter((h) => h.q === "worse-side" && !taken[h.from]), ...cues("(?:no|without|w\\/o) (?:report|disc|cd|images|records)"), ...elsewhere.filter((c) => hits.some((h) => h.kind === "pain" && h.from >= c.from && h.to <= c.to))]
    .map((x) => clauseOf(x.from + 1))
    .filter((c, i, all) => all.findIndex((y) => y.from === c.from) === i);
  return finish(original, text, taken, sentences, places, links, proposals, keep);
}

// ---- Contradictions, one entry for each answer, and what is left

function finish(original: string, text: string, taken: Uint8Array, sentences: Span[], places: CapturedPlace[], links: Link[], all: Proposal[], keep: Span[]): Draft {
  const proposals: Proposal[] = [];
  const same = (a: Proposal, b: Proposal) => a.place === b.place && a.question === b.question && a.option === b.option && a.state === b.state && Boolean(a.deny) === Boolean(b.deny) && JSON.stringify([a.when, a.about]) === JSON.stringify([b.when, b.about]);
  for (const p of all) {
    const twin = proposals.find((x) => same(x, p));
    // Said twice, and once without doubt
    if (twin) {
      if (twin.ask && !p.ask) delete twin.ask;
      continue;
    }
    proposals.push({ ...p });
  }
  const clash = "The text says two different things";
  const many = new Set(["details", "spots", "symptoms", "limits", "treatments", "prior", "imaging", "records"]);
  for (const a of proposals)
    for (const b of proposals) {
      if (a === b || a.place !== b.place || a.question !== b.question) continue;
      const opposite = many.has(a.question)
        ? (a.option === b.option && Boolean(a.deny) !== Boolean(b.deny)) || (a.option === "none-prior" && !b.deny) || (a.option === "nothing" && a.question === "treatments") || a.option === "no-imaging"
        : a.question === "response"
          ? Boolean(a.about?.some((t) => b.about?.includes(t)))
          : a.question !== "onset" && a.question !== "injury-date";
      if (!opposite) continue;
      // A question beside a plain statement stays the question. Two plain ones are both asked.
      if (!b.ask || !a.ask) { if (!a.ask && !b.ask) { a.ask = clash; b.ask = clash; } }
    }
  // "No prior injury" beside "no prior problems" is the whole answer.
  for (const place of places) {
    const no = proposals.filter((p) => p.place === place.key && p.question === "prior" && p.deny && !p.ask);
    if (new Set(no.map((p) => p.option)).size === 2) {
      proposals.splice(proposals.indexOf(no[1]), 1);
      const at = proposals.indexOf(no[0]);
      proposals[at] = { ...no[0], option: "none-prior", to: Math.max(no[0].to, no[1].to) };
      delete proposals[at].deny;
    }
  }
  // An answer that depends on one that is open waits with it.
  for (const p of proposals) {
    const needs = { details: "mechanism", "injury-date": "mechanism", "since-surgery": "mechanism", "surgery-date": "surgery", "seen-date": "seen", imaging: "seen", records: "seen", response: "treatments" }[p.question];
    const base = needs && proposals.filter((x) => x.question === needs && (x.place === p.place || needs === "seen"));
    if (base && base.length && base.every((x) => x.ask) && !p.ask) p.ask = base[0].ask;
  }
  for (const p of places) if (p.ask) for (const x of proposals) if (x.place === p.key && ["spots", "surgery", "prior", "imaging", "sensation"].includes(x.question)) x.ask ??= p.ask;
  for (const p of places) if (p.maybe) for (const x of proposals) if (x.place === p.key) x.ask ??= "Is this a complaint of its own?";
  const named = places.filter((p) => !p.maybe || proposals.some((x) => x.place === p.key));
  links = links.filter((l) => named.some((p) => p.key === l.place));
  places = named;
  const order = new Map(places.map((p, i) => [p.key, i]));
  proposals.sort((a, b) => order.get(a.place)! - order.get(b.place)! || a.from - b.from);
  return { text: original, places, links, proposals: proposals.map((p, i) => ({ ...p, id: `a${i + 1}` })), unread: leftovers(text, taken, sentences, keep) };
}

// Clauses with words of content that no rule used.
const EMPTY = new Set(
  ("a an the and or but of in on at to for from with w by as is are was were be been being am it its it's he she they them her his him their this that these those there there's here who which what when while so then than too also just very really quite pretty only still even now today about around like um uh er ah okay ok well yeah yes right left l r lt rt b bilateral patient pt patient's y o yo m f male female year old reports report reported states state stated says said say presents present presenting presented complains complaint complaints c c/o cc describes described notes noted endorses admits has have had having does do did done can could would will may not no any some more most much little lot bit got get gets getting goes go going went came come comes coming happened feels feel feeling felt located location associated radiating pain painful hurts hurt sore both side sided one ones two over onto into out up down off after before since during because if all every each other same new hx history prior previous denies denied deny denying without w/o s/p status post pos positive neg + & per day days time times mostly mainly usually especially sometimes started start starts began begin onset noticed tried tries trying using use used uses taking take takes took relief help helps helped helping difficulty difficult diff trouble hard unable can't knee knees shoulder hip wrist hand foot ankle elbow back neck low lower leg arm area evaluation evaluated seen visit follow followup f/u up currently approximately approx exam intake injury inj she's he's they're i she'd he'd they've we let me see know think mean sorry actually hers things thing something anything injured patients pt's yo mom dad son daughter yrs wks mos thinks able way all every daily").split(" "),
);
// In a long stretch without commas, the words that are left with the few around them.
function around(text: string, from: number, to: number, isOpen: (w: { index: number; 0: string }) => boolean): Span[] {
  const words = [...text.slice(from, to).matchAll(/[a-z0-9][a-z0-9'/+-]*/g)].map((w) => ({ index: from + w.index, 0: w[0], end: from + w.index + w[0].length }));
  if (words.length <= 9) return [{ from, to }];
  const spans: Array<{ a: number; b: number }> = [];
  words.forEach((w, i) => {
    if (!isOpen(w)) return;
    const [a, b] = [Math.max(0, i - 4), Math.min(words.length - 1, i + 2)];
    const last = spans.at(-1);
    if (last && a <= last.b + 4) last.b = b;
    else spans.push({ a, b });
  });
  return spans.map(({ a, b }) => ({ from: words[a].index, to: words[b].end }));
}
function leftovers(text: string, taken: Uint8Array, sentences: Span[], keep: Span[] = []): Span[] {
  const spans: Span[] = [];
  for (const s of sentences)
    for (const m of text.slice(s.from, s.to).matchAll(/(?:\b(?:but|however)\b)?(?:(?!\bbut\b|\bhowever\b)[^,;()])+/g)) {
      let [from, to] = [s.from + m.index, s.from + m.index + m[0].length];
      while (/\s/.test(text[from] ?? "") && from < to) from++;
      while (/\s/.test(text[to - 1] ?? "") && to > from) to--;
      const open = [...text.slice(from, to).matchAll(/[a-z0-9][a-z0-9'/+-]*/g)].some((w) => !taken[from + w.index] && !EMPTY.has(w[0]) && w[0].length > 1);
      if (keep.some((k) => k.from < to && from < k.to)) spans.push({ from, to });
      else if (open) spans.push(...around(text, from, to, (w) => !taken[w.index] && !EMPTY.has(w[0]) && w[0].length > 1));
    }
  return spans;
}
