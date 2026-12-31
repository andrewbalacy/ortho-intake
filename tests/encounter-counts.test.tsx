import { afterEach, expect, it, vi } from "vitest";
import { fetchChart } from "@/lib/fhir/service";
import { renderOverview, textOf } from "./render";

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
  return renderOverview(await fetchChart("synthetic-1"));
};

it("counts every retrieved encounter, not only those listed", async () => {
  const text = textOf(await render(12));
  expect(text).toContain("12 encounters");
  expect(text).toContain("Earlier encounters 11");
});

it("counts short histories exactly", async () => {
  expect(textOf(await render(2))).toContain("Earlier encounters 1");
  const one = textOf(await render(1));
  expect(one).toContain("1 encounter,");
  expect(one).toContain("Earlier encounters 0");
});
