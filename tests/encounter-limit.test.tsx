import { afterEach, describe, expect, it, vi } from "vitest";
import { buildChart } from "@/lib/chart/chart";
import { dataSummary } from "@/components/overview/parts";
import { fetchChart } from "@/lib/fhir/service";
import { renderHistory, renderOverview, section, textOf } from "./render";

// All records below are invented for these tests.
interface Response {
  count: number;
  total?: number | null;
  nextPage?: boolean;
  message?: boolean; // the server adds a note about the search to the records
  dated?: boolean;
}

function stubServer({ count, total, nextPage, message, dated = true }: Response) {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/Patient/")) return Response.json({ resourceType: "Patient", id: "synthetic-1" });
    if (path !== "/Encounter") return Response.json({ resourceType: "Bundle", entry: [] });
    const encounters = Array.from({ length: count }, (_, i) => ({
      resource: {
        resourceType: "Encounter",
        period: dated ? { start: `${1960 + i}-01-01` } : undefined,
      },
    }));
    return Response.json({
      resourceType: "Bundle",
      total,
      link: nextPage ? [{ relation: "next", url: "https://fhir.invalid/page2" }] : [],
      entry: message
        ? [...encounters, { resource: { resourceType: "OperationOutcome" } }]
        : encounters,
    });
  });
}

afterEach(() => vi.unstubAllGlobals());

async function render(response: Response) {
  stubServer(response);
  const data = await fetchChart("synthetic-1");
  const overview = renderOverview(data);
  return {
    data,
    overview: textOf(overview),
    visit: section(overview, "statement-visit"),
    ask: section(overview, "statement-ask"),
    history: textOf(renderHistory(data)),
    summary: dataSummary(buildChart(data)).title,
  };
}

const LATER = "A missing encounter may be later than those shown.";

describe("an encounter list the server says is incomplete", () => {
  // The case that used to pass in silence: a short page with a larger total.
  it("is reported when the total is above what arrived on a short page", async () => {
    const { data, overview, visit, ask, history, summary } = await render({ count: 20, total: 63 });
    expect(data.encounters.gap).toEqual({ certain: true, total: 63 });
    for (const view of [visit, history]) {
      expect(view).toContain("20 of 63 encounters retrieved. The server reports more, so this list is incomplete.");
      expect(view).toContain(LATER);
    }
    expect(ask).toContain("Encounter history Incomplete. The server holds encounters not shown here");
    expect(overview).toContain("20 encounters, 0 conditions Encounter list incomplete");
    expect(summary).toBe("4 requests worked, encounters incomplete");
  });

  it("is reported when the server offers another page", async () => {
    const { visit } = await render({ count: 30, nextPage: true });
    expect(visit).toContain("30 encounters retrieved. The server offers another page, so this list is incomplete.");
  });

  it("is reported when no encounter arrived at all", async () => {
    const { visit, history } = await render({ count: 0, total: 4 });
    expect(visit).toContain("No dated encounter on file");
    for (const view of [visit, history]) expect(view).toContain("0 of 4 encounters retrieved.");
  });

  it("is reported when no retrieved encounter has a date", async () => {
    const { visit, history } = await render({ count: 2, total: 4, dated: false });
    for (const view of [visit, history]) expect(view).toContain("2 of 4 encounters retrieved.");
  });
});

describe("an encounter list that may be incomplete", () => {
  it.each([undefined, null])("is a full page with total %s", async (total) => {
    const { visit, ask, history } = await render({ count: 50, total });
    for (const view of [visit, history]) {
      expect(view).toContain("did not say whether others exist, so this list may be incomplete.");
      expect(view).toContain(LATER);
      expect(view).not.toContain("is incomplete");
    }
    expect(ask).toContain("Encounter history May be incomplete. Others may exist");
  });

  it("is one that contradicts its own total", async () => {
    const { visit } = await render({ count: 3, total: 2 });
    expect(visit).toContain("The two disagree, so this list may be incomplete.");
  });
});

it("never counts a server message as an encounter", async () => {
  const { data, overview, visit } = await render({ count: 3, message: true });
  expect(data.encounters.resources).toHaveLength(3);
  expect(overview).toContain("3 encounters, 0 conditions Encounter list may be incomplete");
  expect(overview).toContain("Earlier encounters 2");
  expect(JSON.stringify(data.intake.chartContext)).toContain("2 other encounters retrieved.");
  expect(visit).toContain("The response also held something other than encounter records");
});

it.each([
  ["a short page without a total", { count: 49 }],
  ["a short page with a matching total", { count: 12, total: 12 }],
  // The false alarm: a full page that is the whole list.
  ["exactly 50 of 50", { count: 50, total: 50 }],
])("says nothing for %s", async (_, response) => {
  const { data, overview, history, summary } = await render(response);
  expect(data.encounters.gap).toBeUndefined();
  for (const view of [overview, history]) expect(view).not.toMatch(/incomplete|Others may exist/);
  expect(summary).not.toContain("encounters");
});
