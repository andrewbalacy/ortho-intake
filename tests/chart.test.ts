import { describe, expect, it } from "vitest";
import { datePosition, formatDate, yearOf } from "@/lib/dates";
import { buildChart, defaultSelection, record, type Chart } from "@/lib/chart/chart";
import { openQuestions } from "@/lib/chart/checks";
import { eventDate, fieldsOf } from "@/lib/chart/resources";
import {
  buildTimeline,
  conditionRows,
  DEFAULT_VIEW,
  goToYear,
  openBefore,
  recordsIn,
  setRange,
  shiftRange,
  type TimelineView,
} from "@/lib/chart/timeline";
import { buildChartContext, transformConditions, transformEncounters, transformPatient } from "@/lib/fhir/transforms";
import { interpretAllergies } from "@/lib/fhir/allergies";
import type { FHIRAllergyIntolerance, FHIRCondition, FHIREncounter, FHIRPatient } from "@/lib/fhir/types";

// All records below are invented for these tests.
const condition = (text: string, status?: string, onset?: string, end?: string): FHIRCondition => ({
  resourceType: "Condition",
  code: { text },
  clinicalStatus: status ? { coding: [{ code: status }] } : undefined,
  onsetDateTime: onset,
  abatementDateTime: end,
});
const visit = (start?: string, id?: string): FHIREncounter => ({
  resourceType: "Encounter",
  id,
  type: [{ text: "Visit" }],
  period: start ? { start } : undefined,
});

function chartOf(
  { conditions, encounters, allergies, patient }: {
    conditions?: FHIRCondition[] | null;
    encounters?: FHIREncounter[] | null;
    allergies?: FHIRAllergyIntolerance[] | null;
    patient?: Partial<FHIRPatient>;
  } = {},
): Chart {
  const group = <T,>(resources: T[] | null | undefined) => ({
    ok: resources !== null,
    resources: resources ?? [],
    error: resources === null ? "FHIR 503" : undefined,
  });
  const bundle = <T,>(resources: T[] | null | undefined) => ({
    resourceType: "Bundle" as const,
    entry: (resources ?? []).map((resource) => ({ resource })),
  });
  const source: FHIRPatient = { resourceType: "Patient", id: "p-1", ...patient };
  const listed = conditions === null ? null : transformConditions(bundle(conditions));
  const recent = encounters === null ? null : transformEncounters(bundle(encounters));
  return buildChart({
    patient: source,
    conditions: group(conditions),
    encounters: group(encounters),
    allergies: group(allergies),
    intake: {
      patient: transformPatient(source, encounters === null ? null : encounters?.[0]),
      conditions: listed,
      allergies: interpretAllergies(allergies === null ? null : bundle(allergies)),
      recentEncounters: recent,
      chartContext: buildChartContext(listed, recent, encounters?.length ?? 0),
    },
  });
}

describe("dates", () => {
  it("shows the precision that was recorded, and no more", () => {
    expect(formatDate("1984")).toBe("1984");
    expect(formatDate("1984-06")).toBe("Jun 1984");
    expect(formatDate("1984-06-02")).toBe("Jun 2, 1984");
  });

  it("keeps the recorded calendar day in every time zone", () => {
    expect(formatDate("2019-12-31T23:30:00-05:00")).toBe("Dec 31, 2019");
    expect(yearOf("2019-12-31T23:30:00-05:00")).toBe(2019);
  });

  it("places a partial date in the middle of the period it names", () => {
    expect(datePosition("2001")).toBe(2001.5);
    expect(datePosition("2001-01-01")).toBe(2001);
    expect(datePosition("2001-07")).toBeCloseTo(2001.54, 2);
  });
});

describe("record fields", () => {
  it("name the source element each value was read from", () => {
    const chart = chartOf({
      conditions: [{ ...condition("", "active"), code: { coding: [{ code: "1" }, { display: "Sprain of ankle (disorder)" }] } }],
    });
    expect(fieldsOf(chart, "Condition", 0)[0]).toEqual({
      label: "Condition",
      value: "Sprain of ankle",
      paths: ["code.coding[1].display"],
    });
  });

  it("do not calculate an age without a birth date", () => {
    const [, age, birth] = fieldsOf(chartOf(), "Patient", 0);
    expect(age).toMatchObject({ value: "Not recorded", paths: [] });
    expect(birth).toMatchObject({ value: "Not recorded", paths: [] });
  });

  it("separate a missing onset from one recorded in another form", () => {
    expect(eventDate(condition("A"), "onset")).toBe("Not recorded");
    const byAge = { ...condition("B"), onsetAge: { value: 40 } } as FHIRCondition;
    delete byAge.onsetDateTime;
    expect(eventDate(byAge, "onset")).toMatch(/another form/);
  });
});

