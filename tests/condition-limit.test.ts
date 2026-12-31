import { afterEach, expect, it, vi } from "vitest";
import { fetchChart, fetchPatientList } from "@/lib/fhir/service";

vi.mock("next/navigation", () => ({ notFound: () => {} }));
afterEach(() => vi.unstubAllGlobals());

it("requests conditions with the same limit wherever they are read", async () => {
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    if (url.pathname === "/Condition") requests.push(url.search);
    const patient = { resourceType: "Patient", id: "synthetic-1" };
    return Response.json(
      url.pathname === "/Patient/synthetic-1"
        ? patient
        : { resourceType: "Bundle", entry: url.pathname === "/Patient" ? [{ resource: patient }] : [] },
    );
  });

  await fetchChart("synthetic-1");
  await fetchPatientList();

  expect(requests).toEqual(Array(2).fill("?patient=synthetic-1&_count=50"));
});
