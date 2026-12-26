import { afterEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ConditionsCard from "@/components/patient/ConditionsCard";
import RecentEncountersCard from "@/components/patient/RecentEncountersCard";
import SummaryCards from "@/components/dashboard/SummaryCards";
import { fetchExplorerData, fetchIntakeData } from "@/lib/fhir/service";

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
  const intake = await fetchIntakeData("synthetic-1");
  expect((await fetchExplorerData("synthetic-1")).intake).toEqual(intake);
  return {
    intake,
    conditions: renderToStaticMarkup(<ConditionsCard conditions={intake.conditions} />),
    encounters: renderToStaticMarkup(<RecentEncountersCard encounters={intake.recentEncounters} />),
    summary: renderToStaticMarkup(
      <SummaryCards
        appointmentType={intake.patient.appointmentType}
        conditions={intake.conditions}
        encounters={intake.recentEncounters}
        allergies={intake.allergies}
      />,
    ),
  };
}

it("shows failed condition and encounter requests as unavailable, not as an empty chart", async () => {
  stubServer(503);
  const { intake, conditions, encounters, summary } = await render();
  for (const card of [conditions, encounters]) {
    expect(card).toContain("Unavailable");
    expect(card).not.toContain("on file");
  }
  expect(summary).not.toMatch(/>0</);
  expect(intake.patient.reasonForVisit).toBe("Unavailable");
  expect(intake.chartContext.join(" ")).toContain("active conditions unknown");
});

it("still shows an empty chart as empty", async () => {
  stubServer(200);
  const { conditions, encounters, summary } = await render();
  expect(conditions).toContain("No conditions on file");
  expect(encounters).toContain("No encounters on file");
  expect(summary).toMatch(/>0</);
});
