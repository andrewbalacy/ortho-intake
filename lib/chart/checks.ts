import { describeAllergies, isCurrentAllergy } from "@/lib/fhir/allergies";
import { conditionName, isWithdrawn, statusGroup } from "@/lib/fhir/transforms";
import { allergyKind, record, type Chart, type Selection, type StatusKind } from "./chart";
import { reactionsOf } from "./resources";

// What the retrieved records leave open for staff to ask. Each check reads recorded data
// only and returns null when it has no gap to report. It never suggests an answer.
// A new workspace module adds its check to this list.
export interface OpenQuestion {
  kind: StatusKind;
  title: string;
  detail: string;
  selection?: Selection;
}

const CHECKS: Array<(chart: Chart) => OpenQuestion | null> = [
  ({ intake, records }) => {
    const { title, detail } = describeAllergies(intake.allergies);
    const documented = intake.allergies.status === "documented";
    const reactions = [
      ...new Set((records.AllergyIntolerance ?? []).filter(isCurrentAllergy).flatMap(reactionsOf)),
    ];
    return {
      kind: allergyKind(intake.allergies),
      title: "Allergies",
      detail: documented
        ? `${title}. ${reactions.length ? `Recorded reaction: ${reactions.join(", ")}` : "No reaction recorded"}`
        : `${title}. ${detail}`,
      selection: { kind: "allergies" },
    };
  },
  ({ records }) => ({
    kind: "unknown",
    title: "Reason for today’s visit",
    detail: records.Encounter
      ? "Not in these records"
      : "Not in these records, and past encounters could not be loaded",
    selection: records.Encounter?.length
      ? record("Encounter", 0)
      : { kind: "source", type: "Encounter" },
  }),
  ({ intake }) => {
    if (intake.conditions?.length) return null;
    return {
      kind: intake.conditions ? "unknown" : "failed",
      title: "Active conditions",
      detail: intake.conditions
        ? "None on file, which is not a confirmed negative"
        : "Request failed, so these are unknown",
      selection: { kind: "source", type: "Condition" },
    };
  },
  ({ records }) => {
    const i = records.Condition?.findIndex((c) => !isWithdrawn(c) && statusGroup(c) === "unrecorded") ?? -1;
    if (i < 0) return null;
    return {
      kind: "unknown",
      title: "Condition status",
      detail: `${conditionName(records.Condition![i])} has no recorded status`,
      selection: record("Condition", i),
    };
  },
  ({ gaps: { Condition: gap } }) =>
    gap === undefined
      ? null
      : {
          kind: "unknown",
          title: "Condition list",
          detail: gap.certain
            ? "Incomplete. The server holds conditions not shown here"
            : "May be incomplete. Others may exist",
          selection: { kind: "source", type: "Condition" },
        },
  ({ gaps: { Encounter: gap } }) =>
    gap === undefined
      ? null
      : {
          kind: "unknown",
          title: "Encounter history",
          detail: gap.certain
            ? "Incomplete. The server holds encounters not shown here"
            : "May be incomplete. Others may exist",
          selection: { kind: "source", type: "Encounter" },
        },
  () => ({
    kind: "not-requested",
    title: "Medications, surgeries and imaging",
    detail: "Not requested by OrthoIntake",
  }),
];

export const openQuestions = (chart: Chart): OpenQuestion[] =>
  CHECKS.map((check) => check(chart)).filter((q) => q !== null);
