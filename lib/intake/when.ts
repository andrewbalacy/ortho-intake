import { formatDate } from "@/lib/dates";
import type { Span, Unit, When } from "./types";

// Times are counted from the day of the simulated visit, never from the real date.

const at = (date: string) => new Date(`${date}T12:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function daysBefore(today: string, days: number): string {
  const d = at(today);
  d.setUTCDate(d.getUTCDate() - days);
  return iso(d);
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const weekday = (date: string) => WEEKDAYS[at(date).getUTCDay()];

const SPANS: Record<Span, string> = {
  "past-week": "within the past week",
  "over-week": "more than a week ago",
  "long-term": "some time ago, ongoing or long-term",
};

export function describeWhen(when: When): string {
  if (when.kind === "date") return formatDate(when.date);
  if (when.kind === "span") return SPANS[when.span];
  const { unit, count } = when;
  if (!count) return `${unit}s ago, number not given`;
  return `about ${count} ${unit}${count === 1 ? "" : "s"} ago`;
}

const MONTHS =
  "january february march april may june july august september october november december".split(" ");
const NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};
const UNITS: Record<string, Unit> = {
  day: "day", days: "day", d: "day", week: "week", weeks: "week", wk: "week", wks: "week", w: "week",
  month: "month", months: "month", mo: "month", mos: "month", mth: "month", mths: "month",
  year: "year", years: "year", yr: "year", yrs: "year", y: "year",
};
const pad = (n: number) => String(n).padStart(2, "0");

// A real calendar date that is not after today, or nothing.
export function validDate(date: string, today: string): string | undefined {
  const full = /^\d{4}-\d{2}-\d{2}$/.test(date);
  if (full && (Number.isNaN(at(date).getTime()) || iso(at(date)) !== date)) return undefined;
  return date <= today.slice(0, date.length) && date >= "1900" ? date : undefined;
}

// Reads a time from the words at one position. Returns how many words it used, or null when
// they are not a time it is sure of.
export function readWhen(words: string[], today: string): { when: When; used: number } | null {
  const [first, second, third, fourth] = words;
  if (!first) return null;
  const date = (d: string, used: number) => {
    const ok = validDate(d, today);
    return ok ? { when: { kind: "date", date: ok } as When, used } : null;
  };
  if (first === "today") return date(today, 1);
  if (first === "yesterday" || first === "yest") return date(daysBefore(today, 1), 1);
  if (first === "last" && second === "night") return date(daysBefore(today, 1), 2);

  const slash = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(first);
  if (slash) {
    const [, m, d, y] = slash;
    if (+m < 1 || +m > 12) return null;
    const year = y ? (y.length === 2 ? 2000 + +y : +y) : +today.slice(0, 4);
    const thisYear = date(`${year}-${pad(+m)}-${pad(+d)}`, 1);
    return thisYear ?? (y ? null : date(`${year - 1}-${pad(+m)}-${pad(+d)}`, 1));
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(first)) return date(first, 1);

  const month = MONTHS.findIndex((m) => first === m || first === m.slice(0, 3) || (first === "sept" && m === "september"));
  if (month >= 0 && /^\d{1,2}(st|nd|rd|th)?$/.test(second ?? "")) {
    const day = pad(parseInt(second));
    if (/^\d{4}$/.test(third ?? "")) return date(`${third}-${pad(month + 1)}-${day}`, 3);
    const year = +today.slice(0, 4);
    return date(`${year}-${pad(month + 1)}-${day}`, 2) ?? date(`${year - 1}-${pad(month + 1)}-${day}`, 2);
  }
  if (month >= 0 && /^\d{4}$/.test(second ?? "")) return date(`${second}-${pad(month + 1)}`, 2);
  if (/^(19|20)\d{2}$/.test(first)) return date(first, 1);
  if ((first === "since" || first === "in") && second) {
    const rest = readWhen(words.slice(1), today);
    return rest && rest.when.kind === "date" ? { ...rest, used: rest.used + 1 } : null;
  }

  // "3 days ago", "x3 days", "x 3 days", "for 3 weeks", "3wks ago", "couple weeks ago"
  if (first === "x" || first === "for" || first === "about" || first === "past") {
    const rest = second && /^(about|\d|a$|an$|one|two|three|four|five|six|seven|eight|nine|ten|couple)/.test(second)
      ? readAgo(second, third, fourth, true)
      : null;
    return rest && { ...rest, used: rest.used + 1 };
  }
  return readAgo(first.replace(/^x(?=\d)/, ""), second, third, first !== first.replace(/^x(?=\d)/, ""));
}

function readAgo(
  first: string,
  second: string | undefined,
  third: string | undefined,
  marked: boolean, // "x" or "for" already says it is a time
): { when: When; used: number } | null {
  const glued = /^(\d{1,2})([a-z]+)$/.exec(first);
  const count = glued ? +glued[1] : /^\d{1,2}$/.test(first) ? +first : NUMBERS[first];
  const unit = UNITS[(glued ? glued[2] : second) ?? ""];
  const next = glued ? second : third;
  let used = glued ? 1 : 2;
  if (!count || !unit) return null;
  if (next === "ago") used += 1;
  else if (!marked) return null; // "2 weeks" alone could be how long something lasted
  return { when: { kind: "ago", unit, count }, used };
}
