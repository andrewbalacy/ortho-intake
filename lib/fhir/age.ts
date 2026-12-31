import { formatDate } from "@/lib/dates";
import type { Age, Death } from "@/types/patient";
import type { FHIRPatient } from "./types";

function todayText(): string {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

// The age on a full date, today unless given, from as much of the birth date as is recorded. Reads the text, so a
// missing month or day is never filled in and time zones cannot shift the date.
export function calculateAge(birthDate?: string, asOf = todayText()): Age | undefined {
  const match = /^(\d{4})(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?$/.exec(birthDate ?? "");
  if (!match) return undefined;
  const [, year, month, day] = match;
  // Born on this month and day at the latest or earliest.
  const age = (m: string, d: string) =>
    +asOf.slice(0, 4) - +year - (asOf.slice(5, 10) < `${m}-${d}` ? 1 : 0);
  const lastDay = new Date(Date.UTC(+year, +(month ?? 12), 0)).getUTCDate();
  const min = age(month ?? "12", day ?? String(lastDay));
  const max = age(month ?? "01", day ?? "01");
  return max < 0 ? undefined : { min: Math.max(0, min), max };
}

// undefined unless the source records a death. The date is optional in FHIR.
export function recordedDeath(patient: FHIRPatient): Death | undefined {
  const { birthDate, deceasedDateTime: date, deceasedBoolean } = patient;
  if (date) return { date, age: ageOn(birthDate, date) };
  return deceasedBoolean ? {} : undefined;
}

// Whole years between two recorded dates. A date without a day or month could put the
// age off by one, so none is given. Reads the text, so time zones cannot shift it.
export function ageOn(birthDate: string | undefined, date: string): number | undefined {
  const [birth, end] = [birthDate, date].map((d) => /^(\d{4})-(\d{2}-\d{2})/.exec(d ?? ""));
  if (!birth || !end) return undefined;
  return +end[1] - +birth[1] - (end[2] < birth[2] ? 1 : 0);
}

export const ageText = ({ min, max }: Age): string => (min === max ? `${min}` : `${min} or ${max}`);

// A present-day age is never given for a patient with a recorded death.
export function describeAge(p: { birthDate?: string; age?: Age; death?: Death }): string {
  if (p.death) return p.death.age === undefined ? "Age at death unknown" : `${p.death.age} at death`;
  if (!p.birthDate) return "Age not recorded";
  return p.age ? `${ageText(p.age)} years` : "Age unknown";
}

export const describeDeath = ({ date }: Death): string =>
  date ? `Recorded as deceased ${formatDate(date)}` : "Recorded as deceased, no date";
