import { plural } from "@/lib/dates";
import { interpretAllergies } from "@/lib/fhir/allergies";
import { conditionName, isListedCondition, isWithdrawn, sortByDate, statusGroup } from "@/lib/fhir/transforms";
import { hasSpecialtyTerm } from "@/lib/relevance";
import type { ChartData, ListGap } from "@/types/chart";
import type { IntakeData } from "@/types/patient";
import type {
  FHIRAllergyIntolerance,
  FHIRCondition,
  FHIREncounter,
  FHIRPatient,
} from "@/lib/fhir/types";

export const RESOURCE_TYPES = ["Patient", "Condition", "Encounter", "AllergyIntolerance"] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];
export type FHIRResource = FHIRPatient | FHIRCondition | FHIREncounter | FHIRAllergyIntolerance;

// One patient's records in the order the views list them. Records are named by type and
// position. null means the request failed, so it can never be read as an empty chart.
export interface Chart {
  asOf?: string; // the date the age is counted to; today when absent
  intake: IntakeData;
  records: {
    Patient: FHIRPatient[];
    Condition: FHIRCondition[] | null;
    Encounter: FHIREncounter[] | null; // latest first, undated last
    AllergyIntolerance: FHIRAllergyIntolerance[] | null;
  };
  errors: Partial<Record<ResourceType, string>>;
  limits: Partial<Record<ResourceType, number>>; // request limits that were reached
  gaps: Partial<Record<ResourceType, ListGap>>; // lists that are, or may be, incomplete
}

export function buildChart(data: ChartData): Chart {
  const { conditions, encounters, allergies } = data;
  return {
    asOf: data.asOf,
    intake: data.intake,
    records: {
      Patient: [data.patient],
      Condition: conditions.ok ? conditions.resources : null,
      Encounter: encounters.ok ? sortByDate(encounters.resources) : null,
      AllergyIntolerance: allergies.ok ? allergies.resources : null,
    },
    errors: {
      Condition: conditions.error,
      Encounter: encounters.error,
      AllergyIntolerance: allergies.error,
    },
    limits: { Encounter: encounters.limit },
    gaps: { Condition: conditions.gap, AllergyIntolerance: allergies.gap },
  };
}

// What to say wherever a list may have been cut off. The server chooses which records it
// returns, so the missing ones are not necessarily the oldest.
export function limitNote(chart: Chart, type: ResourceType): string | undefined {
  if (type === "Condition") return gapNote(chart, type, "condition");
  if (type === "AllergyIntolerance") return gapNote(chart, type, "allergy record");
  const limit = chart.limits[type];
  return limit === undefined
    ? undefined
    : `${plural(chart.records[type]!.length, type.toLowerCase())} retrieved, and each request stops at ${limit}. Others may exist, including later ones.`;
}

// Says whether more records are known to exist or only might, and how that is known.
function gapNote(
  { gaps, records }: Chart,
  type: "Condition" | "AllergyIntolerance",
  noun: string,
): string | undefined {
  const gap = gaps[type];
  const list = records[type];
  if (!gap || !list) return undefined;
  const count = list.length;
  const retrieved = `${plural(count, noun)} retrieved`;
  if (gap.certain)
    return gap.total === undefined
      ? `${retrieved}. The server offers another page, so this list is incomplete.`
      : `${count} of ${plural(gap.total, noun)} retrieved. The server reports more, so this list is incomplete.`;
  if (gap.because === "total-mismatch")
    return `${retrieved}, but the server reported a total of ${gap.total}. The two disagree, so this list may be incomplete.`;
  return gap.because === "full-page"
    ? `${retrieved}, the most one request returns. The server did not say whether others exist, so this list may be incomplete.`
    : `${retrieved}. The response also held something other than ${noun.replace(" record", "")} records, so this list may be incomplete.`;
}

// The same in two or three words, for beside a count.
export function gapLabel({ gaps }: Chart, type: ResourceType): string | undefined {
  const gap = gaps[type];
  return gap && (gap.certain ? "incomplete" : "may be incomplete");
}

// The conditions the intake views may list.
export const standingConditions = ({ records }: Chart): FHIRCondition[] =>
  (records.Condition ?? []).filter((c) => !isWithdrawn(c));

// Says that records were left out on purpose, so that a count never differs in silence.
export function withdrawnNote(chart: Chart): string | undefined {
  const count = (chart.records.Condition?.length ?? 0) - standingConditions(chart).length;
  if (count === 0) return undefined;
  return `${plural(count, "condition record")} marked refuted or entered in error ${count === 1 ? "is" : "are"} left out here and can be read in the FHIR Explorer.`;
}

// What a request returned. "empty" is missing information, not a negative finding.
export type Retrieval = "retrieved" | "empty" | "failed";

export function retrievalOf(chart: Chart, type: ResourceType): Retrieval {
  const records = chart.records[type];
  if (!records) return "failed";
  return records.length > 0 ? "retrieved" : "empty";
}

// ---- What is selected in the inspector

export type Selection =
  | { kind: "allergies" }
  | { kind: "source"; type: ResourceType }
  | { kind: "record"; type: ResourceType; index: number };

export const record = (type: ResourceType, index: number): Selection => ({
  kind: "record",
  type,
  index,
});

export function selectionKey(s: Selection | null): string {
  if (!s) return "";
  if (s.kind === "allergies") return s.kind;
  return s.kind === "source" ? `source/${s.type}` : `${s.type}/${s.index}`;
}

// The inspector opens on the finding most likely to be read first: a condition
// with an orthopedic term, else the first one, else the latest encounter. Conditions recorded
// as no longer active are passed over.
export function defaultSelection({ records }: Chart): Selection {
  const conditions = records.Condition ?? [];
  const listed = conditions.filter(isListedCondition);
  const first = listed.find((c) => hasSpecialtyTerm(conditionName(c))) ?? listed[0];
  if (first) return record("Condition", conditions.indexOf(first));
  return records.Encounter?.length ? record("Encounter", 0) : { kind: "allergies" };
}

// ---- Allergy status, as one of the shapes the interface draws

export type StatusKind =
  | "documented"
  | "negative"
  | "unknown"
  | "failed"
  | "retrieved"
  | "not-requested"
  | "active"
  | "inactive";

// The recorded clinical status of a condition. Anything unrecorded stays unknown.
export function conditionKind(condition: FHIRCondition): StatusKind {
  if (isWithdrawn(condition)) return "inactive";
  return ({ active: "active", unrecorded: "unknown", other: "inactive" } as const)[
    statusGroup(condition)
  ];
}

export function allergyKind(status: ReturnType<typeof interpretAllergies>): StatusKind {
  switch (status.status) {
    case "documented":
      return "documented";
    case "none-known":
      return status.scope === "all" ? "negative" : "unknown";
    case "no-information":
      return "unknown";
    case "unavailable":
      return status.gap ? "unknown" : "failed";
  }
}
