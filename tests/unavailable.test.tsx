import { afterEach, expect, it, vi } from "vitest";
import { fetchFullChart, fetchIntakeChart } from "@/lib/fhir/service";
import { renderExplorer, renderHistory, renderIntake, section } from "./render";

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
  const chart = await fetchIntakeChart("synthetic-1");
  const full = await fetchFullChart("synthetic-1");
  expect(full.intake).toEqual(chart.intake);
  const intake = renderIntake(chart);
  return {
    data: chart.intake,
    intake,
    conditions: section(intake, "conditions"),
    encounters: section(intake, "encounters"),
    sources: section(intake, "sources"),
    briefing: section(intake, "briefing"),
    history: renderHistory(full),
    explorer: renderExplorer(full),
  };
}

it("shows failed condition and encounter requests as unavailable, not as an empty chart", async () => {
  stubServer(503);
  const { data, conditions, encounters, sources, briefing, history, explorer } = await render();
  for (const card of [conditions, encounters]) {
    expect(card).toContain("unavailable");
    expect(card).toContain("Try again");
    expect(card).not.toContain("on file");
  }
  expect(sources.match(/Request failed/g)).toHaveLength(3);
  expect(sources).not.toContain("0 retrieved");
  expect(data.patient.reasonForVisit).toBe("Unavailable");
  expect(briefing).toContain("active conditions are unknown");
  expect(history).toContain("Record history is unavailable");
  expect(history).not.toContain("No dated records");
  expect(explorer.match(/<span>Failed<\/span>/g)).toHaveLength(3);
});

it("still shows an empty chart as empty", async () => {
  stubServer(200);
  const { conditions, encounters, sources, history } = await render();
  expect(conditions).toContain("No active conditions on file");
  expect(encounters).toContain("No encounters on file");
  expect(sources.match(/0 retrieved/g)).toHaveLength(3);
  expect(history).toContain("No dated records");
  for (const text of [conditions, encounters, sources]) expect(text).not.toMatch(/failed|unavailable/i);
});

it("does not present a missing birth date as an age", async () => {
  stubServer(200);
  const bar = section((await render()).intake, "patient-bar");
  expect(bar).toContain("Age not recorded");
  expect(bar).toContain("Born not recorded");
  expect(bar).not.toMatch(/0 years/);
});
