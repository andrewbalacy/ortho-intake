import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchChart } from "@/lib/fhir/service";
import { interpretAllergies } from "@/lib/fhir/allergies";
import type { FHIRAllergyIntolerance, FHIRBundle } from "@/lib/fhir/types";
import { renderExplorer, renderHistory, renderOverview, section } from "./render";

// All records below are invented for these tests.
type AllergyBundle = FHIRBundle<FHIRAllergyIntolerance>;

const record = (
  text: string,
  { code, clinical = "active", verification }: { code?: string; clinical?: string; verification?: string } = {},
): FHIRAllergyIntolerance => ({
  resourceType: "AllergyIntolerance",
  clinicalStatus: { coding: [{ code: clinical }] },
  verificationStatus: verification ? { coding: [{ code: verification }] } : undefined,
  code: { text, coding: code ? [{ code, display: text }] : undefined },
});
const bundle = (...records: FHIRAllergyIntolerance[]): AllergyBundle => ({
  resourceType: "Bundle",
  entry: records.map((resource) => ({ resource })),
});
const firstPage = (...records: FHIRAllergyIntolerance[]): AllergyBundle => ({
  ...bundle(...records),
  link: [{ relation: "next", url: "https://fhir.invalid/page2" }],
});

const NKA = record("No known allergy (situation)", { code: "716186003" });
const NKDA = record("No known drug allergy (situation)", { code: "409137002" });
const PENICILLIN = record("Penicillin");

// Runs the real service against a stubbed FHIR server. null = the allergy request fails.
function stubServer(allergies: AllergyBundle | null) {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/Patient/")) {
      return Response.json({ resourceType: "Patient", id: "synthetic-1", name: [{ text: "Test", family: "Test" }] });
    }
    if (path === "/AllergyIntolerance") {
      return allergies ? Response.json(allergies) : new Response("down", { status: 503 });
    }
    return Response.json({ resourceType: "Bundle", entry: [] });
  });
}

// Every place a view states the allergy status.
async function statements(allergies: AllergyBundle | null) {
  stubServer(allergies);
  const chart = await fetchChart("synthetic-1");
  const overview = renderOverview(chart);
  return {
    bar: section(overview, "patient-bar"),
    historyBar: section(renderHistory(chart), "patient-bar"),
    explorerBar: section(renderExplorer(chart), "patient-bar"),
  };
}

// What the overview asks staff to confirm, which adds to the status and never softens it.
async function ask(allergies: AllergyBundle | null) {
  stubServer(allergies);
  return section(renderOverview(await fetchChart("synthetic-1")), "statement-ask");
}

afterEach(() => vi.unstubAllGlobals());

describe("what staff see", () => {
  it("reports no known allergies only when the chart says so", async () => {
    for (const view of Object.values(await statements(bundle(NKA)))) {
      expect(view).toContain("No known allergies");
      expect(view).toContain("ocumented in chart");
    }
  });

  it("does not turn no known drug allergy into no known allergies", async () => {
    for (const view of Object.values(await statements(bundle(NKDA)))) {
      expect(view).toContain("No known drug allergy");
      expect(view).toContain("Other allergies are not documented");
      expect(view).not.toMatch(/no known allergies/i);
    }
  });

  it("shows missing allergy records as unknown", async () => {
    for (const view of Object.values(await statements(bundle()))) {
      expect(view).toMatch(/allergy status unknown/i);
      expect(view).not.toMatch(/no known/i);
    }
  });

  it("lists every documented allergy", async () => {
    for (const view of Object.values(await statements(bundle(PENICILLIN, record("Latex"), record("Peanut"))))) {
      expect(view).toContain("Penicillin, Latex, Peanut");
    }
  });

  it("shows a failed request as unavailable", async () => {
    for (const view of Object.values(await statements(null))) {
      expect(view).toMatch(/could not be fully loaded/i);
      expect(view).not.toMatch(/no known|no allergy information/i);
    }
  });

  it("warns when only the first page of allergies was read", async () => {
    for (const view of Object.values(await statements(firstPage(PENICILLIN)))) {
      expect(view).toMatch(/may be incomplete/i);
    }
  });

  it("asks about allergies in every state", async () => {
    expect(await ask(bundle(NKA))).toContain("Confirm that none are known");
    expect(await ask(bundle(NKDA))).toContain("Other allergies are not documented");
    expect(await ask(bundle())).toContain("Nothing recorded, status unknown");
    expect(await ask(bundle(PENICILLIN))).toContain("Verify the list");
    expect(await ask(null)).toContain("Not fully loaded, status unknown");
    for (const state of [bundle(NKDA), bundle(), null]) {
      expect(await ask(state)).not.toMatch(/no known allergies/i);
    }
  });
});

describe("interpretAllergies", () => {
  it("does not confirm a negative from a partial result", () => {
    expect(interpretAllergies(firstPage(NKA)).status).toBe("unavailable");
    expect(interpretAllergies(firstPage()).status).toBe("unavailable");
  });

  it("treats a server warning in place of a record as incomplete", () => {
    const warning = { resourceType: "OperationOutcome" } as unknown as FHIRAllergyIntolerance;
    expect(interpretAllergies(bundle(warning)).status).toBe("unavailable");
    expect(interpretAllergies(bundle(PENICILLIN, warning))).toMatchObject({ status: "documented", incomplete: true });
  });

  it("treats a response that is not a bundle as unavailable", () => {
    expect(interpretAllergies({ resourceType: "OperationOutcome" } as unknown as AllergyBundle).status).toBe("unavailable");
  });

  it("keeps no known drug allergy separate from no known allergies", () => {
    expect(interpretAllergies(bundle(NKDA))).toEqual({
      status: "none-known",
      scope: "partial",
      statement: "No known drug allergy",
    });
  });

  it("recognises an uncoded statement", () => {
    expect(interpretAllergies(bundle(record("No Known Allergies")))).toMatchObject({ status: "none-known", scope: "all" });
  });

  it("lets a documented allergy win over a conflicting statement", () => {
    expect(interpretAllergies(bundle(NKA, PENICILLIN))).toMatchObject({
      status: "documented",
      allergies: [{ substance: "Penicillin" }],
    });
  });

  it("ignores resolved, refuted and mistaken entries without calling it a negative finding", () => {
    expect(
      interpretAllergies(
        bundle(
          record("Penicillin", { clinical: "resolved" }),
          record("Latex", { verification: "refuted" }),
          record("No known allergy", { code: "716186003", verification: "entered-in-error" }),
        ),
      ).status,
    ).toBe("no-information");
  });
});
