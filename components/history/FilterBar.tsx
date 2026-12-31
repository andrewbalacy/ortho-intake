"use client";

import { swatchClass } from "@/lib/chart/visitClass";
import { CategoryIcon, VisitIcon } from "@/components/ui/Icon";
import { standingConditions, type Chart } from "@/lib/chart/chart";
import { encounterClasses, matches, type ConditionFilter, type Filters } from "@/lib/chart/filters";
import { classCode } from "@/lib/chart/resources";

const CONDITIONS: Array<[ConditionFilter, string]> = [
  ["all", "All"],
  ["active", "Active"],
  ["unrecorded", "No recorded status"],
  ["other", "Not active"],
  ["orthopedic", "Orthopedic"],
];

interface Props {
  chart: Chart;
  filters: Filters;
  onFilters: (filters: Filters) => void;
}

// The encounter key is also the encounter filter: press a kind of visit to hide or show it.
export function ClassFilter({ chart, filters, onFilters }: Props) {
  const { hiddenClasses } = filters;
  const classes = encounterClasses(chart);
  if (classes.length === 0) return null;
  return (
    <div className="filter" role="group" aria-label="Encounter types shown">
      {classes.map(({ code, name, count }) => {
        const shown = !hiddenClasses.includes(code);
        const sample = chart.records.Encounter!.find((e) => classCode(e) === code)!;
        return (
          <button
            key={code}
            type="button"
            className="filter-chip"
            aria-pressed={shown}
            onClick={() =>
              onFilters({
                ...filters,
                hiddenClasses: shown
                  ? [...hiddenClasses, code]
                  : hiddenClasses.filter((c) => c !== code),
              })
            }
          >
            <VisitIcon of={swatchClass(sample)} />
            {name} <span>{count}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ConditionFilterBar({ chart, filters, onFilters }: Props) {
  const conditions = standingConditions(chart);
  if (conditions.length === 0) return null;
  return (
    <div className="filter" role="group" aria-label="Conditions shown">
      {CONDITIONS.map(([key, name]) => {
        const count = conditions.filter((c) => matches(c, key)).length;
        if (key === "unrecorded" && count === 0) return null;
        return (
          <button
            key={key}
            type="button"
            className="filter-chip"
            aria-pressed={filters.conditions === key}
            disabled={count === 0}
            onClick={() => onFilters({ ...filters, conditions: key })}
          >
            {key === "orthopedic" && <CategoryIcon of="orthopedics" />}
            {name} <span>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
