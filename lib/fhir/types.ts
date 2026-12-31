// Minimal FHIR R4 type definitions — only the fields OrthoIntake reads.
// Not intended to be exhaustive; shaped around what the sandbox actually returns.

export interface FHIRCoding {
  system?: string;
  code?: string;
  display?: string;
}

export interface FHIRCodeableConcept {
  coding?: FHIRCoding[];
  text?: string;
}

export interface FHIRBundle<T> {
  resourceType: "Bundle";
  total?: number;
  link?: Array<{ relation: string; url: string }>;
  entry?: Array<{ resource: T }>;
}

export interface FHIRMeta {
  lastUpdated?: string;
}

export interface FHIRPatient {
  resourceType: "Patient";
  id: string;
  meta?: FHIRMeta;
  name?: Array<{
    use?: string;
    family?: string;
    given?: string[];
  }>;
  birthDate?: string;
  deceasedDateTime?: string;
  deceasedBoolean?: boolean;
  gender?: "male" | "female" | "other" | "unknown";
  identifier?: Array<{
    use?: string;
    type?: { coding?: FHIRCoding[] };
    system?: string;
    value?: string;
  }>;
}

export interface FHIRCondition {
  resourceType: "Condition";
  id?: string;
  meta?: FHIRMeta;
  clinicalStatus?: FHIRCodeableConcept;
  verificationStatus?: FHIRCodeableConcept;
  code?: FHIRCodeableConcept;
  recordedDate?: string;
  onsetDateTime?: string;
  abatementDateTime?: string;
  encounter?: { reference?: string };
}

export interface FHIRAllergyIntolerance {
  resourceType: "AllergyIntolerance";
  id?: string;
  meta?: FHIRMeta;
  clinicalStatus?: FHIRCodeableConcept;
  verificationStatus?: FHIRCodeableConcept;
  code?: FHIRCodeableConcept;
  criticality?: string;
  recordedDate?: string;
  reaction?: Array<{ manifestation?: FHIRCodeableConcept[] }>;
}

export interface FHIREncounter {
  resourceType: "Encounter";
  id?: string;
  meta?: FHIRMeta;
  status?: string;
  class?: FHIRCoding;
  type?: FHIRCodeableConcept[];
  reasonCode?: FHIRCodeableConcept[];
  period?: {
    start?: string;
    end?: string;
  };
}
