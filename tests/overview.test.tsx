import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchChart } from "@/lib/fhir/service";
import { renderHistory, renderOverview, textOf as text } from "./render";

// All records below are invented for these tests.
afterEach(() => vi.unstubAllGlobals());

const allergy = (text: string, code?: string) => ({
  resourceType: "AllergyIntolerance",
  clinicalStatus: { coding: [{ code: "active" }] },
  code: { text, coding: code ? [{ code }] : [] },
});
function stub(allergies: object[] | null, rest: 200 | 503 = 200) {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/Patient/"))
      return Response.json({ resourceType: "Patient", id: "synthetic-1" });
    const isAllergy = path === "/AllergyIntolerance";
    const entry = isAllergy ? (allergies ?? []).map((resource) => ({ resource })) : [];
    return Response.json(
      { resourceType: "Bundle", entry },
      { status: isAllergy ? (allergies ? 200 : 503) : rest },
    );
  });
}
const overview = async () => text(renderOverview(await fetchChart("synthetic-1")));

describe("the briefing", () => {
  it("keeps every allergy state apart", async () => {
    stub([]);
    let t = await overview();
    expect(t).toContain("Allergy status unknown");
    expect(t).not.toMatch(/no known/i);
    stub([allergy("No known drug allergy", "409137002")]);
    t = await overview();
    expect(t).toContain("No known drug allergy");
    expect(t.match(/Other allergies are not documented/g)!.length).toBeGreaterThan(1);
    expect(t).not.toMatch(/no known allergies/i);
    stub([allergy("No known allergy", "716186003")]);
    expect(await overview()).toContain("No known allergies");
    stub([allergy("Penicillin"), allergy("Latex")]);
    expect(await overview()).toContain("Penicillin, Latex");
    stub(null);
    t = await overview();
    expect(t).toMatch(/could not be fully loaded/);
    expect(t).not.toMatch(/no known|no allergy information/i);
  });
  it("keeps failed and empty requests apart", async () => {
    stub([], 503);
    let t = await overview();
    expect(t).toContain("orthopedic findings are unknown");
    expect(t).toContain("past visits are unknown");
    expect(t).not.toMatch(/on file/);
    expect(text(renderHistory(await fetchChart("synthetic-1")))).toContain(
      "Record history is unavailable",
    );
    stub([], 200);
    t = await overview();
    expect(t).toContain("No orthopedic terms found");
    expect(t).toContain("No dated encounter on file");
    expect(t).not.toMatch(/failed|unavailable/i);
    expect(t).toContain("Age not recorded");
  });
});
