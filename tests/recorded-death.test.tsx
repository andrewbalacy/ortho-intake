import { expect, it } from "vitest";
import { renderHistory, renderOverview } from "./render";
import { describeAge, describeDeath, recordedDeath } from "@/lib/fhir/age";
import { transformPatient, transformPatientSummary } from "@/lib/fhir/transforms";
import type { FHIRPatient } from "@/lib/fhir/types";
import type { ChartData } from "@/types/chart";

// All records below are invented for these tests.
const patient = (fields: Partial<FHIRPatient>): FHIRPatient => ({
  resourceType: "Patient",
  id: "synthetic-1",
  birthDate: "1940-06-15",
  ...fields,
});
const ageOf = (fields: Partial<FHIRPatient>) => describeAge(transformPatient(patient(fields)));

it("gives the age at death, not a present-day age", () => {
  expect(ageOf({ deceasedDateTime: "2006-06-14T23:59:00-05:00" })).toBe("65 at death");
  expect(ageOf({ deceasedDateTime: "2006-06-15T00:01:00+00:00" })).toBe("66 at death");
  expect(transformPatientSummary(patient({ deceasedDateTime: "2006-06-15" })).death?.age).toBe(66);
});

it("does not guess an age from an incomplete or missing date", () => {
  for (const fields of [
    { deceasedDateTime: "2006" },
    { deceasedDateTime: "2006-06" },
    { deceasedDateTime: "2006-06-15", birthDate: "1940" },
    { deceasedDateTime: "2006-06-15", birthDate: undefined },
    { deceasedBoolean: true },
  ]) {
    expect(ageOf(fields)).toBe("Age at death unknown");
  }
});

it("keeps the recorded precision of the date", () => {
  expect(describeDeath({ date: "2006" })).toBe("Recorded as deceased 2006");
  expect(describeDeath({})).toBe("Recorded as deceased, no date");
});

it("reports no death unless the source records one", () => {
  expect(recordedDeath(patient({}))).toBeUndefined();
  expect(recordedDeath(patient({ deceasedBoolean: false }))).toBeUndefined();
  expect(ageOf({})).toMatch(/^\d+ years$/);
});

it("shows the recorded death in the patient bar, the details and its year", () => {
  const source = patient({ deceasedDateTime: "2006-07-21T02:28:09+00:00" });
  const group = { ok: true as const, resources: [] };
  const data: ChartData = {
    patient: source,
    conditions: group,
    allergies: group,
    encounters: {
      ok: true,
      resources: [{ resourceType: "Encounter", period: { start: "2006-07-01" } }],
    },
    intake: {
      patient: transformPatient(source),
      allergies: { status: "no-information", past: 0, withdrawn: 0 },
      conditions: [],
      recentEncounters: [],
      chartContext: [],
    },
  };
  expect(renderOverview(data)).toContain("Recorded as deceased Jul 21, 2006");
  expect(renderOverview(data)).toContain("66 at death");
  expect(renderHistory(data)).toContain("gives a date of death of Jul 21, 2006");
});
