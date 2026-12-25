import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AllergiesCard from "@/components/patient/AllergiesCard";
import SummaryCards from "@/components/dashboard/SummaryCards";
import ExplorerView from "@/components/explorer/ExplorerView";
import { fetchExplorerData, fetchIntakeData } from "@/lib/fhir/service";
import { interpretAllergies } from "@/lib/fhir/allergies";
import type { FHIRAllergyIntolerance, FHIRBundle } from "@/lib/fhir/types";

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

async function renderIntake(allergies: AllergyBundle | null) {
  stubServer(allergies);
  const intake = await fetchIntakeData("synthetic-1");
  return {
    card: renderToStaticMarkup(<AllergiesCard allergies={intake.allergies} />),
    summary: renderToStaticMarkup(
      <SummaryCards appointmentType="Visit" conditions={[]} encounters={[]} allergies={intake.allergies} />,
    ),
    briefing: intake.chartContext.join(" "),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("what staff see", () => {
  it("reports no known allergies only when the chart says so", async () => {
    const { card, summary, briefing } = await renderIntake(bundle(NKA));
    for (const view of [card, summary, briefing]) {
      expect(view).toContain("No known allergies");
      expect(view).toContain("ocumented in chart");
    }
  });

  it("shows missing allergy records as unknown", async () => {
    const { card, summary, briefing } = await renderIntake(bundle());
    for (const view of [card, summary, briefing]) {
      expect(view).toMatch(/allergy status unknown/i);
      expect(view).not.toMatch(/no known/i);
    }
  });

  it("lists documented allergies", async () => {
    const { card, summary, briefing } = await renderIntake(bundle(PENICILLIN, record("Latex")));
    expect(card).toContain("Penicillin");
    expect(card).toContain("Latex");
    expect(summary).toContain("2 on record");
    expect(briefing).toContain("Penicillin and Latex allergies on record");
  });

  it("shows a failed request as unavailable", async () => {
    const { card, summary, briefing } = await renderIntake(null);
    for (const view of [card, summary, briefing]) {
      expect(view).toMatch(/could not be fully loaded/i);
      expect(view).not.toMatch(/no known|no information/i);
    }
  });

  it("warns when only the first page of allergies was read", async () => {
    const { card, summary, briefing } = await renderIntake(firstPage(PENICILLIN));
    for (const view of [card, summary, briefing]) expect(view).toMatch(/may be incomplete/i);
  });

  it("uses the same reading in the FHIR Explorer data", async () => {
    for (const source of [bundle(), bundle(NKA), bundle(PENICILLIN), null]) {
      stubServer(source);
      const intake = await fetchIntakeData("synthetic-1");
      const explorer = await fetchExplorerData("synthetic-1");
      expect(explorer.intake.allergies).toEqual(intake.allergies);
      expect(() => renderToStaticMarkup(<ExplorerView data={explorer} />)).not.toThrow();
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
