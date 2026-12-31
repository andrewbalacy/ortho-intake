import type {
  FHIRPatient,
  FHIRCondition,
  FHIRAllergyIntolerance,
  FHIREncounter,
} from "@/lib/fhir/types";
import type { IntakeData } from "@/types/patient";

// Why a list is not known to be complete. "certain" means the response itself says there is
// more: a next page, or a total above what arrived. Otherwise the list may be cut off, and the
// response does not settle it. A list without a gap is everything this request returned,
// which is not the same as the patient's whole history.
export type ListGap =
  | { certain: true; total?: number }
  | { certain: false; because: "full-page" | "server-message" }
  | { certain: false; because: "total-mismatch"; total: number };

export interface ResourceGroup<T> {
  ok: boolean;
  resources: T[];
  error?: string;
  limit?: number; // set when the request limit was reached, so more records may exist
  gap?: ListGap;
}

// The raw FHIR resources of one patient together with the IntakeData derived from them.
// Every workspace view receives both, so any value on screen can be traced to its source.
export interface ChartData {
  asOf?: string; // the date ages are counted to; today when absent
  patient: FHIRPatient;
  conditions: ResourceGroup<FHIRCondition>;
  allergies: ResourceGroup<FHIRAllergyIntolerance>;
  encounters: ResourceGroup<FHIREncounter>;
  intake: IntakeData;
}
