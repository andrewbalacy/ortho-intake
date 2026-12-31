import type { ListGap } from "./chart";

export interface Death {
  date?: string; // as recorded
  age?: number; // only when both dates are complete
}

// Whole years. The two differ when the recorded birth date has no day or month and the
// birthday may or may not have passed.
export interface Age {
  min: number;
  max: number;
}

export interface Patient {
  fhirId: string; // FHIR resource ID — used for URL navigation
  name: string;
  birthDate?: string; // as recorded, which may be a year or a year and month
  age?: Age; // today. None without a usable birth date
  death?: Death; // only when the source records one
  sex: string;
  mrn: string;
  reasonForVisit: string;
  appointmentType: string;
  provider: string;
}

// Lightweight shape used in the sidebar patient list
export interface PatientSummary {
  id: string;  // FHIR resource ID
  name: string;
  birthDate?: string;
  age?: Age; // today
  death?: Death; // only when the source records one
  sex: string;
  mrn: string;
  relevanceScore: number | null; // 0: no specialty term, null: conditions could not be read
}

export interface Allergy {
  substance: string;
}

// A recorded statement that no allergies are known, of any kind or in one category.
export interface AllergyDenial {
  scope: "all" | "partial";
  statement: string;
}

// Missing records are never reported as a negative finding: "no-information" and
// "unavailable" are distinct from an explicitly documented "none-known".
export type AllergyStatus =
  | {
      status: "documented";
      allergies: Allergy[];
      incomplete: boolean;
      denial?: AllergyDenial; // a current record that denies what the others document
    }
  | { status: "none-known"; scope: "all" | "partial"; statement: string }
  // past: resolved or inactive. withdrawn: refuted or entered in error.
  | { status: "no-information"; past: number; withdrawn: number }
  | { status: "unavailable"; gap?: ListGap }; // gap: the request worked, but the list may be cut off

export interface Condition {
  name: string;
}

export interface Encounter {
  type: string;
  date: string;
  reason?: string; // recorded reasons only
}

// One sentence of the briefing. Values read from the chart are marked so the view
// can set them apart from the wording around them.
export type BriefingNote = Array<string | { value: string }>;

export interface IntakeData {
  patient: Patient;
  allergies: AllergyStatus;
  conditions: Condition[] | null; // null: the request failed, which is not an empty chart
  recentEncounters: Encounter[] | null;
  chartContext: BriefingNote[];
}