describe("open questions", () => {
  const titles = (chart: Chart) => openQuestions(chart).map((q) => q.title);

  it("never report a failed or empty request as a negative finding", () => {
    for (const chart of [chartOf(), chartOf({ conditions: null, encounters: null, allergies: null })]) {
      const text = JSON.stringify(openQuestions(chart));
      expect(text).toMatch(/status is unknown|status unknown/i);
      expect(text).not.toMatch(/no known/i);
      expect(titles(chart)).toContain("Active conditions");
    }
  });

  it("raise a condition without a recorded status", () => {
    expect(titles(chartOf({ conditions: [condition("Gout")] }))).toContain("Condition status");
    expect(titles(chartOf({ conditions: [condition("Gout", "active")] }))).not.toContain("Condition status");
  });
});

it("opens the inspector on an active condition with an orthopedic term first", () => {
  const conditions = [condition("Knee sprain", "resolved"), condition("Anemia", "active"), condition("Fracture of wrist", "active")];
  expect(defaultSelection(chartOf({ conditions }))).toEqual(record("Condition", 2));
  expect(defaultSelection(chartOf({ conditions: conditions.slice(0, 2) }))).toEqual(record("Condition", 1));
  expect(defaultSelection(chartOf({ encounters: [visit("2020-01-01")] }))).toEqual(record("Encounter", 0));
  expect(defaultSelection(chartOf())).toEqual({ kind: "allergies" });
});

describe("timeline", () => {
  const chart = chartOf({
    encounters: [visit("2004-05-01"), visit("2021-03-02"), visit("2021-01-01"), visit()],
    conditions: [
      condition("Active, old", "active", "1999-02-01"),
      condition("Resolved, old", "resolved", "2001-01-01", "2002-01-01"),
      condition("Resolved, recent", "resolved", "2018", "2019-05"),
      condition("No date", "active"),
    ],
  });
  const TEN: TimelineView = { ...DEFAULT_VIEW, range: 10 };
  const t = buildTimeline(chart, TEN)!;

  it("opens on every retrieved year", () => {
    expect(buildTimeline(chart, DEFAULT_VIEW)).toMatchObject({ from: 1999, to: 2021, showsAll: true });
  });

  it("covers documented dates only", () => {
    expect([t.first, t.last, t.from, t.to]).toEqual([1999, 2021, 2012, 2021]);
    expect(t.recordedYears).toEqual([1999, 2001, 2002, 2004, 2018, 2019, 2021]);
    expect(t.year).toBe(2021);
    expect(recordsIn(t, 2021).encounters).toEqual([0, 1]); // latest first
    expect(recordsIn(t, 2020)).toEqual({ encounters: [], onsets: [], ends: [] });
  });

  it("accounts for every condition: shown, outside the range or undated", () => {
    const rows = conditionRows(chart, t);
    expect(rows.active.map((r) => r.index)).toEqual([0]);
    expect(rows.other.map((r) => r.index)).toEqual([2]);
    expect(rows.undated.map((r) => r.index)).toEqual([3]);
    expect(rows.hidden).toBe(1);
  });

  it("does not infer an end for a condition without one", () => {
    expect(conditionRows(chart, t).active[0].end).toBeUndefined();
    expect(openBefore(chart, 2010)).toEqual([0]);
  });

  it("moves within the recorded years", () => {
    expect(goToYear(t, TEN, 1900)).toMatchObject({ year: 1999, end: 2008 });
    expect(goToYear(t, TEN, 2015)).toMatchObject({ year: 2015, end: null });
    expect(shiftRange(t, TEN, 1).end).toBe(2021);
    expect(shiftRange(t, TEN, -1).end).toBe(2016);
    expect(buildTimeline(chart, setRange(t, TEN, "all"))).toMatchObject({ from: 1999, to: 2021, showsAll: true });
  });

  it("has nothing to draw when every request failed", () => {
    expect(buildTimeline(chartOf({ conditions: null, encounters: null }), DEFAULT_VIEW)).toBeNull();
  });
});
