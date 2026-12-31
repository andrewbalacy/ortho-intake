import { afterEach, describe, expect, it, vi } from "vitest";
import { buildChart } from "@/lib/chart/chart";
import { fieldsOf } from "@/lib/chart/resources";
import { interpretAllergies } from "@/lib/fhir/allergies";
import { fetchChart } from "@/lib/fhir/service";
import type { FHIRAllergyIntolerance, FHIRBundle } from "@/lib/fhir/types";
import { renderExplorer, renderHistory, renderOverview, section, textOf } from "./render";

// All records below are invented for these tests.
const record = (text: string, code?: string) => ({
  resourceType: "AllergyIntolerance",
  clinicalStatus: { coding: [{ code: "active" }] },
  code: { text, coding: code ? [{ code }] : undefined },
});
const NONE_KNOWN = record("No known allergy", "716186003");
const NO_DRUG = record("No known drug allergy", "409137002");
const MESSAGE = { resourceType: "OperationOutcome" };
const NEXT = [{ relation: "next", url: "https://fhir.invalid/page2" }];

const response = (resources: object[], rest: object = {}) => ({
  resourceType: "Bundle",
  entry: resources.map((resource) => ({ resource })),
  ...rest,
});

async function load(allergies: object, status = 200) {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/Patient/"))
      return Response.json({ resourceType: "Patient", id: "synthetic-1" });
    return path === "/AllergyIntolerance"
      ? Response.json(allergies, { status })
      : Response.json(response([]));
  });
  const data = await fetchChart("synthetic-1");
  const overview = renderOverview(data);
  return {
    data,
    chart: buildChart(data),
    overview: textOf(overview),
    ask: section(overview, "statement-ask"),
    bars: [overview, renderHistory(data), renderExplorer(data)].map((v) => section(v, "patient-bar")),
  };
}

afterEach(() => vi.unstubAllGlobals());

const full = (first: object) => [first, ...Array.from({ length: 49 }, () => first)];

const INCOMPLETE: Array<[string, (first: object) => object]> = [
  ["a larger total", (r) => response([r], { total: 9 })],
  ["another page", (r) => response([r], { link: NEXT })],
  ["another page and a matching total", (r) => response([r], { link: NEXT, total: 1 })],
];
const UNCERTAIN: Array<[string, (first: object) => object]> = [
  ["a total below what arrived", (r) => response([r], { total: 0 })],
  ["a server message", (r) => response([r, MESSAGE])],
  ["a full page without a total", (r) => response(full(r))],
  ["a full page with a null total", (r) => response(full(r), { total: null })],
];

describe.each([
  ["no known allergies", NONE_KNOWN],
  ["no known drug allergy", NO_DRUG],
])("a record of %s", (_, statement) => {
  it.each([...INCOMPLETE, ...UNCERTAIN])("is not repeated as the status after %s", async (_, make) => {
    const { overview, bars, ask, data } = await load(make(statement));
    expect(data.intake.allergies.status).toBe("unavailable");
    for (const view of [overview, ask, ...bars]) expect(view).not.toMatch(/no known|none are known/i);
    for (const bar of bars) expect(bar).toContain("Allergy status unknown");
  });
});

