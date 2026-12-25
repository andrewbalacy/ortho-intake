import type { FHIRAllergyIntolerance, FHIRBundle, FHIRCodeableConcept } from "./types";
import type { AllergyStatus } from "@/types/patient";

// An empty result, a failed request and a documented "no known allergies" are three
// different facts. This module keeps them apart; nothing here turns missing data into
// a negative finding.

// SNOMED CT codes that state an absence of known allergies.
const NO_KNOWN_ALLERGY = "716186003";
const NO_KNOWN_SPECIFIC = new Set([
  "409137002", // drug
  "429625007", // food
  "428607008", // environmental
]);

function label(code?: FHIRCodeableConcept): string | undefined {
  const raw = code?.text ?? code?.coding?.find((c) => c.display)?.display;
  return raw?.replace(/\s*\((disorder|finding|situation|substance)\)$/i, "").trim() || undefined;
}

// "all" = no known allergies of any kind, "partial" = only one category (e.g. drugs).
function negationScope(record: FHIRAllergyIntolerance): "all" | "partial" | null {
  const codes = record.code?.coding?.map((c) => c.code ?? "") ?? [];
  if (codes.includes(NO_KNOWN_ALLERGY)) return "all";
  if (codes.some((c) => NO_KNOWN_SPECIFIC.has(c))) return "partial";
  const text = label(record.code) ?? "";
  if (/^(no known allerg(y|ies)|nka)$/i.test(text)) return "all";
  if (/^(no known \w+ allerg(y|ies)|nkda|nkfa)$/i.test(text)) return "partial";
  return null;
}

function isCurrent(record: FHIRAllergyIntolerance): boolean {
  const clinical = record.clinicalStatus?.coding?.[0]?.code;
  const verification = record.verificationStatus?.coding?.[0]?.code;
  return (
    (!clinical || clinical === "active") &&
    verification !== "entered-in-error" &&
    verification !== "refuted"
  );
}

// Pass null when the request failed.
export function interpretAllergies(
  bundle: FHIRBundle<FHIRAllergyIntolerance> | null,
): AllergyStatus {
  if (bundle?.resourceType !== "Bundle") return { status: "unavailable" };

  const resources = (bundle.entry ?? []).map((e) => e.resource);
  const records = resources.filter((r) => r?.resourceType === "AllergyIntolerance");
  // Another page, or a server warning in place of a record, means we have not seen everything.
  const incomplete =
    records.length < resources.length ||
    (bundle.link ?? []).some((l) => l.relation === "next");

  const current = records.filter(isCurrent);
  const allergies = current
    .filter((r) => !negationScope(r))
    .map((r) => ({ substance: label(r.code) ?? "Unknown allergen" }));

  if (allergies.length > 0) return { status: "documented", allergies, incomplete };
  if (incomplete) return { status: "unavailable" };
  if (current.some((r) => negationScope(r) === "all")) {
    return { status: "none-known", scope: "all", statement: "No known allergies" };
  }
  const partial = current.find((r) => negationScope(r) === "partial");
  if (partial) {
    return {
      status: "none-known",
      scope: "partial",
      statement: label(partial.code) ?? "No known allergies in one category",
    };
  }
  return { status: "no-information" };
}

// One wording source for every view, so the cards, briefing and explorer cannot disagree.
export function describeAllergies(a: AllergyStatus): {
  value: string;
  note?: string;
  briefing: string;
} {
  switch (a.status) {
    case "documented": {
      const names = a.allergies.map((x) => x.substance);
      const more = names.length > 2 ? ` (+${names.length - 2} more)` : "";
      const noun = names.length === 1 ? "allergy" : "allergies";
      return {
        value: `${names.length} on record`,
        note: a.incomplete ? "List may be incomplete" : undefined,
        briefing:
          `${names.slice(0, 2).join(" and ")}${more} ${noun} on record — verify at time of intake.` +
          (a.incomplete ? " The list may be incomplete." : ""),
      };
    }
    case "none-known":
      return {
        value: a.statement,
        note: a.scope === "all" ? "Documented in chart" : "Other allergies not documented",
        briefing: `${a.statement} documented in chart — confirm at time of intake.`,
      };
    case "no-information":
      return {
        value: "No information",
        note: "Allergy status unknown",
        briefing: "No allergy information in chart — allergy status unknown.",
      };
    case "unavailable":
      return {
        value: "Unavailable",
        note: "Records could not be fully loaded",
        briefing: "Allergy records could not be fully loaded — allergy status unknown.",
      };
  }
}
