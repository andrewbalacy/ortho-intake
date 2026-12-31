import { afterEach, expect, it, vi } from "vitest";
import { fetchChart } from "@/lib/fhir/service";
import { renderExplorer, renderHistory, renderOverview, section, textOf } from "./render";

// Runs the real service against a stubbed FHIR server whose clinical requests return `status`.
function stubServer(status: 200 | 503) {
  vi.stubGlobal("fetch", async (input: string) => {
    if (new URL(input).pathname.startsWith("/Patient/")) {
      return Response.json({ resourceType: "Patient", id: "synthetic-1", name: [{ family: "Test" }] });
    }
    return Response.json({ resourceType: "Bundle", entry: [] }, { status });
  });
}

afterEach(() => vi.unstubAllGlobals());

async function render() {
  const chart = await fetchChart("synthetic-1");
  const overview = renderOverview(chart);
  return {
    data: chart.intake,
    overview,
    text: textOf(overview),
    findings: section(overview, "statement-ortho"),
    visit: section(overview, "statement-visit"),
    history: renderHistory(chart),
    explorer: renderExplorer(chart),
  };
}

it("shows failed condition and encounter requests as unavailable, not as an empty chart", async () => {
  stubServer(503);
  const { data, text, findings, visit, history, explorer } = await render();
  for (const part of [findings, visit]) {
    expect(part).toContain("unavailable");
    expect(part).toContain("Try again");
    expect(part).not.toContain("on file");
  }
  expect(findings).toContain("orthopedic findings are unknown");
  for (const drawer of ["Other active conditions", "Historical conditions", "Earlier encounters"]) {
    expect(text).toContain(`${drawer} Failed`);
  }
  expect(text).toContain("Data status 3 of 4 requests failed");
  expect(data.patient.reasonForVisit).toBe("Unavailable");
  expect(history).toContain("Record history is unavailable");
  expect(history).not.toContain("No dated records");
  expect(explorer.match(/<span>Failed<\/span>/g)).toHaveLength(3);
});

it("still shows an empty chart as empty", async () => {
  stubServer(200);
  const { text, findings, visit, history } = await render();
  expect(findings).toContain("No orthopedic terms found");
  expect(findings).toContain("returned no condition records");
  expect(visit).toContain("No dated encounter on file");
  expect(text).toContain("Data status Has gaps");
  expect(text).not.toMatch(/failed|unavailable/i);
  expect(history).toContain("No dated records");
});

it("does not present a missing birth date as an age", async () => {
  stubServer(200);
  const bar = section((await render()).overview, "patient-bar");
  expect(bar).toContain("Age not recorded");
  expect(bar).toContain("Born not recorded");
  expect(bar).not.toMatch(/0 years/);
});
