import { conditionName, isListedCondition } from "@/lib/fhir/transforms";
import type { FHIRCondition } from "@/lib/fhir/types";
import { hasSpecialtyTerm } from "@/lib/relevance";
import type { Chart } from "./chart";
import { classCode, className } from "./resources";
import type { Timeline } from "./timeline";

// What Patient History leaves off screen on request. Filters hide records and never count
// them as missing: the view says how many are hidden.

export type ConditionFilter = "all" | "active" | "other" | "orthopedic";

export interface Filters {
  hiddenClasses: string[]; // encounter class codes
  conditions: ConditionFilter;
}

export const NO_FILTERS: Filters = { hiddenClasses: [], conditions: "all" };

export const matches = (condition: FHIRCondition, filter: ConditionFilter): boolean => {
  switch (filter) {
    case "all":
      return true;
    case "active":
      return isListedCondition(condition);
    case "other":
      return !isListedCondition(condition);
    case "orthopedic":
      return hasSpecialtyTerm(conditionName(condition));
  }
};

export interface ClassCount {
  code: string;
  name: string;
  count: number;
}

export function encounterClasses({ records }: Chart): ClassCount[] {
  const classes = new Map<string, ClassCount>();
  for (const e of records.Encounter ?? []) {
    const code = classCode(e);
    const entry = classes.get(code) ?? { code, name: className(e), count: 0 };
    classes.set(code, { ...entry, count: entry.count + 1 });
  }
  return [...classes.values()].sort((a, b) => b.count - a.count);
}

export function applyFilters(t: Timeline, { records }: Chart, filters: Filters): Timeline {
  if (filters.hiddenClasses.length === 0 && filters.conditions === "all") return t;
  const seen = (i: number) => matches(records.Condition![i], filters.conditions);
  const years = new Map(
    [...t.years].map(([year, y]) => [
      year,
      {
        encounters: y.encounters.filter(
          (i) => !filters.hiddenClasses.includes(classCode(records.Encounter![i])),
        ),
        onsets: y.onsets.filter(seen),
        ends: y.ends.filter(seen),
      },
    ]),
  );
  return { ...t, years };
}
