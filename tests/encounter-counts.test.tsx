import { afterEach, expect, it, vi } from "vitest";
import { fetchChart } from "@/lib/fhir/service";
import { renderIntake, section } from "./render";

// All records below are invented for these tests.
function stubServer(encounterCount: number) {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/Patient/")) return Response.json({ resourceType: "Patient", id: "synthetic-1" });
    const entry =
      path === "/Encounter"
        ? Array.from({ length: encounterCount }, (_, i) => ({
            resource: { resourceType: "Encounter", period: { start: `${2000 + i}-01-01` } },
          }))
        : [];
    return Response.json({ resourceType: "Bundle", entry });
  });
}

afterEach(() => vi.unstubAllGlobals());

const render = async (count: number) => {
  stubServer(count);
  return renderIntake(await fetchChart("synthetic-1"));
};

it("counts every retrieved encounter, not only the five listed", async () => {
  const html = await render(12);
  expect(section(html, "briefing")).toContain("11 other encounters retrieved.");
  expect(section(html, "encounters")).toContain("5 of 12 retrieved");
  expect(section(html, "sources")).toContain("Encounter 12 retrieved");
});

it("counts short histories exactly", async () => {
  expect(section(await render(2), "briefing")).toContain("1 other encounter retrieved.");
  expect(section(await render(1), "briefing")).not.toContain("other encounter");
});
