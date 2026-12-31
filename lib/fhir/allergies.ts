import type { FHIRAllergyIntolerance, FHIRBundle, FHIRCodeableConcept } from "./types";
import type { AllergyDenial, AllergyStatus } from "@/types/patient";
import { isOfType, listGap } from "./completeness";

// An empty result, a failed request and a documented "no known allergies" are three
// different facts. This module keeps them apart; nothing here turns missing data into
// a negative finding.

// The number of records one request asks for. A full page may not be the whole list.
export const ALLERGY_FETCH_COUNT = 50;

// SNOMED CT codes that state an absence of known allergies.
const NO_KNOWN_ALLERGY = "716186003";
const NO_KNOWN_SPECIFIC = new Set([
  "409137002", // drug
  "429625007", // food
  "428607008", // environmental
]);

export function allergenLabel(code?: FHIRCodeableConcept): string | undefined {
  const raw = code?.text ?? code?.coding?.find((c) => c.display)?.display;
  return raw?.replace(/\s*\((disorder|finding|situation|substance)\)$/i, "").trim() || undefined;
}

// "all" = no known allergies of any kind, "partial" = only one category (e.g. drugs).
function negationScope(record: FHIRAllergyIntolerance): "all" | "partial" | null {
  const codes = record.code?.coding?.map((c) => c.code ?? "") ?? [];
  if (codes.includes(NO_KNOWN_ALLERGY)) return "all";
  if (codes.some((c) => NO_KNOWN_SPECIFIC.has(c))) return "partial";
  const text = allergenLabel(record.code) ?? "";
  if (/^(no known allerg(y|ies)|nka)$/i.test(text)) return "all";
  if (/^(no known \w+ allerg(y|ies)|nkda|nkfa)$/i.test(text)) return "partial";
  return null;
}

// Free text that denies allergies in words negationScope does not know. Used only to
// withhold a status, never to state one, so in doubt the record stays listed as an allergy.
// Every word must be one of these: "Penicillin, no known reaction" names something else.
const DENYING = new Set("no none nil denies denied negative nka nkda nkfa".split(" "));
// These deny only what follows them: "not allergic", but not "food allergy, not confirmed".
const DENYING_NEXT = new Set("not never without".split(" "));
const NEUTRAL = new Set(
  `known reported documented recorded noted stated confirmed verified reviewed allergy allergies
  allergic allergen allergens drug drugs food foods medication medications medicine medicines
  environmental patient pt reports states says has have having is are any anything all to of
  for on in at the this time file chart record and or per current currently present history`.split(
    /\s+/,
  ),
);

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

function readsLikeDenial({ code }: FHIRAllergyIntolerance): boolean {
  // "N.K.A." is one word, not three sentences.
  const text = (allergenLabel(code) ?? "").replace(/(?<=\b[a-z])\.(?=[a-z]\b)/gi, "");
  // The coding may name a substance that the text does not.
  const named = [text, ...(code?.coding ?? []).map((c) => c.display ?? "")].flatMap(wordsOf);
  if (named.some((w) => ![DENYING, DENYING_NEXT, NEUTRAL].some((set) => set.has(w)))) return false;

  let denied = false;
  for (const words of text.split(/[.;,\n]/).map(wordsOf)) {
    const allergy = words.findIndex((w) => w.startsWith("allerg"));
    const denies = words.some((w, i) => DENYING.has(w) || (DENYING_NEXT.has(w) && i < allergy));
    // "No drug allergies. Has food allergies" states one as well.
    if (allergy >= 0 && !denies) return false;
    denied ||= denies;
  }
  return denied;
}

// A record that says the allergy was ruled out, or was entered by mistake.
export function isWithdrawnAllergy(record: FHIRAllergyIntolerance): boolean {
  const verification = record.verificationStatus?.coding?.[0]?.code;
  return verification === "entered-in-error" || verification === "refuted";
}

export function isCurrentAllergy(record: FHIRAllergyIntolerance): boolean {
  const clinical = record.clinicalStatus?.coding?.[0]?.code;
  return (!clinical || clinical === "active") && !isWithdrawnAllergy(record);
}

