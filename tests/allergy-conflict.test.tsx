import { afterEach, describe, expect, it, vi } from "vitest";
import { allergyKind } from "@/lib/chart/chart";
import { interpretAllergies } from "@/lib/fhir/allergies";
import { fetchChart } from "@/lib/fhir/service";
import type { FHIRAllergyIntolerance, FHIRBundle } from "@/lib/fhir/types";
import { renderDetails, renderExplorer, renderHistory, renderOverview, section, textOf } from "./render";

// All records below are invented for these tests.
const record = (text: string, code?: string, more: object = {}) => ({
  resourceType: "AllergyIntolerance",
  clinicalStatus: { coding: [{ code: "active" }] },
  code: { text, coding: code ? [{ code }] : undefined },
  ...more,
});
const PENICILLIN = record("Penicillin");
const NONE_KNOWN = record("No known allergy", "716186003");
const NO_DRUG = record("No known drug allergy", "409137002");

const response = (resources: object[], rest: object = {}) => ({
  resourceType: "Bundle",
  entry: resources.map((resource) => ({ resource })),
  ...rest,
});
const interpret = (resources: object[], rest?: object) =>
  interpretAllergies(response(resources, rest) as FHIRBundle<FHIRAllergyIntolerance>);

async function load(...allergies: object[]) {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/Patient/"))
      return Response.json({ resourceType: "Patient", id: "synthetic-1" });
    return Response.json(response(path === "/AllergyIntolerance" ? allergies : []));
  });
  const data = await fetchChart("synthetic-1");
  const overview = renderOverview(data);
  const pages = [overview, renderHistory(data), renderExplorer(data)];
  return {
    data,
    // The line that stays on screen once the patient bar has scrolled away.
    strips: pages.map((v) => textOf(v.slice(v.indexOf("strip-allergy"), v.indexOf("<section")))),
    ask: section(overview, "statement-ask"),
    bars: pages.map((v) => section(v, "patient-bar")),
  };
}

afterEach(() => vi.unstubAllGlobals());

const CONFLICT = "Another record says that no allergies are known, so the records conflict. Ask the patient.";

describe("an allergy beside a record that no allergies are known", () => {
  it.each([
    ["first", [NONE_KNOWN, PENICILLIN]],
    ["last", [PENICILLIN, NONE_KNOWN]],
  ])("shows both in every view when the denial comes %s", async (_, records) => {
    const { data, ask, bars, strips } = await load(...records);
    for (const strip of strips) expect(strip).toContain("Allergies: Penicillin Records conflict");
    expect(data.intake.allergies).toEqual({
      status: "documented",
      allergies: [{ substance: "Penicillin" }],
      incomplete: false,
      denial: { scope: "all", statement: "No known allergies" },
    });
    expect(allergyKind(data.intake.allergies)).toBe("documented");
    for (const bar of bars) {
      expect(bar).toContain("Allergies: Penicillin 1 on record.");
      expect(bar).toContain(CONFLICT);
      expect(bar).not.toContain("No known allerg");
    }
    expect(ask).toContain("Allergies Records conflict. One says that no allergies are known. No reaction recorded");
    const details = renderDetails(data, { kind: "allergies" });
    expect(details).toContain("Records conflict 1 on record. Another record says");
    expect(details).toContain("does not decide which record is right");
  });

  it("keeps the notice when the list may also be incomplete", () => {
    expect(interpret([PENICILLIN, NONE_KNOWN], { total: 5 })).toMatchObject({
      status: "documented",
      incomplete: true,
      denial: { scope: "all" },
    });
  });
});

it("does not claim a conflict when the denial covers one category", async () => {
  const { data, ask, bars, strips } = await load(PENICILLIN, NO_DRUG);
  for (const strip of strips) expect(strip).toContain("Allergies: Penicillin Records may conflict");
  for (const bar of bars)
    expect(bar).toContain("Another record says “No known drug allergy”, so the records may conflict.");
  expect(ask).toContain("Records may conflict. One says “No known drug allergy”.");
  expect(renderDetails(data, { kind: "allergies" })).toContain("Records may conflict");
});

it("reports the wider of two denials", () => {
  expect(interpret([NO_DRUG, PENICILLIN, NONE_KNOWN])).toMatchObject({ denial: { scope: "all" } });
});

// Only current records can conflict.
describe.each([
  ["resolved", { clinicalStatus: { coding: [{ code: "resolved" }] } }],
  ["inactive", { clinicalStatus: { coding: [{ code: "inactive" }] } }],
  ["refuted", { verificationStatus: { coding: [{ code: "refuted" }] } }],
  ["entered in error", { verificationStatus: { coding: [{ code: "entered-in-error" }] } }],
])("a record that is %s", (_, more) => {
  it("does not deny a current allergy", () => {
    const status = interpret([PENICILLIN, record("No known allergy", "716186003", more)]);
    expect(status).toMatchObject({ status: "documented", denial: undefined });
  });

  it("does not contradict a current denial", () => {
    const status = interpret([NONE_KNOWN, record("Penicillin", undefined, more)]);
    expect(status).toEqual({ status: "none-known", scope: "all", statement: "No known allergies" });
  });
});

it("says nothing about a conflict when there is none", async () => {
  const { ask, bars, strips } = await load(PENICILLIN, record("Latex"));
  for (const text of [ask, ...bars, ...strips]) expect(text).not.toMatch(/conflict|Another record/);
  expect(bars[0]).toContain("2 on record. Verify at intake.");
});
