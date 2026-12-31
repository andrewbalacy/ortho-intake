import { afterEach, describe, expect, it, vi } from "vitest";
import { buildBriefing } from "@/lib/chart/briefing";
import { buildChart, conditionKind, defaultSelection, record } from "@/lib/chart/chart";
import { openQuestions } from "@/lib/chart/checks";
import { matches } from "@/lib/chart/filters";
import { fieldsOf } from "@/lib/chart/resources";
import { buildTimeline, conditionRows, DEFAULT_VIEW } from "@/lib/chart/timeline";
import { fetchChart, fetchPatientList } from "@/lib/fhir/service";
import { renderDetails, renderHistory, renderOverview, section, textOf } from "./render";

// All records below are invented for these tests.
const condition = (text: string, status: string, onsetDateTime = "2001-02-03") => ({
  resourceType: "Condition",
  code: { text },
  clinicalStatus: { coding: [{ code: status }] },
  onsetDateTime,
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

describe.each(["recurrence", "relapse"])("a condition with status %s", (status) => {
  it("is listed with the active conditions in Chart Overview, under its own status", async () => {
    const { data, chart } = await load(condition("Shoulder dislocation", status));
    expect(data.intake.conditions).toEqual([{ name: "Shoulder dislocation" }]);
    expect(buildBriefing(chart).orthopedic[0].group).toBe("active");
    expect(conditionKind(chart.records.Condition![0])).toBe("active");
    const findings = section(renderOverview(data), "statement-ortho");
    expect(findings).toContain(`Status ${status}`);
    expect(findings).not.toContain("Not active");
    // Nothing asks about missing active conditions, because there is one.
    expect(openQuestions(chart).map((q) => q.title)).not.toContain("Active conditions");
  });

  it("is active in Patient History and named by its own status", async () => {
    const { data, chart } = await load(condition("Gout", status));
    const rows = conditionRows(chart, buildTimeline(chart, DEFAULT_VIEW)!);
    expect([rows.active.length, rows.other.length]).toEqual([1, 0]);
    expect(matches(chart.records.Condition![0], "active")).toBe(true);
    const history = textOf(renderHistory(data));
    expect(history).toMatch(/ Active 1 Not active 0 /);
    expect(history).toContain(`Onset Feb 3, 2001, no end date, status ${status}`);
  });

  it("is traced to the recorded status", async () => {
    const { data, chart } = await load(condition("Gout", status));
    const fields = fieldsOf(chart, "Condition", 0);
    expect(fields.find((f) => f.label === "Clinical status")!.value).toBe(status);
    expect(fields.find((f) => f.label === "Overview group")).toMatchObject({
      value: "Current",
      note: `status is ${status}`,
    });
    const details = renderDetails(data, record("Condition", 0));
    expect(details).toContain(`The recorded status is ${status}. FHIR defines that as a kind of active`);
  });

  it("marks the patient in the directory and can open first", async () => {
    const { chart } = await load(condition("Sinusitis", "resolved"), condition("Knee pain", status));
    expect(defaultSelection(chart)).toEqual(record("Condition", 1));
    expect((await fetchPatientList()).patients[0].relevanceScore).toBeGreaterThan(0);
  });
});

it.each(["inactive", "remission", "resolved"])("keeps %s under Not active", async (status) => {
  const { data, chart } = await load(condition("Gout", status));
  expect(data.intake.conditions).toEqual([]);
  expect(buildBriefing(chart).others[0].group).toBe("other");
});

it("adds no status beside a plainly active condition in Patient History", async () => {
  const { data } = await load(condition("Gout", "active"));
  expect(textOf(renderHistory(data))).not.toContain("no end date, status");
});
