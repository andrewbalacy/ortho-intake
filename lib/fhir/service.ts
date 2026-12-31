import { notFound } from "next/navigation";
import { FHIRClientError } from "./client";
import { sandbox, type FhirSource } from "./source";
import type {
  FHIRBundle,
  FHIRPatient,
  FHIRCondition,
  FHIRAllergyIntolerance,
  FHIREncounter,
} from "./types";
import {
  transformPatient,
  transformPatientSummary,
  transformConditions,
  transformEncounters,
  mostRecentRawEncounter,
  buildChartContext,
  conditionName,
  isListedCondition,
} from "./transforms";
import { interpretAllergies } from "./allergies";
import type { PatientSummary } from "@/types/patient";
import type { ChartData, ListGap, ResourceGroup } from "@/types/chart";
import { scorePatient } from "@/lib/relevance";

// Every view must use this count so that mostRecentRawEncounter operates on an
// identical candidate pool in each.
// The FHIR server returns bundle entries in an unspecified order (not sorted by
// date), so a smaller count can miss the most-recently-dated encounter entirely,
// causing the two views to select different encounters and disagree on
// Reason for Visit, appointment type, and encounter history.
const ENCOUNTER_FETCH_COUNT = 50;

// Without a count, the server decides how many conditions it returns, which can differ
// from one request to another. Every view and the patient list use this one.
const CONDITION_FETCH_COUNT = 50;

// Resolves which patient to load.
// Priority: explicit ID argument → the source's default (FHIR_PATIENT_ID for the sandbox) →
// the source's first patient.
async function resolvePatient(
  source: FhirSource,
  patientId?: string,
): Promise<FHIRPatient> {
  const id = patientId || source.defaultPatientId();
  if (id) {
    // An ID that belongs to another source is unknown here, and is never sent.
    if (!source.owns(id)) notFound();
    try {
      return await source.fetch<FHIRPatient>(`/Patient/${encodeURIComponent(id)}`);
    } catch (error) {
      // 410 is a deleted record. Both mean "no such patient", not a connection fault.
      if (error instanceof FHIRClientError && [404, 410].includes(error.status)) notFound();
      throw error;
    }
  }

  // No patient configured — fall back to first available synthetic patient
  const bundle = await source.fetch<FHIRBundle<FHIRPatient>>(
    "/Patient?_count=1&_sort=_id",
  );
  const patient = bundle.entry?.[0]?.resource;
  if (!patient) {
    throw new Error("No patients found in FHIR sandbox.");
  }
  return patient;
}

// Fetches a candidate pool of patients, scores each for orthopedic relevance,
// and returns them sorted highest-score first. Zero-score patients still appear.
// defaultPatientId follows the same rule as resolvePatient, so the list highlights
// the record on screen when the URL names no patient.
export async function fetchPatientList(source: FhirSource = sandbox): Promise<{
  patients: PatientSummary[];
  defaultPatientId?: string;
}> {
  const bundle = await source.fetch<FHIRBundle<FHIRPatient>>(
    `/Patient?_count=${source.listSize}&_sort=_id`,
  );

  const patients = (bundle.entry ?? [])
    .map((e) => e.resource)
    .filter((p) => p.id);

  const defaultPatientId = source.defaultPatientId() || patients[0]?.id;

  // Fetch conditions for all candidates in parallel; individual failures are tolerated.
  const conditionResults = await Promise.allSettled(
    patients.map((p) =>
      source.fetch<FHIRBundle<FHIRCondition>>(`/Condition?patient=${p.id}&_count=${CONDITION_FETCH_COUNT}`),
    ),
  );

  const scored: PatientSummary[] = patients.map((patient, i) => {
    const result = conditionResults[i];
    // null: the conditions could not be read, which is not the same as no match.
    const relevanceScore =
      result.status === "fulfilled"
        ? scorePatient(
            (result.value.entry ?? [])
              .map((e) => e.resource)
              .filter(isListedCondition)
              .map(conditionName),
          )
        : null;

    return { ...transformPatientSummary(patient, source.asOf), relevanceScore };
  });

  // Higher relevance first; ties preserve original order. Patients whose conditions could
  // not be read are listed with the unmatched ones, and say so.
  scored.sort((a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0));
  return { patients: scored, defaultPatientId };
}

