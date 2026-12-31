import { readdirSync, readFileSync } from "node:fs";
import { indexStructureDefinitionBundle, validateResource } from "@medplum/core";
import { readJson } from "@medplum/definitions";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { hasSpecialtyTerm } from "@/lib/relevance";
import { ageText } from "@/lib/fhir/age";
import { fetchChart, fetchPatientList } from "@/lib/fhir/service";
import type { FHIRPatient } from "@/lib/fhir/types";
import { simulation } from "@/lib/simulation/source";
import { SIMULATED_TODAY } from "@/lib/simulation/today";
import { KINDS, STATES, visitProblems, type Visit } from "@/lib/simulation/visit";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));

const ROOT = "data/simulation/v1";
const read = (path: string) => JSON.parse(readFileSync(`${ROOT}/${path}`, "utf8"));

interface Case {
  id: string;
  patientId: string;
  chart: string;
  visit: string;
  inventory: Record<string, number>;
  expected: {
    name: string;
    age: string; // two ages when the birth date is incomplete
    allergies: string;
    conditions: string[];
    orthopedic: string[];
    encounters: number;
    allergyConflict?: true;
  };
}
type Resource = { resourceType: string; id: string; [key: string]: unknown };

const manifest = read("manifest.json");
const cases: Case[] = manifest.cases;
const resourcesOf = (c: Case): Resource[] =>
  read(c.chart).entry.map((e: { resource: Resource }) => e.resource);

// Every value stored under a key, at any depth.
function valuesOf(node: unknown, key: string): unknown[] {
  if (typeof node !== "object" || node === null) return [];
  return Object.entries(node).flatMap(([k, v]) => [...(k === key ? [v] : []), ...valuesOf(v, key)]);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("lists every file once, and nothing else", () => {
  for (const kind of ["chart", "visit"] as const)
    expect(cases.map((c) => c[kind]).sort()).toEqual(
      readdirSync(`${ROOT}/${kind}s`).map((f) => `${kind}s/${f}`).sort(),
    );
  expect(manifest.visitDate).toBe(SIMULATED_TODAY);
});

it("uses every ID once", () => {
  const ids = cases.flatMap(resourcesOf).map((r) => `${r.resourceType}/${r.id}`);
  expect(new Set(ids).size).toBe(ids.length);
});

describe("FHIR R4 structure", () => {
  beforeAll(() => {
    indexStructureDefinitionBundle(readJson("fhir/r4/profiles-types.json"));
    indexStructureDefinitionBundle(readJson("fhir/r4/profiles-resources.json"));
  }, 60_000);

  it.each(cases)("$id is valid", (c) => {
    expect(() => validateResource(read(c.chart))).not.toThrow();
    for (const resource of resourcesOf(c)) expect(() => validateResource(resource as never)).not.toThrow();
  });

  it("notices a broken record", () => {
    const [first] = resourcesOf(cases[0]);
    expect(() => validateResource({ ...first, birthDate: 1992 } as never)).toThrow();
    expect(() => validateResource({ ...first, invented: true } as never)).toThrow();
  });
});

describe.each(cases)("chart $id", (c) => {
  const chart = read(c.chart);
  const resources = resourcesOf(c);

  it("holds what the manifest says", () => {
    const counts = Object.fromEntries(
      Object.keys(c.inventory).map((t) => [t, resources.filter((r) => r.resourceType === t).length]),
    );
    expect(counts).toEqual(c.inventory);
    expect(resources).toHaveLength(Object.values(c.inventory).reduce((a, b) => a + b));
  });

  it("marks every record as test data and keeps to its own patient", () => {
    const known = resources.map((r) => `${r.resourceType}/${r.id}`);
    for (const r of resources) {
      expect(r.id === c.patientId || r.id.startsWith(`${c.patientId}-`)).toBe(true);
      expect(valuesOf(r.meta, "code")).toContain("HTEST");
      if (r.resourceType !== "Patient")
        expect(valuesOf(r, "reference")).toContain(`Patient/${c.patientId}`);
    }
    for (const ref of valuesOf(chart, "reference")) expect(known).toContain(ref);
    expect(chart.entry.map((e: { fullUrl: string }) => e.fullUrl)).toEqual(
      known.map((k) => `https://simulation.invalid/fhir/${k}`),
    );
  });

  it("holds no contact details and nothing from the day of the visit or later", () => {
    for (const key of ["address", "telecom", "contact", "photo"])
      expect(valuesOf(chart, key)).toEqual([]);
    const dates = ["birthDate", "onsetDateTime", "recordedDate", "start", "end"].flatMap((k) =>
      valuesOf(chart, k),
    ) as string[];
    expect(dates.length).toBeGreaterThan(0);
    for (const date of dates) expect(date < SIMULATED_TODAY).toBe(true);
  });

  it("reads as the manifest expects, whatever today is, without the network", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    vi.useFakeTimers({ toFake: ["Date"] });
    for (const today of ["2026-12-30", "2041-07-04"]) {
      vi.setSystemTime(new Date(today));
      const { intake, conditions, encounters } = await fetchChart(c.patientId, simulation);
      const names = conditions.resources.map((r) => r.code!.text!);
      const { expected } = c;
      expect(intake.patient.name).toBe(expected.name);
      expect(ageText(intake.patient.age!)).toBe(expected.age);
      const { allergies } = intake;
      const onlyPast = allergies.status === "no-information" && allergies.past > 0;
      expect(onlyPast ? "past-only" : allergies.status).toBe(expected.allergies);
      expect(allergies.status === "documented" && Boolean(allergies.denial)).toBe(
        Boolean(expected.allergyConflict),
      );
      expect(names.sort()).toEqual([...expected.conditions].sort());
      expect(names.filter(hasSpecialtyTerm)).toEqual([...expected.orthopedic].sort());
      expect(encounters.resources).toHaveLength(expected.encounters);
      expect(intake.patient.mrn).toMatch(/^SIM-\d{4}$/);
      expect(conditions.gap).toBeUndefined();
      expect(encounters.gap).toBeUndefined();
    }
    expect(network).not.toHaveBeenCalled();
  });
});

