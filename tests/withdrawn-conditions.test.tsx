import { afterEach, describe, expect, it, vi } from "vitest";
import { buildChart, defaultSelection } from "@/lib/chart/chart";
import { openQuestions } from "@/lib/chart/checks";
import { fieldsOf, summaryOf } from "@/lib/chart/resources";
import { buildTimeline, conditionRows, DEFAULT_VIEW, openBefore } from "@/lib/chart/timeline";
import { fetchChart, fetchPatientList } from "@/lib/fhir/service";
import { renderExplorer, renderHistory, renderOverview, section, textOf } from "./render";

// All records below are invented for these tests.
const condition = (text: string, verification?: string, more: object = {}) => ({
  resourceType: "Condition",
  code: { text },
  clinicalStatus: { coding: [{ code: "active" }] },
  verificationStatus: verification && { coding: [{ code: verification }] },
  onsetDateTime: "2001-02-03",
  ...more,
});

function stub(...conditions: object[]) {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    const patient = { resourceType: "Patient", id: "synthetic-1" };
    if (path.startsWith("/Patient/")) return Response.json(patient);
    const resources = path === "/Patient" ? [patient] : path === "/Condition" ? conditions : [];
    return Response.json({
      resourceType: "Bundle",
      entry: resources.map((resource) => ({ resource })),
    });
  });
}
async function load(...conditions: object[]) {
  stub(...conditions);
  const data = await fetchChart("synthetic-1");
  return { data, chart: buildChart(data) };
}

afterEach(() => vi.unstubAllGlobals());

const NOTE = "1 condition record marked refuted or entered in error is left out here";

describe.each(["refuted", "entered-in-error"])("a condition marked %s", (verification) => {
  const FRACTURE = condition("Fracture of ankle", verification);

  it("is left out of Chart Overview, which says so", async () => {
    const { data, chart } = await load(FRACTURE);
    expect(data.intake.conditions).toEqual([]);
    expect(defaultSelection(chart)).toEqual({ kind: "allergies" });
    const html = renderOverview(data);
    expect(textOf(html)).not.toContain("Fracture of ankle");
    expect(section(html, "statement-ortho")).toContain(NOTE);
  });

  it("is left out of Patient History, which says so", async () => {
    const { data, chart } = await load(FRACTURE, condition("Gout", "confirmed", { onsetDateTime: "2010" }));
    const t = buildTimeline(chart, DEFAULT_VIEW)!;
    expect(t.recordedYears).toEqual([2010]);
    expect(conditionRows(chart, t).active.map((r) => r.index)).toEqual([1]);
    expect(openBefore(chart, 2012)).toEqual([1]);
    const history = textOf(renderHistory(data));
    expect(history).not.toContain("Fracture of ankle");
    expect(history).toMatch(/ All 1 Active 1 /);
    expect(history).toContain(NOTE);
    // The strip above the overview counts what it draws.
    expect(textOf(renderOverview(data))).toMatch(/0 encounters, 1 condition /);
  });

  it("is left out when it has no date either", async () => {
    const { data } = await load(
      { ...FRACTURE, onsetDateTime: undefined },
      condition("Gout"),
    );
    expect(textOf(renderHistory(data))).not.toContain("Fracture of ankle");
  });

  it("does not mark the patient as orthopedic in the directory", async () => {
    stub(FRACTURE);
    expect((await fetchPatientList()).patients[0].relevanceScore).toBe(0);
  });

  // FHIR allows no clinical status on a record entered in error.
  it("is not asked about when it has no clinical status", async () => {
    const { chart } = await load({ ...FRACTURE, clinicalStatus: undefined });
    expect(openQuestions(chart).map((q) => q.title)).not.toContain("Condition status");
  });

  it("stays in the FHIR Explorer with the reason", async () => {
    const { data, chart } = await load(FRACTURE);
    expect(summaryOf("Condition", chart.records.Condition![0])).toBe(verification);
    expect(fieldsOf(chart, "Condition", 0)).toContainEqual({
      label: "Overview group",
      value: "Left out",
      paths: [],
      note: `verification is ${verification}`,
    });
    expect(textOf(renderExplorer(data))).toContain("Condition 1");
  });
});

it.each([undefined, "confirmed", "unconfirmed", "provisional", "differential"])(
  "keeps a condition with verification %s",
  async (verification) => {
    const { data } = await load(condition("Fracture of ankle", verification));
    expect(data.intake.conditions).toEqual([{ name: "Fracture of ankle" }]);
    const overview = textOf(renderOverview(data));
    expect(overview).toContain("Fracture of ankle");
    expect(overview).not.toContain("left out here");
    expect(textOf(renderHistory(data))).not.toContain("left out here");
  },
);

it("counts several records together", async () => {
  const { data } = await load(condition("A", "refuted"), condition("B", "entered-in-error"));
  expect(textOf(renderHistory(data))).toContain(
    "2 condition records marked refuted or entered in error are left out here",
  );
});
