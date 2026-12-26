export interface Patient {
  fhirId: string; // FHIR resource ID — used for URL navigation
  name: string;
  dob: string;
  age: number;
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
  age: number;
  sex: string;
  relevanceScore: number; // specialty relevance score (0 = no signal)
}

export interface Allergy {
  substance: string;
}

// Missing records are never reported as a negative finding: "no-information" and
// "unavailable" are distinct from an explicitly documented "none-known".
export type AllergyStatus =
  | { status: "documented"; allergies: Allergy[]; incomplete: boolean }
  | { status: "none-known"; scope: "all" | "partial"; statement: string }
  | { status: "no-information" }
  | { status: "unavailable" };

export interface Condition {
  name: string;
}

export interface Encounter {
  type: string;
  date: string;
}

export interface IntakeData {
  patient: Patient;
  allergies: AllergyStatus;
  conditions: Condition[] | null; // null: the request failed, which is not an empty chart
  recentEncounters: Encounter[] | null;
  chartContext: string[];
}