// A full page, or a link to another one, means the server may hold more.
function reachedLimit(bundle: FHIRBundle<unknown>, limit: number): boolean {
  return (
    (bundle.entry ?? []).length >= limit || (bundle.link ?? []).some((l) => l.relation === "next")
  );
}

// Reads what a condition search says about its own completeness.
export function conditionGap(
  bundle: FHIRBundle<FHIRCondition>,
  limit: number,
): ListGap | undefined {
  const entries = bundle.entry ?? [];
  const received = entries.filter(isCondition).length;
  const total = bundle.total ?? undefined;
  if (total !== undefined && total > received) return { certain: true, total };
  if ((bundle.link ?? []).some((l) => l.relation === "next")) return { certain: true };
  if (bundle.resourceType !== "Bundle" || received < entries.length)
    return { certain: false, because: "server-message" };
  // A total below what arrived contradicts itself, so it settles nothing.
  if (total !== undefined && total < received)
    return { certain: false, because: "total-mismatch", total };
  // A full page proves nothing by itself, unless the server also gave a matching total.
  if (received >= limit && total === undefined) return { certain: false, because: "full-page" };
  return undefined;
}

// A search may carry a message from the server among its records. It is not a condition.
const isCondition = (entry: { resource: FHIRCondition }): boolean =>
  entry.resource?.resourceType === "Condition";

function toGroup<T>(result: PromiseSettledResult<FHIRBundle<T>>): ResourceGroup<T> {
  return result.status === "fulfilled"
    ? { ok: true, resources: (result.value.entry ?? []).map((e) => e.resource) }
    : { ok: false, resources: [], error: String(result.reason) };
}

// Fetches one patient's raw resources and derives the intake values from them.
// Individual failures are tolerated and reported as unavailable, never as empty.
// Every view uses this one loader, so they always agree.
export async function fetchChart(
  patientId?: string,
  source: FhirSource = sandbox,
): Promise<ChartData> {
  const patient = await resolvePatient(source, patientId);
  const pid = patient.id;

  const [conditionsResult, allergiesResult, encountersResult] = await Promise.allSettled([
    source.fetch<FHIRBundle<FHIRCondition>>(
      `/Condition?patient=${pid}&_count=${CONDITION_FETCH_COUNT}`,
    ),
    source.fetch<FHIRBundle<FHIRAllergyIntolerance>>(
      `/AllergyIntolerance?patient=${pid}&_count=50`,
    ),
    source.fetch<FHIRBundle<FHIREncounter>>(
      `/Encounter?patient=${pid}&_count=${ENCOUNTER_FETCH_COUNT}`,
    ),
  ]);

  let gap: ListGap | undefined;
  if (conditionsResult.status === "fulfilled") {
    const bundle = conditionsResult.value;
    gap = conditionGap(bundle, CONDITION_FETCH_COUNT);
    conditionsResult.value = { ...bundle, entry: (bundle.entry ?? []).filter(isCondition) };
  }

  // null marks a failed request, which is not an empty chart.
  const conditions =
    conditionsResult.status === "fulfilled" ? transformConditions(conditionsResult.value) : null;
  const allergies = interpretAllergies(
    allergiesResult.status === "fulfilled" ? allergiesResult.value : null,
  );
  const encounterCount =
    encountersResult.status === "fulfilled" ? (encountersResult.value.entry ?? []).length : 0;
  const recentEncounters =
    encountersResult.status === "fulfilled" ? transformEncounters(encountersResult.value) : null;
  const latestEncounter =
    encountersResult.status === "fulfilled" ? mostRecentRawEncounter(encountersResult.value) : null;

  return {
    asOf: source.asOf,
    patient,
    conditions: { ...toGroup(conditionsResult), gap },
    allergies: toGroup(allergiesResult),
    encounters: {
      ...toGroup(encountersResult),
      limit:
        encountersResult.status === "fulfilled" &&
        reachedLimit(encountersResult.value, ENCOUNTER_FETCH_COUNT)
          ? ENCOUNTER_FETCH_COUNT
          : undefined,
    },
    intake: {
      patient: transformPatient(patient, latestEncounter, source.asOf),
      conditions,
      allergies,
      recentEncounters,
      chartContext: buildChartContext(conditions, recentEncounters, encounterCount),
    },
  };
}
