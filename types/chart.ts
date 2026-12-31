import type {
  FHIRPatient,
  FHIRCondition,
  FHIRAllergyIntolerance,
  FHIREncounter,
} from "@/lib/fhir/types";
import type { IntakeData } from "@/types/patient";

export interface ResourceGroup<T> {
  ok: boolean;
  resources: T[];
  error?: string;
  limit?: number; // set when the request limit was reached, so more records may exist
}

// The raw FHIR resources of one patient together with the IntakeData derived from them.
// Every workspace view receives both, so any value on screen can be traced to its source.
export interface ChartData {
  patient: FHIRPatient;
  conditions: ResourceGroup<FHIRCondition>;
  allergies: ResourceGroup<FHIRAllergyIntolerance>;
  encounters: ResourceGroup<FHIREncounter>;
  intake: IntakeData;
}
