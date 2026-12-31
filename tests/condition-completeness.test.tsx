import { afterEach, describe, expect, it, vi } from "vitest";
import { retrievalStatus } from "@/components/chart/RetrievalChip";
import { buildChart } from "@/lib/chart/chart";
import { fetchChart } from "@/lib/fhir/service";
import { renderExplorer, renderHistory, renderOverview, section, textOf } from "./render";

// All records below are invented for these tests.
interface Response {
  count: number;
  total?: number | null;
  nextPage?: boolean;
  serverMessage?: boolean;
  undated?: boolean;
}

function stubConditions({ count, total, nextPage, serverMessage, undated }: Response) {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/Patient/"))
      return Response.json({ resourceType: "Patient", id: "synthetic-1" });
    if (path !== "/Condition") return Response.json({ resourceType: "Bundle", entry: [] });
    const conditions = Array.from({ length: count }, (_, i) => ({
      resource: {
        resourceType: "Condition",
        id: `condition-${i}`,
        code: { text: `Finding ${i}` },
        clinicalStatus: { coding: [{ code: "active" }] },
        onsetDateTime: undated ? undefined : `${1960 + i}-01-01`,
      },
    }));
    return Response.json({
      resourceType: "Bundle",
      total,
      link: nextPage ? [{ relation: "next", url: "https://fhir.invalid/page2" }] : [],
      entry: serverMessage
        ? [...conditions, { resource: { resourceType: "OperationOutcome" } }]
        : conditions,
    });
  });
}

afterEach(() => vi.unstubAllGlobals());

async function render(response: Response) {
  stubConditions(response);
  const data = await fetchChart("synthetic-1");
  const overview = renderOverview(data);
  return {
    data,
    findings: section(overview, "statement-ortho"),
    ask: section(overview, "statement-ask"),
    overview: textOf(overview),
    history: textOf(renderHistory(data)),
    explorer: textOf(renderExplorer(data)),
  };
}

const NOTICE = /incomplete|others exist|Others may exist/;

describe("a complete condition list", () => {
  it.each([
    ["a short page", { count: 3 }],
    ["a short page with a matching total", { count: 3, total: 3 }],
    ["a full page with a matching total", { count: 50, total: 50 }],
    ["an empty result", { count: 0, total: 0 }],
  ])("gets no notice: %s", async (_, response) => {
    const { data, overview, history } = await render(response);
    expect(data.conditions.gap).toBeUndefined();
    for (const view of [overview, history]) expect(view).not.toMatch(NOTICE);
  });

  it("is still not presented as the whole history", async () => {
    const { findings, history } = await render({ count: 3, total: 3 });
    expect(findings).toContain("Checked the names of 3 retrieved conditions. This does not rule one out.");
    expect(history).toContain("An empty year means no retrieved records, not that no care took place.");
  });
});

describe("a condition list the server says is cut off", () => {
  it("states the total when the server gave one", async () => {
    const { data, findings, ask, overview, history } = await render({ count: 50, total: 73 });
    expect(data.conditions.gap).toEqual({ certain: true, total: 73 });
    for (const view of [findings, history])
      expect(view).toContain(
        "50 of 73 conditions retrieved. The server reports more, so this list is incomplete.",
      );
    expect(ask).toContain("Condition list Incomplete. The server holds conditions not shown here");
    expect(overview).toContain("50 conditions (incomplete)");
    expect(overview).not.toContain("may be incomplete");
  });

  it("does not invent a total when there is only another page", async () => {
    const { data, findings } = await render({ count: 30, nextPage: true });
    expect(data.conditions.gap).toEqual({ certain: true });
    expect(findings).toContain(
      "30 conditions retrieved. The server offers another page, so this list is incomplete.",
    );
  });

  it("says so even when nothing arrived", async () => {
    const { data, findings, history } = await render({ count: 0, total: 4 });
    for (const view of [findings, history]) expect(view).toContain("0 of 4 conditions retrieved.");
    expect(retrievalStatus(buildChart(data), "Condition")).toEqual({
      kind: "unknown",
      text: "0 retrieved, incomplete",
    });
  });

  it("says so in Patient History even when no condition has a date", async () => {
    const { history } = await render({ count: 2, total: 9, undated: true });
    expect(history).toContain("No dated records");
    expect(history).toContain("2 of 9 conditions retrieved.");
  });
});

describe("a condition list that may be cut off", () => {
  it("does not claim that more exist when a full page came without a total", async () => {
    const { data, findings, ask, overview, history } = await render({ count: 50 });
    expect(data.conditions.gap).toEqual({ certain: false, because: "full-page" });
    for (const view of [findings, history])
      expect(view).toContain("did not say whether others exist, so this list may be incomplete.");
    expect(ask).toContain("Condition list May be incomplete. Others may exist");
    expect(overview).toContain("50 conditions (may be incomplete)");
    expect(overview).not.toContain("is incomplete");
  });

  it.each([0, 10])("does not trust a total of %i when 50 arrived", async (total) => {
    const { data, findings, history } = await render({ count: 50, total });
    expect(data.conditions.gap).toEqual({ certain: false, because: "total-mismatch", total });
    for (const view of [findings, history])
      expect(view).toContain(
        `50 conditions retrieved, but the server reported a total of ${total}. The two disagree, so this list may be incomplete.`,
      );
  });

  it("treats a null total as no total", async () => {
    const { data } = await render({ count: 50, total: null });
    expect(data.conditions.gap).toEqual({ certain: false, because: "full-page" });
  });

  it("does not count a server message as a condition", async () => {
    const { data, findings } = await render({ count: 2, serverMessage: true });
    expect(data.conditions.gap).toEqual({ certain: false, because: "server-message" });
    expect(data.conditions.resources).toHaveLength(2);
    expect(findings).toContain("2 conditions retrieved. The response also held something other");
  });
});

it("keeps a failed request apart from an incomplete list", async () => {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/Patient/"))
      return Response.json({ resourceType: "Patient", id: "synthetic-1" });
    if (path === "/Condition") return new Response("down", { status: 503 });
    return Response.json({ resourceType: "Bundle", entry: [] });
  });
  const data = await fetchChart("synthetic-1");
  expect(data.conditions.gap).toBeUndefined();
  const overview = textOf(renderOverview(data));
  expect(overview).toContain("Conditions unavailable");
  expect(overview).not.toMatch(NOTICE);
});
