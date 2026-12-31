import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// First, because it stands in for the router that the views read.
import { renderDetails, renderOverview, section, textOf } from "./render";
import PatientList from "@/components/layout/PatientList";
import { buildChart, record } from "@/lib/chart/chart";
import { fieldsOf } from "@/lib/chart/resources";
import { formatDate } from "@/lib/dates";
import { calculateAge, describeAge } from "@/lib/fhir/age";
import { fetchChart, fetchPatientList } from "@/lib/fhir/service";
import { renderToStaticMarkup } from "react-dom/server";

// All records below are invented for these tests.
const TODAY = "2026-06-15";

function stub(birthDate?: string, more: object = {}) {
  const patient = { resourceType: "Patient", id: "synthetic-1", gender: "female", birthDate, ...more };
  vi.stubGlobal("fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/Patient/")) return Response.json(patient);
    const entry = path === "/Patient" ? [{ resource: patient }] : [];
    return Response.json({ resourceType: "Bundle", entry });
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 5, 15) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the age on June 15, 2026", () => {
  it.each([
    // full dates give one age, as before
    ["1952-06-14", 74, 74],
    ["1952-06-15", 74, 74],
    ["1952-06-16", 73, 73],
    ["2026-06-15", 0, 0],
    // a month gives one age, except in the birth month
    ["1952-05", 74, 74],
    ["1952-06", 73, 74],
    ["1952-07", 73, 73],
    // a year alone leaves two
    ["1952", 73, 74],
    ["2026", 0, 0],
  ])("for %s is %i to %i", (birthDate, min, max) => {
    expect(calculateAge(birthDate, TODAY)).toEqual({ min, max });
  });

  it.each([undefined, "", "2027", "2026-06-16", "1952-13", "1952-6-1", "June 1952", "undefined-1952"])(
    "for %s is unknown",
    (birthDate) => expect(calculateAge(birthDate, TODAY)).toBeUndefined(),
  );
});

it("gives one age for a year alone once every birthday of that year has passed", () => {
  expect(calculateAge("1952", "2026-12-31")).toEqual({ min: 74, max: 74 });
});

it.each([
  ["1952-06", "2026-06-30"],
  ["1952-02", "2026-02-29"],
  ["1951-02", "2026-02-28"],
])("gives one age for %s on the last day of that month", (birthDate, asOf) => {
  const { min, max } = calculateAge(birthDate, asOf)!;
  expect(min).toBe(max);
});

it("counts to today when no date is given", () => {
  expect(calculateAge("1952-06-16")).toEqual({ min: 73, max: 73 });
});

const CASES = [
  ["1952", "73 or 74 years", "Born 1952", "73 or 74, Female"],
  ["1952-06", "73 or 74 years", "Born Jun 1952", "73 or 74, Female"],
  ["1952-03", "74 years", "Born Mar 1952", "74, Female"],
  ["1952-03-09", "74 years", "Born Mar 9, 1952", "74, Female"],
  ["2027-01-01", "Age unknown", "Born Jan 1, 2027", " Female"],
  ["1952-13", "Age unknown", "Born 1952-13", " Female"],
];

it.each(CASES)("a birth date of %s shows as recorded in the patient bar", async (birthDate, age, born) => {
  stub(birthDate);
  const bar = section(renderOverview(await fetchChart("synthetic-1")), "patient-bar");
  expect(bar).toContain(age);
  expect(bar).toContain(born);
  expect(bar).not.toMatch(/undefined|NaN/);
});

it.each(CASES)("a birth date of %s shows the same age in the directory", async (birthDate, _age, _born, row) => {
  stub(birthDate);
  const { patients } = await fetchPatientList();
  const text = textOf(renderToStaticMarkup(<PatientList patients={patients} />));
  expect(text).toContain(row);
  expect(text).not.toMatch(/undefined|NaN|object/);
});

it("says that an incomplete birth date is the reason, beside its source", async () => {
  stub("1952");
  const chart = buildChart(await fetchChart("synthetic-1"));
  const [, age, birth] = fieldsOf(chart, "Patient", 0);
  expect(age).toMatchObject({
    value: "73 or 74 years",
    paths: ["birthDate"],
    note: "calculated today, the birth date is incomplete",
  });
  const details = renderDetails(await fetchChart("synthetic-1"), record("Patient", 0));
  expect(details).toContain("The recorded birth date is incomplete, so the age is one of two values.");
  expect(birth).toMatchObject({ label: "Date of birth", value: "1952", paths: ["birthDate"] });
});

it("still gives no present-day age for a recorded death", () => {
  const age = { min: 73, max: 74 };
  expect(describeAge({ birthDate: "1952", age, death: {} })).toBe("Age at death unknown");
});

it("never writes a month that does not exist", () => {
  expect(formatDate("1952-13")).toBe("1952-13");
});