describe("the cohort", () => {
  const visits = () => cases.map((c): Visit => read(c.visit));

  it("has 24 patients with the approved spread of regions", () => {
    const spread: Record<string, number> = {};
    // Case letters: knee, shoulder, lumbar and neck, wrist and hand, foot, hip, elbow, clinic scope.
    for (const c of cases) spread[c.id[0]] = (spread[c.id[0]] ?? 0) + 1;
    expect(spread).toEqual({ k: 5, s: 4, l: 3, n: 1, w: 4, f: 2, h: 2, e: 1, c: 2 });
  });

  it("never needs a name to tell two patients apart", () => {
    const people = cases.map((c) => resourcesOf(c)[0] as unknown as FHIRPatient);
    const mrns = people.map((p) => p.identifier![0].value);
    expect(new Set(mrns).size).toBe(24);
    const shared = people.filter((p) => p.name![0].family === "Santos");
    expect(shared.map((p) => p.name![0].given![0])).toEqual(["Maria", "Maria"]);
    expect(new Set(shared.map((p) => p.birthDate)).size).toBe(2);
  });

  it("uses every kind of visit, every answer state and a speaker other than the patient", () => {
    const all = visits();
    expect(new Set(all.map((v) => v.kind))).toEqual(new Set(KINDS));
    const answers = all.flatMap((v) => v.concerns.flatMap((c) => c.answers));
    expect(new Set(answers.map((a) => a.state))).toEqual(new Set(STATES));
    expect(answers.some((a) => a.by === "parent")).toBe(true);
  });

  it("marks what a person must review without giving a reason or an urgency", () => {
    const flagged = visits().filter((v) => v.concerns.some((c) => c.staffReview));
    expect(flagged.map((v) => v.patientId).sort()).toEqual(["sim-c1", "sim-c2", "sim-k5", "sim-l2"]);
    for (const v of visits())
      expect(JSON.stringify(v)).not.toMatch(/urgent(?! care)|emergent|triage|minor|cleared|diagnos|rule out/i);
  });

  it("keeps both statements when registration and patient name different sides", () => {
    const visit: Visit = read("visits/s4.json");
    expect([visit.registration.side, visit.concerns[0].side]).toEqual(["left", "right"]);
  });
});

