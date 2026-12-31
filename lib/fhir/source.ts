import { fhirFetch } from "./client";

export type SourceId = "sandbox" | "simulation";

// Patient IDs that start with this belong to the simulation and nowhere else.
export const SIMULATION_PREFIX = "sim-";

export const isSimulationId = (id: string): boolean =>
  id.toLowerCase().startsWith(SIMULATION_PREFIX);

// Where a view reads its records from. The loaders in service.ts work the same way for
// every source. A source never falls back to another: it answers, or it fails.
export interface FhirSource {
  id: SourceId;
  owns: (patientId: string) => boolean; // checked before anything is requested
  defaultPatientId: () => string | undefined; // opened when the URL names no patient
  listSize: number;
  asOf?: string; // the date ages are counted to; today when absent
  fetch: <T>(path: string) => Promise<T>;
}

// The live SMART Health IT sandbox. Read-only.
export const sandbox: FhirSource = {
  id: "sandbox",
  owns: (id) => !isSimulationId(id),
  defaultPatientId: () => process.env.FHIR_PATIENT_ID || undefined,
  listSize: 20,
  fetch: fhirFetch,
};
