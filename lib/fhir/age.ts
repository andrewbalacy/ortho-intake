import { formatDate } from "@/lib/dates";
import type { Death } from "@/types/patient";
import type { FHIRPatient } from "./types";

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

// A present-day age is never given for a patient with a recorded death.
export function describeAge(p: { birthDate?: string; age: number; death?: Death }): string {
  if (p.death) return p.death.age === undefined ? "Age at death unknown" : `${p.death.age} at death`;
  return p.birthDate ? `${p.age} years` : "Age not recorded";
}

export const describeDeath = ({ date }: Death): string =>
  date ? `Recorded as deceased ${formatDate(date)}` : "Recorded as deceased, no date";
