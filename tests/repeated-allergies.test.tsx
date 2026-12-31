import { expect, it } from "vitest";
import { describeAllergies } from "@/lib/fhir/allergies";
import type { AllergyStatus } from "@/types/patient";

const documented = (...substances: string[]): AllergyStatus => ({
  status: "documented",
  allergies: substances.map((substance) => ({ substance })),
  incomplete: false,
});

it("names a repeated label once and says how many records carry it", () => {
  expect(describeAllergies(documented(...Array(8).fill("Penicillin")))).toEqual({
    title: "Penicillin",
    detail: "8 records, all with this label. Verify at intake.",
  });
});

it("keeps every distinct label", () => {
  expect(describeAllergies(documented("Penicillin", "Latex", "Penicillin"))).toEqual({
    title: "Penicillin, Latex",
    detail: "2 labels across 3 records. Verify at intake.",
  });
});

it("does not merge labels that differ in any way", () => {
  expect(describeAllergies(documented("Penicillin", "Penicillin V", "penicillin")).title).toBe(
    "Penicillin, Penicillin V, penicillin",
  );
});
