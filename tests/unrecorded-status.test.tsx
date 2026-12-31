import { afterEach, describe, expect, it, vi } from "vitest";
import { buildBriefing } from "@/lib/chart/briefing";
import { buildChart } from "@/lib/chart/chart";
import { matches } from "@/lib/chart/filters";
import { fieldsOf } from "@/lib/chart/resources";
import { buildTimeline, conditionRows, DEFAULT_VIEW } from "@/lib/chart/timeline";
import { fetchChart, fetchPatientList } from "@/lib/fhir/service";
import type { FHIRCondition } from "@/lib/fhir/types";
import { renderHistory, renderOverview, section, textOf } from "./render";

// All records below are invented for these tests.
const condition = (text: string, clinicalStatus?: object, onsetDateTime = "2001-02-03") => ({
  resourceType: "Condition",
  code: { text },
  clinicalStatus,
  onsetDateTime,
});
const status = (code: string) => ({ coding: [{ code }] });

function stub(...conditions: object[]) {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    const patient = { resourceType: "Patient", id: "synthetic-1" };
    if (path.startsWith("/Patient/")) return Response.json(patient);
    const resources =
      path === "/Patient" ? [patient] : path === "/Condition" ? conditions : [];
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

const MISSING: Array<[string, object | undefined]> = [
  ["no clinicalStatus", undefined],
  ["an empty clinicalStatus", {}],
  ["no coding", { coding: [] }],
  ["a coding without a code", { coding: [{ system: "http://example.org" }] }],
  ["an empty code", { coding: [{ code: "" }] }],
];

describe.each(MISSING)("a condition with %s", (_, missing) => {
  it("is not active in Patient History", async () => {
    const { data, chart } = await load(condition("Gout", missing));
    const rows = conditionRows(chart, buildTimeline(chart, DEFAULT_VIEW)!);
    expect([rows.active.length, rows.unrecorded.length, rows.other.length]).toEqual([0, 1, 0]);
    const html = renderHistory(data);
    // The timeline's own rows, not only the filter above them.
    const rowsShown = /No recorded status <span>1<\/span><\/h3><ul class="condition-rows">.*?<\/ul>/;
    expect(textOf(rowsShown.exec(html)?.[0] ?? "")).toContain("Gout");
    const history = textOf(html);
    expect(history).not.toContain("Status active");
    expect(history).toMatch(/No recorded status 1 .*Gout/);
    expect(history).toMatch(/ Active 0 No recorded status 1 Not active 0 /);
  });

  it("is not counted among the active conditions in Chart Overview", async () => {
    const { data } = await load(condition("Gout", missing));
    expect(data.intake.conditions).toEqual([]);
    const overview = textOf(renderOverview(data));
    expect(overview).toContain("Other active conditions 0");
    expect(overview).toContain("No recorded status 1");
    expect(overview).toContain("Historical conditions 0");
    expect(overview).toContain("Gout has no recorded status");
  });
});

describe("conditions with mixed statuses", () => {
  const MIXED = [
    condition("Anemia", status("active")),
    condition("Gout"),
    condition("Sinusitis", status("resolved")),
  ];

  it("fall into exactly one group each", async () => {
    const { chart } = await load(...MIXED);
    expect(buildBriefing(chart).others.map((f) => [f.name, f.group])).toEqual([
      ["Anemia", "active"],
      ["Gout", "unrecorded"],
      ["Sinusitis", "other"],
    ]);
    for (const c of chart.records.Condition!) {
      const groups = (["active", "unrecorded", "other"] as const).filter((g) => matches(c, g));
      expect(groups).toHaveLength(1);
    }
  });

  it("are counted by recorded status only", async () => {
    const { data, chart } = await load(...MIXED);
    expect(data.intake.conditions).toEqual([{ name: "Anemia" }]);
    const overview = textOf(renderOverview(data));
    expect(overview).toContain("Other active conditions 1");
    expect(overview).toContain("No recorded status 1");
    expect(overview).toContain("Historical conditions 1");
    const groups = chart.records.Condition!.map(
      (_, i) => fieldsOf(chart, "Condition", i).find((f) => f.label === "Overview group")!.value,
    );
    expect(groups).toEqual(["Current", "No recorded status", "Not active"]);
  });

  it("show no empty group when every status is recorded", async () => {
    const { data } = await load(MIXED[0], MIXED[2]);
    expect(textOf(renderOverview(data))).not.toContain("No recorded status");
    expect(textOf(renderHistory(data))).not.toContain("No recorded status");
  });
});

describe("an orthopedic condition without a recorded status", () => {
  const KNEE = condition("Osteoarthritis of knee");

  it("stays in view under its own label", async () => {
    const { data } = await load(KNEE);
    const findings = section(renderOverview(data), "statement-ortho");
    expect(findings).toMatch(/No recorded status .*Osteoarthritis of knee .*Status not recorded/);
  });

  it("still marks the patient in the directory", async () => {
    stub(KNEE);
    expect((await fetchPatientList()).patients[0].relevanceScore).toBeGreaterThan(0);
  });
});

it("stays listed after its onset when a shorter range is shown, and is still not active", async () => {
  const { chart } = await load(
    condition("Gout", undefined, "1990-01-01"),
    condition("Sinusitis", status("resolved"), "2020-01-01"),
  );
  const t = buildTimeline(chart, { ...DEFAULT_VIEW, range: 5 })!;
  const rows = conditionRows(chart, t);
  expect(rows.unrecorded.map((r) => r.index)).toEqual([0]);
  expect(rows.active).toEqual([]);
  expect(rows.hidden).toBe(0);
});

it("leaves recurrence and relapse where they were", async () => {
  const { chart } = await load(condition("A", status("recurrence")), condition("B", status("relapse")));
  expect((chart.records.Condition as FHIRCondition[]).map((c) => matches(c, "other"))).toEqual([true, true]);
});
