import { afterEach, describe, expect, it, vi } from "vitest";
import { ageText } from "@/lib/fhir/age";
import { fetchChart, fetchPatientList } from "@/lib/fhir/service";
import { sandbox, type FhirSource } from "@/lib/fhir/source";
import { simulation } from "@/lib/simulation/source";
import { renderHistory, renderOverview, textOf } from "./render";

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
    await expect(fetchChart(id)).rejects.toThrow("404");
    vi.stubEnv("FHIR_PATIENT_ID", id);
    await expect(fetchChart()).rejects.toThrow("404");
    expect(network).not.toHaveBeenCalled();
  });

  it("opens nobody when the address names two patients", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    for (const source of [sandbox, simulation])
      await expect(fetchChart(["p-1", "sim-k4"], source)).rejects.toThrow("404");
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

// The same faults, in answers from either source. The sandbox gets the simulated chart too,
// over a stubbed network, so both have the same records to lose.
const answers: Record<string, (path: string) => Promise<unknown>> = {
  simulation: (path) => simulation.fetch(path),
  sandbox: (path) => sandbox.fetch(path),
};

describe.each(Object.keys(answers))("a faulty answer from the %s", (name) => {
  const LISTS = ["Condition", "AllergyIntolerance", "Encounter"];
  type Bundle = { entry: unknown[]; total?: number };

  async function chart(type: string, fault: (bundle: Bundle) => unknown) {
    vi.stubGlobal("fetch", async (input: string) => {
      const { pathname, search } = new URL(input);
      return Response.json(await simulation.fetch(pathname + search));
    });
    const base = name === "sandbox" ? sandbox : simulation;
    const source: FhirSource = {
      ...base,
      owns: () => true,
      fetch: async <T>(path: string) => {
        const answer = await answers[name](path);
        return (path.startsWith(`/${type}?`) ? fault(answer as Bundle) : answer) as T;
      },
    };
    const data = await fetchChart("sim-k4", source);
    const lists = {
      Condition: data.conditions,
      AllergyIntolerance: data.allergies,
      Encounter: data.encounters,
    };
    const text = textOf(renderOverview(data)) + textOf(renderHistory(data));
    return { data, lists, text };
  }

  it.each(LISTS)("reports a failed %s request as unavailable, and keeps the rest", async (type) => {
    const { lists, text } = await chart(type, () => {
      throw new Error("503");
    });
    for (const [key, list] of Object.entries(lists)) {
      expect(list.ok).toBe(key !== type);
      if (key !== type) expect(list.resources.length).toBeGreaterThan(0);
    }
    expect(text).toContain("unavailable");
    expect(text).not.toContain("No known allergies");
  });

  it.each(LISTS)("never reads an empty %s list as a negative finding", async (type) => {
    const { lists, text } = await chart(type, (b) => ({ ...b, entry: [], total: 0 }));
    expect(lists[type as keyof typeof lists]).toMatchObject({ ok: true, resources: [] });
    expect(text).not.toContain("No known allergies");
    expect(text).not.toContain("unavailable");
  });

  it.each(LISTS)("says that a %s list is cut off", async (type) => {
    const { lists, text } = await chart(type, (b) => ({ ...b, total: 400 }));
    expect(lists[type as keyof typeof lists].gap).toBeDefined();
    expect(text).toMatch(/incomplete|not all|more|400/i);
    expect(text).not.toContain("No known allergies");
  });

  it.each(LISTS)("does not count a server message in a %s list as a record", async (type) => {
    const message = { resource: { resourceType: "OperationOutcome", issue: [] } };
    const whole = await chart(type, (b) => b);
    const { lists } = await chart(type, (b) => ({ ...b, entry: [...b.entry, message] }));
    const key = type as keyof typeof lists;
    expect(lists[key].resources).toHaveLength(whole.lists[key].resources.length);
  });

  it.each(LISTS)("survives a %s answer that is not a list", async (type) => {
    const { lists, text } = await chart(type, () => ({ resourceType: "OperationOutcome" }));
    expect(lists[type as keyof typeof lists].resources).toEqual([]);
    expect(text).not.toContain("No known allergies");
  });
});
