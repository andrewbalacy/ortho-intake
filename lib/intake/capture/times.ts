import type { Unit, When } from "../types";
import { daysBefore, validDate } from "../when";

// Times in ordinary sentences: "about three weeks ago", "since the 27th", "on December 4", "for
// years". Counted from the day of the simulated visit.

export interface TimeFound {
  from: number;
  to: number;
  when: When;
  ask?: string; // why someone has to look at it
  since?: true; // says that something started or has lasted
  year?: true; // only a year, which is more often history
}

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const TENS: Record<string, number> = { thirty: 30, forty: 40, fifty: 50 };
const ORDINALS = "zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(" ");
const MONTHS = "january february march april may june july august september october november december".split(" ");
const WEEKDAYS = "sunday monday tuesday wednesday thursday friday saturday".split(" ");
const UNIT = "(days?|d|weeks?|wks?|w|months?|mos?|mths?|(?<=\\bx ?\\d{1,2} ?)m|years?|yrs?|y)";
const unitOf = (u: string): Unit => (u[0] === "d" ? "day" : u[0] === "w" ? "week" : u[0] === "m" ? "month" : "year");
const COUNT = `(\\d{1,2}|an?|couple(?: of)?|${ONES.slice(1).join("|")}|${Object.keys(TENS).join("|")})`;
const countOf = (w: string): number =>
  /^\d/.test(w) ? +w : /^an?$/.test(w) ? 1 : w.startsWith("couple") ? 2 : (TENS[w] ?? ONES.indexOf(w));
const MONTH = `(${MONTHS.join("|")}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\\.?`;
const monthOf = (m: string) => MONTHS.findIndex((x) => x.startsWith(m.slice(0, 3)));
const DAY = `(\\d{1,2})(?:st|nd|rd|th)?|(twenty|thirty)[ -](${ORDINALS.slice(1, 10).join("|")})|(${ORDINALS.slice(1).join("|")}|thirtieth)`;
const dayOf = (n?: string, tens?: string, one?: string, word?: string) =>
  n ? +n : tens ? (tens === "twenty" ? 20 : 30) + ORDINALS.indexOf(one!) : word === "thirtieth" ? 30 : ORDINALS.indexOf(word!);
const pad = (n: number) => String(n).padStart(2, "0");

