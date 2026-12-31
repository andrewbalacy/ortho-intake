import { afterEach, describe, expect, it, vi } from "vitest";
import { buildChart } from "@/lib/chart/chart";
import { fieldsOf, summaryOf } from "@/lib/chart/resources";
import { fetchChart } from "@/lib/fhir/service";
import { renderDetails, renderExplorer, renderHistory, renderOverview, section } from "./render";

// All records below are invented for these tests.
const record = (text: string, clinical?: string, verification?: string) => ({
  resourceType: "AllergyIntolerance",
  code: { text },
  clinicalStatus: clinical && { coding: [{ code: clinical }] },
  verificationStatus: verification && { coding: [{ code: verification }] },
});

async function load(allergies: object[], rest: object = {}) {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/Patient/"))
      return Response.json({ resourceType: "Patient", id: "synthetic-1" });
    const entry = path === "/AllergyIntolerance" ? allergies.map((resource) => ({ resource })) : [];
    return Response.json({ resourceType: "Bundle", entry, ...(entry.length ? rest : {}) });
  });
  const data = await fetchChart("synthetic-1");
  const overview = renderOverview(data);
  return {
    data,
    chart: buildChart(data),
    ask: section(overview, "statement-ask"),
    bars: [overview, renderHistory(data), renderExplorer(data)].map((v) => section(v, "patient-bar")),
  };
}

afterEach(() => vi.unstubAllGlobals());

const CASES: Array<[string, object[], string]> = [
  ["a resolved allergy", [record("Latex", "resolved")], "1 resolved or inactive"],
  ["an inactive allergy", [record("Latex", "inactive")], "1 resolved or inactive"],
  ["a refuted allergy", [record("Latex", "active", "refuted")], "1 refuted or entered in error"],
  // FHIR allows no clinical status on a record entered in error.
  ["a mistaken allergy", [record("Latex", undefined, "entered-in-error")], "1 refuted or entered in error"],
  [
    "both kinds",
    [record("Latex", "resolved"), record("Egg", "inactive"), record("Penicillin", "active", "refuted")],
    "2 resolved or inactive, 1 refuted or entered in error",
  ],
  // A past denial is not a denial today.
  ["a past record of no known allergies", [record("No known allergies", "inactive")], "1 resolved or inactive"],
];

describe.each(CASES)("a chart with only %s", (_, records, counts) => {
  it("says so in every view, and the status stays unknown", async () => {
    const { data, ask, bars } = await load(records);
    expect(data.intake.allergies.status).toBe("no-information");
    for (const bar of bars) {
      expect(bar).toContain("Allergy status unknown");
      expect(bar).toContain(`No current allergy record. On file: ${counts}. Ask the patient.`);
      expect(bar).not.toMatch(/No allergy information|No known allerg/);
    }
    expect(ask).toContain("Allergies No current record, status unknown");
    expect(ask).not.toContain("Nothing recorded");
    const details = renderDetails(data, { kind: "allergies" });
    expect(details).toContain("No current record");
    expect(details).toContain("They do not say that the patient has no allergies.");
  });
});

it("still says that there is no information when nothing is on file", async () => {
  const { data, ask, bars } = await load([]);
  expect(data.intake.allergies).toEqual({ status: "no-information", past: 0, withdrawn: 0 });
  for (const bar of bars) expect(bar).toContain("No allergy information in chart. Ask the patient.");
  expect(ask).toContain("Nothing recorded, status unknown");
});

it("does not mention old records beside a current allergy", async () => {
  const { bars } = await load([record("Latex", "resolved"), record("Penicillin", "active")]);
  for (const bar of bars) {
    expect(bar).toContain("Allergies: Penicillin 1 on record. Verify at intake.");
    expect(bar).not.toContain("On file:");
  }
});

it("still reports an incomplete list first", async () => {
  const { bars } = await load([record("Latex", "resolved")], { total: 4 });
  for (const bar of bars) expect(bar).toContain("The allergy list is incomplete");
});

it("explains a withdrawn record by its verification, not its clinical status", async () => {
  const { chart } = await load([record("Penicillin", "active", "refuted")]);
  expect(summaryOf("AllergyIntolerance", chart.records.AllergyIntolerance![0])).toBe("refuted");
  expect(fieldsOf(chart, "AllergyIntolerance", 0).find((f) => f.label === "Listed in overview")).toMatchObject({
    value: "No",
    note: "status is refuted",
  });
});
