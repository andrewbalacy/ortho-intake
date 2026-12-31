import { readdirSync, readFileSync } from "node:fs";
import { indexStructureDefinitionBundle, validateResource } from "@medplum/core";
import { readJson } from "@medplum/definitions";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildChart, record, standingConditions, type Selection } from "@/lib/chart/chart";
import { hasSpecialtyTerm } from "@/lib/relevance";
import { ageText } from "@/lib/fhir/age";
import { conditionName, isWithdrawn, statusGroup } from "@/lib/fhir/transforms";
import { fetchChart, fetchPatientList } from "@/lib/fhir/service";
import type { FHIRPatient } from "@/lib/fhir/types";
import { simulation } from "@/lib/simulation/source";
import { SIMULATED_TODAY } from "@/lib/simulation/today";
import { renderDetails, renderHistory, renderOverview, section, textOf } from "./render";
import { KINDS, STATES, visitProblems, type Visit } from "@/lib/simulation/visit";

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
    leftOut?: string[]; // on file, but ruled out or entered in error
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
    const dates = ["birthDate", "onsetDateTime", "abatementDateTime", "recordedDate", "start", "end"].flatMap((k) =>
      valuesOf(chart, k),
    ) as string[];
    expect(dates.length).toBeGreaterThan(0);
    for (const date of dates) expect(date < SIMULATED_TODAY).toBe(true);
  });

  it("dates every condition in a possible order", () => {
    // Compared to the precision both dates have, so 2019 is not after 2019-10-08.
    const inOrder = (a?: unknown, b?: unknown) => {
      if (!a || !b) return true;
      const length = Math.min(String(a).length, String(b).length);
      return String(a).slice(0, length) <= String(b).slice(0, length);
    };
    const born = resources[0].birthDate;
    for (const r of resources.filter((r) => r.resourceType === "Condition")) {
      expect(inOrder(born, r.onsetDateTime), `${r.id} starts before birth`).toBe(true);
      expect(inOrder(r.onsetDateTime, r.recordedDate), `${r.id} is recorded before it starts`).toBe(true);
      expect(inOrder(r.onsetDateTime, r.abatementDateTime), `${r.id} ends before it starts`).toBe(true);
    }
  });

  it("reads as the manifest expects, whatever today is, without the network", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    vi.useFakeTimers({ toFake: ["Date"] });
    for (const today of ["2026-12-30", "2041-07-04"]) {
      vi.setSystemTime(new Date(today));
      const data = await fetchChart(c.patientId, simulation);
      const { intake, conditions, encounters } = data;
      const names = standingConditions(buildChart(data)).map(conditionName);
      const leftOut = conditions.resources.filter(isWithdrawn).map(conditionName);
      const { expected } = c;
      expect(intake.patient.name).toBe(expected.name);
      expect(ageText(intake.patient.age!)).toBe(expected.age);
      const { allergies } = intake;
      const onlyPast = allergies.status === "no-information" && allergies.past > 0;
      expect(onlyPast ? "past-only" : allergies.status).toBe(expected.allergies);
      expect(allergies.status === "documented" && Boolean(allergies.denial)).toBe(
        Boolean(expected.allergyConflict),
      );
      expect(leftOut).toEqual(expected.leftOut ?? []);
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

// The one thing each case exists for. The files must keep it, and the application must show it.
describe("what each case is for", () => {
  const visitOf = (id: string): Visit => read(`visits/${id}.json`);
  const answer = (id: string, question: string, concern = 0) =>
    visitOf(id).concerns[concern].answers.find((a) => a.question === question)!;
  const load = (id: string) => fetchChart(`sim-${id}`, simulation);
  const overview = async (id: string) => textOf(renderOverview(await load(id)));
  const condition = async (id: string, name: string) =>
    (await load(id)).conditions.resources.find((r) => conditionName(r) === name)!;

  const CASES: Record<string, () => void | Promise<void>> = {
    k1: async () => {
      expect(await overview("k1")).toContain("Allergy status unknown");
      expect(await overview("k1")).not.toMatch(/no known allergies|no conditions/i);
    },
    k2: async () => {
      expect(visitOf("k2").concerns[0].side).toBe("left");
      expect(await overview("k2")).toContain("Osteoarthritis of right knee");
    },
    k3: () => {
      const { inventory } = cases.find((c) => c.id === "k3")!;
      expect([inventory.Condition, inventory.Encounter]).toEqual([28, 40]);
      expect(visitOf("k3").concerns.map((c) => c.side)).toEqual(["both"]);
    },
    k4: async () => {
      const osteoarthritis = await condition("k4", "Osteoarthritis of left knee");
      expect([osteoarthritis.onsetDateTime, osteoarthritis.recordedDate]).toEqual(["2019", "2019-10-08"]);
      const details = renderDetails(await load("k4"), record("AllergyIntolerance", 0));
      expect(details).toContain("Sulfonamide antibiotic");
      expect(details).toContain("Rash");
    },
    k5: async () => {
      expect((await condition("k5", "History of left knee replacement")).onsetDateTime).toBe("2026-11-04");
      expect(visitOf("k5").concerns[0].staffReview).toBe(true);
    },
    s1: async () => {
      expect(visitOf("s1").concerns[0].region).toBe("shoulder");
      expect(await overview("s1")).not.toMatch(/shoulder/i);
    },
    s2: async () => {
      const { reportedResult, imaging } = visitOf("s2").outsideEvaluation;
      expect(reportedResult).toBe("Results not explained yet");
      expect(imaging).toMatchObject([
        { modality: "MRI", taken: "answered", report: "not-available", images: "not-available" },
      ]);
      expect(JSON.stringify(read("charts/s2.json"))).not.toMatch(/MRI|shoulder/i);
    },
    s3: async () => {
      const dislocation = await condition("s3", "Dislocation of right shoulder");
      expect(dislocation.clinicalStatus!.coding![0].code).toBe("recurrence");
      expect(statusGroup(dislocation)).toBe("active");
    },
    s4: () => {
      const visit = visitOf("s4");
      expect([visit.registration.by, visit.registration.side, visit.concerns[0].side]).toEqual([
        "front-desk",
        "left",
        "right",
      ]);
    },
    l1: async () => {
      expect((await condition("l1", "Low back pain")).onsetDateTime).toBe("2021-05-10");
      expect(answer("l1", "onset").value).toBe("2026-12-26");
    },
    l2: () => {
      expect(answer("l2", "symptoms").value).toContain("both legs");
      expect(visitOf("l2").concerns[0].staffReview).toBe(true);
    },
    l3: () => {
      const { medications } = visitOf("l3");
      expect(medications!.state).toBe("unsure");
      expect(medications!.words).toBeTruthy();
    },
    n1: async () => {
      expect(answer("n1", "onset").state).toBe("unsure");
      for (const c of (await load("n1")).conditions.resources)
        expect([c.onsetDateTime, c.recordedDate]).toEqual([undefined, undefined]);
    },
    w1: async () => {
      const { by, reportedResult, records } = visitOf("w1").outsideEvaluation;
      expect([by, records]).toEqual(["patient", "not-available"]);
      expect(reportedResult).toContain("Told that nothing was broken");
      expect(JSON.stringify(read("charts/w1.json"))).not.toMatch(/right wrist/i);
    },
    w2: async () => {
      expect(await overview("w2")).toContain("Penicillin");
      expect(await overview("w2")).toContain("Records conflict");
    },
    w3: () => {
      const visit = visitOf("w3");
      const asked = visit.concerns[0].answers.filter((a) => a.state !== "not-asked");
      expect(new Set([visit.registration.by, ...asked.map((a) => a.by)])).toEqual(new Set(["parent"]));
    },
    w4: () => {
      expect(answer("w4", "mechanism")).toEqual({
        question: "mechanism",
        state: "declined",
        by: "patient",
      });
    },
    f1: async () => {
      const data = await load("f1");
      expect((await condition("f1", "Fracture of right ankle")).verificationStatus!.coding![0].code).toBe("refuted");
      for (const html of [renderOverview(data), renderHistory(data)])
        expect(textOf(html)).not.toContain("Fracture of right ankle");
      expect(section(renderOverview(data), "statement-ortho")).toContain("1 condition record marked refuted");
    },
    f2: async () => {
      expect(await overview("f2")).toContain("No current allergy record");
      expect(await overview("f2")).not.toMatch(/no known allergies/i);
    },
    h1: async () => {
      expect((await load("h1")).patient.birthDate).toBe("1952");
      expect(answer("h1", "onset").value).toBe("A few months");
    },
    h2: async () => {
      const data = await load("h2");
      const details: Selection = record("AllergyIntolerance", 0);
      expect(renderDetails(data, details)).toMatch(/unconfirmed/i);
      const sameDay = data.intake.recentEncounters!.slice(0, 2);
      expect(sameDay.map((e) => e.type)).toEqual(["Follow-up visit", "Nurse visit"]);
      expect(sameDay[0].date).toBe(sameDay[1].date);
    },
    e1: async () => {
      const tendinitis = await condition("e1", "Tendinitis of right elbow");
      expect(tendinitis.clinicalStatus).toBeUndefined();
      expect(statusGroup(tendinitis)).toBe("unrecorded");
      expect(visitOf("e1").concerns.map((c) => [c.region, c.event])).toEqual([
        ["elbow", undefined],
        ["foot", "stubbed-toe"],
      ]);
    },
    c1: () => {
      expect(visitOf("c1").concerns.map((c) => [c.region, c.event, c.staffReview])).toEqual([
        ["ribs", "stool-fall", true],
        ["knee", "stool-fall", undefined],
      ]);
    },
    c2: () => {
      expect(visitOf("c2").concerns.map((c) => [c.region, c.staffReview])).toEqual([
        ["head", true],
        ["wrist", undefined],
      ]);
    },
  };

  it("covers every case", () => {
    expect(Object.keys(CASES).sort()).toEqual(cases.map((c) => c.id).sort());
  });

  it.each(cases)("$id: $purpose", (c) => CASES[c.id]());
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

  it("notices an outside evaluation that is denied without saying for what", () => {
    const visit: Visit = read("visits/k5.json");
    delete visit.outsideEvaluation.imaging![0].scope;
    expect(visitProblems(visit)).toEqual(["knee imaging is denied without saying for what"]);
    const other: Visit = read("visits/k1.json");
    delete other.outsideEvaluation.scope;
    expect(visitProblems(other)).toEqual(["outside evaluation is denied without saying for what"]);
  });

  it("is read by no screen", () => {
    const code = ["app", "components", "lib"].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: "utf8" })
        .filter((f) => /\.tsx?$/.test(f))
        .map((f) => readFileSync(`${dir}/${f}`, "utf8")),
    );
    expect(code.length).toBeGreaterThan(50);
    for (const text of code) expect(text).not.toMatch(/(from|import\(?|require\()\s*["'`][^"'`]*visits\//);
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
    expect(state(wrist, "location").value).toBe("Right wrist");
    expect(state(wrist, "symptoms").value).toBe("Pain");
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
    const { facility, records, imaging, reportedResult } = visit.outsideEvaluation;
    expect(facility).toMatch(/urgent care/);
    expect(records).toBe("not-available");
    const missing = { report: "not-available", images: "not-available" };
    expect(imaging).toEqual([
      { region: "knee", side: "left", taken: "answered", modality: "X-ray", ...missing },
      { region: "wrist", side: "right", taken: "unsure", ...missing },
    ]);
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
    await expect(fetchChart("synthetic-1", simulation)).rejects.toThrow("404");
    await expect(fetchChart("sim-k99", simulation)).rejects.toThrow("404");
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
