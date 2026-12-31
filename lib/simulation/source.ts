import k1 from "@/data/simulation/v1/charts/k1.json";
import k2 from "@/data/simulation/v1/charts/k2.json";
import k4 from "@/data/simulation/v1/charts/k4.json";
import { FHIRClientError } from "@/lib/fhir/client";
import { isSimulationId, type FhirSource } from "@/lib/fhir/source";

// Invented charts, stored with the code. This answers the same requests as the sandbox, in
// the same form, from these files alone: it never uses the network and never writes.
// What the patient says on the day (data/simulation/v1/visits) is left out on purpose.

export const SIMULATED_TODAY = "2026-12-30";

interface Resource {
  resourceType: string;
  id: string;
  subject?: { reference: string };
  patient?: { reference: string };
}

const RESOURCES = [k1, k2, k4].flatMap((chart) => chart.entry.map((e) => e.resource as Resource));

const SEARCHES = ["Condition", "AllergyIntolerance", "Encounter"];

function answer(path: string): unknown {
  const url = new URL(path, "https://simulation.invalid");
  const [type, id, ...rest] = url.pathname.slice(1).split("/").map(decodeURIComponent);
  const params = [...url.searchParams.keys()];

  if (type === "Patient" && id && rest.length === 0) {
    const patient = RESOURCES.find((r) => r.resourceType === "Patient" && r.id === id);
    if (!patient) throw new FHIRClientError(404, `Simulation 404: ${path}`);
    return patient;
  }
  // The order is fixed, so _sort=_id is always met.
  if (type === "Patient" && !id && params.every((p) => p === "_count" || p === "_sort"))
    return search((r) => r.resourceType === "Patient", url);

  const patient = `Patient/${url.searchParams.get("patient")}`;
  if (
    SEARCHES.includes(type) &&
    !id &&
    params.includes("patient") &&
    params.every((p) => p === "_count" || p === "patient")
  )
    return search(
      (r) => r.resourceType === type && (r.subject ?? r.patient)?.reference === patient,
      url,
    );

  // Anything else is refused, so an unsupported search never looks like an empty chart.
  throw new FHIRClientError(400, `The simulation cannot answer ${path}`);
}

function search(matches: (r: Resource) => boolean, url: URL) {
  const found = RESOURCES.filter(matches).sort((a, b) => (a.id < b.id ? -1 : 1));
  const page = found.slice(0, Number(url.searchParams.get("_count") ?? found.length));
  return {
    resourceType: "Bundle",
    type: "searchset",
    total: found.length,
    entry: page.map((resource) => ({ resource })),
  };
}

export const simulation: FhirSource = {
  id: "simulation",
  owns: isSimulationId,
  defaultPatientId: () => "sim-k4",
  listSize: 50,
  asOf: SIMULATED_TODAY,
  fetch: async <T>(path: string) => answer(path) as T,
};