describe("a denial in free text", () => {
  const TEXTS = [
    "No known allergies.",
    "No known food and drug allergies",
    "No known allergies to medications",
    "No known drug allergies (NKDA)",
    "No allergies",
    "NKA, verified",
    "None",
    "Patient denies allergies",
    "Allergies: none known",
    "Patient reports no allergies",
    "Denied allergies",
    "Not allergic to anything",
    "Without known allergies",
    "N.K.A.",
    "No known allergies per patient",
    "No known allergies - reviewed",
  ];

  it.each(TEXTS)("is not repeated as the status when the list has a gap: %s", async (text) => {
    for (const [, make] of [INCOMPLETE[0], UNCERTAIN[0]]) {
      const { bars } = await load(make(record(text)));
      for (const bar of bars) expect(bar).not.toContain(text);
      for (const bar of bars) expect(bar).toContain("Allergy status unknown");
    }
  });

  it("is not assumed when the coding names a substance", () => {
    const code = { text: "None recorded", coding: [{ display: "Penicillin" }] };
    const bundle = response([{ ...record(""), code }], { total: 9 });
    expect(interpretAllergies(bundle as FHIRBundle<FHIRAllergyIntolerance>).status).toBe("documented");
  });

  it("never hides an allergen", async () => {
    for (const text of [
      "No known allergies except penicillin",
      "Nortriptyline",
      "Nonoxynol-9",
      "Penicillin, no known reaction",
      "Penicillin allergy, no other known allergies",
      "Penicillin (family denies)",
      "Latex, no documented severity",
      "No. 5 yellow dye",
      "Без орехов",
      "No drug allergies. Has food allergies",
      "No food allergies; allergic to medications",
      "Food allergy, not confirmed",
      "Drug allergy - not verified",
      "Patient has allergies, not documented",
      "Allergic to all medicines, none recorded",
      "Not verified",
    ]) {
      const { bars } = await load(response([record(text)], { total: 9 }));
      for (const bar of bars) expect(bar).toContain(text);
    }
    const { bars } = await load(response([record("No allergies"), record("Penicillin")], { total: 9 }));
    for (const bar of bars) {
      expect(bar).toContain("Penicillin");
      expect(bar).not.toContain("No allergies");
    }
  });
});

describe("the wording", () => {
  it.each(INCOMPLETE)("says the list is incomplete after %s", async (_, make) => {
    const { bars, ask } = await load(make(NONE_KNOWN));
    for (const bar of bars) expect(bar).toContain("The allergy list is incomplete");
    expect(ask).toContain("Not fully loaded, status unknown");
  });

  it.each(UNCERTAIN)("says only that it may be incomplete after %s", async (_, make) => {
    const { bars, ask } = await load(make(NONE_KNOWN));
    for (const bar of bars) {
      expect(bar).toContain("The allergy list may be incomplete");
      expect(bar).not.toContain("is incomplete");
    }
    expect(ask).toContain("The list may be incomplete, status unknown");
  });

  it("keeps a failed request apart from an incomplete list", async () => {
    const { bars } = await load({}, 503);
    for (const bar of bars) {
      expect(bar).toContain("Allergy records unavailable");
      expect(bar).not.toMatch(/incomplete|no known/i);
    }
  });
});

it.each([
  ["no total", {}],
  ["a matching total", { total: 1 }],
])("still reports no known allergies from a complete list with %s", async (_, rest) => {
  const { bars } = await load(response([NONE_KNOWN], rest));
  for (const bar of bars) expect(bar).toContain("No known allergies");
});

it("accepts a full page when the total matches", () => {
  const bundle = response(full(NONE_KNOWN), { total: 50 }) as FHIRBundle<FHIRAllergyIntolerance>;
  expect(interpretAllergies(bundle).status).toBe("none-known");
});

it("does not call an empty but incomplete list an absence of information", async () => {
  const { bars } = await load(response([], { total: 5 }));
  for (const bar of bars) {
    expect(bar).toContain("Allergy status unknown");
    expect(bar).toContain("The allergy list is incomplete");
    expect(bar).not.toContain("No allergy information in chart");
  }
});

it.each([...INCOMPLETE, ...UNCERTAIN])("still names a documented allergy after %s", async (_, make) => {
  const { bars } = await load(make(record("Penicillin")));
  for (const bar of bars) {
    expect(bar).toContain("Penicillin");
    expect(bar).toContain("The list may be incomplete");
  }
});

it("reports the gap in data status and does not count a server message as an allergy", async () => {
  const { chart, data, overview } = await load(response([NONE_KNOWN, MESSAGE]));
  expect(data.allergies.resources).toHaveLength(1);
  expect(chart.gaps.AllergyIntolerance).toEqual({ certain: false, because: "server-message" });
  expect(overview).toContain("Data status Has gaps");
});

it("does not say that a withheld statement is listed in the overview", async () => {
  const listed = async (rest: object) => {
    const { chart } = await load(response([NONE_KNOWN], rest));
    return fieldsOf(chart, "AllergyIntolerance", 0).find((f) => f.label === "Listed in overview");
  };
  expect(await listed({ total: 9 })).toMatchObject({ value: "No", note: "other records may be missing" });
  expect(await listed({ total: 1 })).toMatchObject({ value: "Yes" });
});