export function findTimes(text: string, today: string): TimeFound[] {
  const found: TimeFound[] = [];
  const free = (from: number, to: number) => !found.some((f) => from < f.to && f.from < to);
  const scan = (pattern: string, read: (m: RegExpExecArray) => Omit<TimeFound, "from" | "to"> | undefined) => {
    for (const m of text.matchAll(new RegExp(pattern, "g"))) {
      const [from, to] = [m.index, m.index + m[0].trimEnd().length];
      const hit = free(from, to) && read(m as RegExpExecArray);
      if (hit) found.push({ from, to, ...hit, ...(/^since\b/.test(m[0]) ? { since: true as const } : {}) });
    }
  };
  const date = (d: string | undefined): { when: When } | undefined => {
    const ok = d && validDate(d, today);
    return ok ? { when: { kind: "date", date: ok } } : undefined;
  };
  const year = +today.slice(0, 4);
  const lately = (rest: string) => date(`${year}-${rest}`) ?? date(`${year - 1}-${rest}`);
  const LEAD = "\\b(?:since |on |in |from |dated )?(?:the )?";

  scan(`${LEAD}(\\d{4}-\\d{2}-\\d{2})\\b`, (m) => date(m[1]));
  scan(`${LEAD}(\\d{1,2})/(\\d{1,2})/(\\d{4}|\\d{2})\\b`, (m) => date(`${m[3].length === 2 ? `20${m[3]}` : m[3]}-${pad(+m[1])}-${pad(+m[2])}`));
  // "7/10" is a pain score unless it comes with a word that makes it a day
  scan(`${LEAD}(\\d{1,2})/(\\d{1,2})\\b(?!/)`, (m) => (+m[2] === 10 && +m[1] <= 10 && !/^(since|on|from)/.test(m[0]) ? undefined : +m[1] <= 12 && +m[2] <= 31 ? lately(`${pad(+m[1])}-${pad(+m[2])}`) : undefined));
  scan(`${LEAD}${MONTH} (?:the )?(?:${DAY})\\b(?:,? (\\d{4})\\b)?`, (m) => {
    const d = `${pad(monthOf(m[1]) + 1)}-${pad(dayOf(m[2], m[3], m[4], m[5]))}`;
    return m[6] ? date(`${m[6]}-${d}`) : lately(d);
  });
  scan(`\\b(?:since |in |from |around )?(?:early |mid-? ?|late )?${MONTH} (?:of )?(\\d{4})\\b`, (m) => date(`${m[2]}-${pad(monthOf(m[1]) + 1)}`));
  scan(`\\b(since |in |back in |from |around |last )(?:early |mid-? ?|late )?${MONTH}(?![a-z])`, (m) => lately(pad(monthOf(m[2]) + 1)));
  scan(`\\b(?:early|mid-?|late) ${MONTH}(?![a-z])`, (m) => lately(pad(monthOf(m[1]) + 1)));
  scan("\\b(?:since |on )the (\\d{1,2})(?:st|nd|rd|th)\\b", (m) => {
    const d = pad(+m[1]);
    const month = today.slice(0, 8) + d <= today ? today.slice(0, 7) : daysBefore(`${today.slice(0, 7)}-01`, 1).slice(0, 7);
    return date(`${month}-${d}`);
  });
  scan(`\\b(?:since |on |this |this past |this last |last |late )*(${WEEKDAYS.join("|")}|mon|tues?|wed|thurs?|fri|sat|sun)(?: (?:night|morning|afternoon|evening))?\\b(?! (?:mornings|nights|through))`, (m) => {
    if (m[1].length < 5 && !/^(since|on|last|this)/.test(m[0])) return undefined;
    const target = WEEKDAYS.findIndex((w) => w.startsWith(m[1].slice(0, 3)));
    for (let back = 1; back <= 7; back++) {
      const d = daysBefore(today, back);
      if (new Date(`${d}T12:00:00Z`).getUTCDay() === target) return { ...date(d)!, ...(/\blast\b/.test(m[0]) && back < 7 ? { ask: "Which week is meant?" } : {}) };
    }
  });
  scan("\\b(?:since )?(?:early |late )?(?:yesterday|yest|last night|last evening)(?: (?:morning|afternoon|evening|night))?\\b", () => date(daysBefore(today, 1)));
  // Days with a name. The last one that has passed.
  const named = (m: number, d: number) => lately(`${pad(m)}-${pad(d)}`);
  scan("\\b(?:since |on |before |around )?christmas eve\\b", (m) => (/^before|^around/.test(m[0]) ? undefined : named(12, 24)));
  scan("\\b(?:since |on )?christmas(?: day| morning| night)?\\b(?! (?:eve|break|party|tree|time|week|lights|decorations))", (m) => (/(?:before|after|around|by|until) $/.test(text.slice(0, m.index)) ? undefined : named(12, 25)));
  scan("\\b(?:since |on )?(?:halloween)\\b", (m) => (/(?:before|after|around) $/.test(text.slice(0, m.index)) ? undefined : named(10, 31)));
  scan("\\b(?:since )?(?:earlier today|today|this morning|this afternoon)\\b", (m) =>
    // "Not hurting today" and "here today" are not when it began.
    /^since|^earlier/.test(m[0]) || /(?:start|began|woke|fell|slip|twist|trip|hit|happen|injur|jam|roll|drop|caught|bump|lift|came on)[^.;]*$/.test(text.slice(Math.max(0, m.index - 60), m.index)) || /^ (?:\w+ ){0,3}(?:fell|slipped|twisted|tripped|hit|jammed|rolled|dropped|started|woke)/.test(text.slice(m.index + m[0].length)) ? date(today) : undefined);
  scan(`\\b(?:since |on )the (${ORDINALS.slice(1).join("|")}|thirtieth|twenty[ -](?:${ORDINALS.slice(1, 10).join("|")}))\\b(?! (?:one|time|day|floor|toe|finger|visit|of))`, (m) => {
    const word = m[1].split(/[ -]/);
    const d = pad(word.length > 1 ? 20 + ORDINALS.indexOf(word[1]) : dayOf(undefined, undefined, undefined, word[0]));
    const month = today.slice(0, 8) + d <= today ? today.slice(0, 7) : daysBefore(`${today.slice(0, 7)}-01`, 1).slice(0, 7);
    return date(`${month}-${d}`);
  });
  // "2 to 3 weeks" is not one number
  scan(`(?:\\bx ?|\\b)${COUNT}(?: ?- ?| to | or )${COUNT} ?${UNIT}\\b(?: ago| now)?`, (m) => ({
    when: { kind: "ago", unit: unitOf(m[3]) }, ask: `“${m[0]}” is a range`,
  }));
  scan(`(?:\\b(x|chronic|for|over|past|last|about|around|roughly|approximately|approx|almost|nearly|at least|more than|under|the|within|greater than|since|going on) ?|[~>×] ?)*(?:(?<=\\bx)|\\b)${COUNT}(?: plus)?\\+? ?\\+?-?(?:or so )?${UNIT}\\b(?: and a half)?( or so)?( ago| now| hx| history| h/o)?`, (m) => {
    const half = /and a half/.test(m[0]);
    const marked = /^(x|for|over|past|last|since|going on|chronic|the (?:past|last)|about|around|roughly|almost|nearly|more than|at least|[~>×])/.test(m[0]) || m[5] || /\+/.test(m[0]) || /(?:lasted|lasting|been|hurting|hurt|pain|bothering|bugging)\b[^.;]{0,25}$/.test(text.slice(Math.max(0, m.index - 40), m.index));
    const count = countOf(m[2]);
    if (!marked || !count || (m[3] === "d" && !/^\d/.test(m[2]))) return undefined;
    return { when: { kind: "ago", unit: unitOf(m[3]), count }, ...(m[5]?.trim() === "ago" ? {} : { since: true as const }), ...(half ? { ask: "“and a half” cannot be recorded" } : {}) };
  });
  scan(`(?:\\b(?:x|for|over|past|last|about|around|the|a|within) )*\\b(?:few|several|many|some) ${UNIT}\\b( ago| now)?`, (m) => ({
    when: { kind: "ago", unit: unitOf(m[1]) }, ...(m[2] === " ago" ? {} : { since: true as const }),
  }));
  scan(`\\b(?:x|for|over|been) ?${UNIT.replace("|d|", "|").replace("|w|", "|").replace("|y)", ")")}\\b(?: now)?`, (m) => (/s$/.test(m[1]) ? { when: { kind: "ago", unit: unitOf(m[1]) }, since: true } : undefined));
  scan("\\b(weeks|months|years) (ago|now)\\b", (m) => ({ when: { kind: "ago", unit: unitOf(m[1]) }, ...(m[2] === "now" ? { since: true as const } : {}) }));
  scan("\\blast (week|month)\\b", (m) => ({ when: { kind: "ago", unit: m[1] as Unit, count: 1 }, ask: `“${m[0]}” is not an exact time` }));
  scan("\\blast (?:year|yr)\\b", () => ({ when: { kind: "date", date: String(year - 1) }, year: true }));
  scan("\\b(?:since |in |from |back in |around )?((?:19|20)\\d{2})\\b", (m) => {
    const hit = date(m[1]);
    return hit && { ...hit, year: true };
  });
  return found.sort((a, b) => a.from - b.from);
}
