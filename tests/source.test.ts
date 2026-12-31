import { afterEach, describe, expect, it, vi } from "vitest";
import { ageText } from "@/lib/fhir/age";
import { fetchChart, fetchPatientList } from "@/lib/fhir/service";
import { sandbox, type FhirSource } from "@/lib/fhir/source";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const patient = { resourceType: "Patient", id: "p-1", birthDate: "1959-12-30" };

// A source that only answers for its own patient, and records what it was asked.
function invented(asOf?: string) {
  const asked: string[] = [];
  const source: FhirSource = {
    ...sandbox,
    owns: (id) => id === "p-1",
    defaultPatientId: () => "p-1",
    listSize: 24,
    asOf,
    fetch: async <T>(path: string) => {
      asked.push(path);
      const entry = path.startsWith("/Patient?") ? [{ resource: patient }] : [];
      return (path === "/Patient/p-1" ? patient : { resourceType: "Bundle", entry }) as T;
    },
  };
  return { source, asked };
}

describe("reading from a source", () => {
  it("asks only the source it was given, never the sandbox", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const { source, asked } = invented();
    await fetchChart(undefined, source);
    await fetchPatientList(source);
    expect(asked).toHaveLength(6);
    expect(asked).toContain("/Patient?_count=24&_sort=_id");
    expect(network).not.toHaveBeenCalled();
  });

  it("does not fall back to the sandbox when the source fails", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const { source } = invented();
    source.fetch = () => Promise.reject(new Error("broken"));
    await expect(fetchChart("p-1", source)).rejects.toThrow("broken");
    await expect(fetchPatientList(source)).rejects.toThrow("broken");
    expect(network).not.toHaveBeenCalled();
  });

  it.each(["sim-k4", "SIM-k4"])("never sends the simulation ID %s to the sandbox", async (id) => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    await expect(fetchChart(id)).rejects.toThrow("not found");
    vi.stubEnv("FHIR_PATIENT_ID", id);
    await expect(fetchChart()).rejects.toThrow("not found");
    expect(network).not.toHaveBeenCalled();
  });

  it("counts ages to the source's own date, whatever today is", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2040-06-01"));
    const age = async (asOf: string) => {
      const { source } = invented(asOf);
      const { patients } = await fetchPatientList(source);
      const { intake } = await fetchChart("p-1", source);
      expect(patients[0].age).toEqual(intake.patient.age);
      return ageText(intake.patient.age!);
    };
    expect(await age("2026-12-29")).toBe("66");
    expect(await age("2026-12-30")).toBe("67");
  });
});
