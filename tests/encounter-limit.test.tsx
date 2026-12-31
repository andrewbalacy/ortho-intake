import { afterEach, expect, it, vi } from "vitest";
import { fetchChart } from "@/lib/fhir/service";
import { renderHistory, renderOverview, section } from "./render";

// All records below are invented for these tests.
function stubServer(count: number, nextPage = false) {
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/Patient/")) return Response.json({ resourceType: "Patient", id: "synthetic-1" });
    if (path !== "/Encounter") return Response.json({ resourceType: "Bundle", entry: [] });
    return Response.json({
      resourceType: "Bundle",
      link: nextPage ? [{ relation: "next", url: "https://fhir.invalid/page2" }] : [],
      entry: Array.from({ length: count }, (_, i) => ({
        resource: { resourceType: "Encounter", period: { start: `${1960 + i}-01-01` } },
      })),
    });
  });
}

afterEach(() => vi.unstubAllGlobals());

async function render(count: number, nextPage?: boolean) {
  stubServer(count, nextPage);
  const full = await fetchChart("synthetic-1");
  const overview = renderOverview(full);
  return {
    full,
    overview,
    visit: section(overview, "statement-visit"),
    ask: section(overview, "statement-ask"),
    history: renderHistory(full),
  };
}

it("says so wherever encounters are shown when the request limit was reached", async () => {
  const { full, visit, ask, history } = await render(50);
  expect(full.encounters.limit).toBe(50);
  expect(ask).toContain("50 retrieved, limited to 50. Others may exist");
  for (const view of [visit, history]) expect(view).toContain("Others may exist, including later ones.");
});

it("also says so when the server offers another page", async () => {
  expect((await render(30, true)).ask).toContain("30 retrieved, limited to 50. Others may exist");
});

it("says nothing when every encounter was received", async () => {
  const { full, overview, history } = await render(49);
  expect(full.encounters.limit).toBeUndefined();
  for (const view of [overview, history]) expect(view).not.toContain("Others may exist");
});