// What the current records deny. The widest denial is the one to report.
function denialIn(current: FHIRAllergyIntolerance[]): AllergyDenial | undefined {
  if (current.some((r) => negationScope(r) === "all"))
    return { scope: "all", statement: "No known allergies" };
  const partial = current.find((r) => negationScope(r) === "partial");
  return (
    partial && {
      scope: "partial",
      statement: allergenLabel(partial.code) ?? "No known allergies in one category",
    }
  );
}

// A denial of every allergy contradicts a recorded one. A denial of one category may not, and
// the records do not say which category an allergen belongs to.
const describeDenial = ({ scope, statement }: AllergyDenial): string =>
  scope === "all"
    ? "Another record says that no allergies are known, so the records conflict."
    : `Another record says “${statement}”, so the records may conflict.`;

// Pass null when the request failed.
export function interpretAllergies(
  bundle: FHIRBundle<FHIRAllergyIntolerance> | null,
): AllergyStatus {
  if (bundle?.resourceType !== "Bundle") return { status: "unavailable" };

  const records = (bundle.entry ?? [])
    .filter(isOfType("AllergyIntolerance"))
    .map((e) => e.resource);
  const gap = listGap(bundle, "AllergyIntolerance", ALLERGY_FETCH_COUNT);

  const current = records.filter(isCurrentAllergy);
  const allergies = current
    .filter((r) => !negationScope(r) && !(gap && readsLikeDenial(r)))
    .map((r) => ({ substance: allergenLabel(r.code) ?? "Unknown allergen" }));

  const denial = denialIn(current);
  // The allergies stand. A denial beside them is reported and never settles which is right.
  if (allergies.length > 0)
    return { status: "documented", allergies, incomplete: gap !== undefined, denial };
  // A record that denies allergies proves nothing while another may be missing.
  if (gap) return { status: "unavailable", gap };
  if (denial) {
    return { status: "none-known", ...denial };
  }
  // Past and withdrawn records settle nothing about today, but the chart is not empty.
  const withdrawn = records.filter(isWithdrawnAllergy).length;
  return { status: "no-information", past: records.length - withdrawn, withdrawn };
}

const countOldRecords = ({ past, withdrawn }: { past: number; withdrawn: number }): string =>
  [past && `${past} resolved or inactive`, withdrawn && `${withdrawn} refuted or entered in error`]
    .filter(Boolean)
    .join(", ");

// One wording source for every view, so the patient bar, briefing, inspector and
// explorer cannot disagree.
export function describeAllergies(a: AllergyStatus): { title: string; detail: string } {
  switch (a.status) {
    case "documented": {
      // Records with exactly the same label are named once. The count and the inspector
      // still account for every record. Different spellings are never merged.
      const count = a.allergies.length;
      const labels = [...new Set(a.allergies.map((x) => x.substance))];
      const repeated =
        labels.length === count
          ? `${count} on record. `
          : labels.length === 1
            ? `${count} records, all with this label. `
            : `${labels.length} labels across ${count} records. `;
      return {
        title: labels.join(", "),
        detail:
          repeated +
          (a.incomplete ? "The list may be incomplete. " : "") +
          (a.denial ? `${describeDenial(a.denial)} Ask the patient.` : "Verify at intake."),
      };
    }
    case "none-known":
      return {
        title: a.statement,
        detail:
          a.scope === "all"
            ? "Documented in chart. Confirm at intake."
            : "Documented in chart. Other allergies are not documented. Ask the patient.",
      };
    case "no-information":
      return {
        title: "Allergy status unknown",
        detail: a.past + a.withdrawn > 0
          ? `No current allergy record. On file: ${countOldRecords(a)}. Ask the patient.`
          : "No allergy information in chart. Ask the patient.",
      };
    case "unavailable":
      if (a.gap)
        return {
          title: "Allergy status unknown",
          detail: `The allergy list ${a.gap.certain ? "is" : "may be"} incomplete, so an allergy may be missing. Ask the patient.`,
        };
      return {
        title: "Allergy records unavailable",
        detail: "Records could not be fully loaded, so allergy status is unknown. Ask the patient.",
      };
  }
}
