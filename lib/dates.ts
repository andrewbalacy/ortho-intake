// FHIR dates carry their own precision: a year, a year and month, or a full date.
// These helpers read the recorded text and never add precision it does not have,
// or shift it between time zones.

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

function parts(date: string): { year: number; month?: number; day?: number } | null {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(date);
  if (!match) return null;
  const [, year, month, day] = match;
  return { year: +year, month: month ? +month : undefined, day: day ? +day : undefined };
}

export function formatDate(date: string): string {
  const p = parts(date);
  if (!p) return date;
  if (!p.month) return String(p.year);
  const month = MONTHS[p.month - 1];
  if (!month) return date;
  return p.day ? `${month} ${p.day}, ${p.year}` : `${month} ${p.year}`;
}

export function yearOf(date: string | undefined): number | undefined {
  return date ? parts(date)?.year : undefined;
}

// A place on a scale of years, such as 2017.5. A date without a day or month sits in
// the middle of the period it names.
export function datePosition(date: string): number {
  const p = parts(date);
  if (!p) return NaN;
  if (!p.month) return p.year + 0.5;
  const withinMonth = p.day ? (p.day - 1) / 31 : 0.5;
  return p.year + (p.month - 1 + withinMonth) / 12;
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
