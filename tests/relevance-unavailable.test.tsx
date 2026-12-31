import { afterEach, expect, it, vi } from "vitest";
import "./render"; // stands in for the router, so it comes first
import { renderToStaticMarkup } from "react-dom/server";
import PatientList from "@/components/layout/PatientList";
import { fetchPatientList } from "@/lib/fhir/service";

// Three invented patients: an orthopedic term, no term, and a failed condition request.
const PATIENTS = ["knee", "none", "failed"];

afterEach(() => vi.unstubAllGlobals());

it("says when a patient's conditions could not be checked for orthopedic terms", async () => {
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    if (url.pathname === "/Patient") {
      return Response.json({
        resourceType: "Bundle",
        entry: PATIENTS.map((id) => ({
          resource: { resourceType: "Patient", id, name: [{ family: id }] },
        })),
      });
    }
    const id = url.searchParams.get("patient");
    if (id === "failed") return new Response("down", { status: 503 });
    const text = id === "knee" ? "Osteoarthritis of knee" : "Anemia";
    return Response.json({
      resourceType: "Bundle",
      entry: [{ resource: { resourceType: "Condition", code: { text } } }],
    });
  });

  const { patients } = await fetchPatientList();
  expect(patients.find((p) => p.id === "none")?.relevanceScore).toBe(0);
  expect(patients.find((p) => p.id === "failed")?.relevanceScore).toBeNull();
  expect(patients[0].id).toBe("knee");

  const rows = renderToStaticMarkup(<PatientList patients={patients} />).split("<li>").slice(1);
  const rowOf = (id: string) => rows.find((row) => row.includes(`patient=${id}`));
  expect(rowOf("knee")).toContain("Orthopedic term");
  expect(rowOf("none")).not.toMatch(/Orthopedic term|unknown/);
  expect(rowOf("failed")).toContain("Conditions unknown");
});