describe("visits", () => {
  it.each(cases)("$id is sound and belongs to its patient", (c) => {
    const visit: Visit = read(c.visit);
    expect(visitProblems(visit)).toEqual([]);
    expect(visit.patientId).toBe(c.patientId);
    expect(visit.visitDate).toBe(SIMULATED_TODAY);
  });

  it("notices a visit that contradicts itself", () => {
    const visit: Visit = read("visits/k4.json");
    visit.concerns[1].primary = true;
    visit.concerns[1].event = "another-fall";
    visit.concerns[0].answers.pop();
    visit.concerns[1].answers[7].value = "None";
    delete visit.concerns[0].answers[5].scope;
    expect(visitProblems(visit)).toEqual([
      "not exactly one primary concern",
      "left-knee: prior-surgery not listed once",
      "left-knee: numbness-tingling is denied without saying for what",
      "right-wrist names an unknown event",
      "right-wrist: prior-surgery has a value that does not fit",
    ]);
  });

  it("holds Eleanor Bennett's approved presentation, and nothing inferred from it", () => {
    const visit: Visit = read("visits/k4.json");
    const [knee, wrist] = visit.concerns;
    const state = (c: typeof knee, q: string) => c.answers.find((a) => a.question === q)!;

    expect(visit.events).toEqual([
      { id: "ice-fall", description: "Fell after slipping on ice", date: "2026-12-29" },
    ]);
    expect([knee, wrist].map((c) => [c.region, c.side, c.primary, c.event])).toEqual([
      ["knee", "left", true, "ice-fall"],
      ["wrist", "right", false, "ice-fall"],
    ]);
    expect(state(knee, "location").value).toBe("Inner side of the left knee");
    expect(state(knee, "symptoms").value).toBe("Pain and swelling");
    expect(state(knee, "function").value).toBe("Difficulty bearing weight");
    expect(state(wrist, "function").value).toBe("Difficulty gripping");
    // The denial covers the legs. Nothing was asked about the arm, so nothing is denied there.
    expect(state(knee, "numbness-tingling")).toMatchObject({ state: "denied", scope: "both legs" });
    expect(state(wrist, "numbness-tingling").state).toBe("not-asked");
    for (const c of [knee, wrist]) expect(state(c, "prior-surgery").state).toBe("not-asked");
    expect(visit.treatments.map((t) => [t.name, t.response])).toEqual([
      ["Ice", "Minimal relief"],
      ["Tylenol", "Minimal relief"],
      ["Ibuprofen", "Minimal relief"],
    ]);
    const { records, imaging, reportedResult } = visit.outsideEvaluation;
    expect(records).toBe("not-available");
    expect(imaging!.every((i) => i.report === "not-available" && i.images === "not-available")).toBe(true);
    expect(reportedResult).toBeUndefined();
    // Her old diagnosis stays in the chart.
    expect(JSON.stringify(visit)).not.toMatch(/arthritis/i);
  });
});

describe("the simulation as a source", () => {
  it("lists its own patients and opens Eleanor Bennett first", async () => {
    const { patients, defaultPatientId } = await fetchPatientList(simulation);
    expect(patients.map((p) => p.id).sort()).toEqual(cases.map((c) => c.patientId).sort());
    expect(defaultPatientId).toBe("sim-k4");
    expect((await fetchChart(undefined, simulation)).patient.id).toBe("sim-k4");
  });

  it("does not know sandbox patients or missing ones", async () => {
    await expect(fetchChart("synthetic-1", simulation)).rejects.toThrow("not found");
    await expect(fetchChart("sim-k99", simulation)).rejects.toThrow("not found");
  });

  it("says when a page leaves records out", async () => {
    const page = await simulation.fetch<{ total: number; entry: unknown[] }>(
      "/Encounter?patient=sim-k4&_count=2",
    );
    expect(page.total).toBe(3);
    expect(page.entry).toHaveLength(2);
  });

  it.each([
    "/Condition",
    "/Condition?patient=sim-k4&clinical-status=active",
    "/MedicationRequest?patient=sim-k4",
    "/Patient?name=Bennett",
    "/Patient/sim-k4/$everything",
  ])("refuses %s instead of returning nothing", async (path) => {
    await expect(simulation.fetch(path)).rejects.toThrow("cannot answer");
  });
});
