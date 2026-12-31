"use client";

import { useState } from "react";
import { VisitRow } from "@/components/overview/parts";
import SelectButton from "@/components/chart/SelectButton";
import { CategoryIcon, StatusGlyph } from "@/components/ui/Icon";
import { limitNote, record, withdrawnNote, type Chart } from "@/lib/chart/chart";
import type { Filters } from "@/lib/chart/filters";
import { eventDate } from "@/lib/chart/resources";
import { describeYear, recordsIn, type Timeline } from "@/lib/chart/timeline";
import { plural } from "@/lib/dates";
import { conditionName } from "@/lib/fhir/transforms";
import { hasSpecialtyTerm } from "@/lib/relevance";
import { ClassFilter, ConditionFilterBar } from "./FilterBar";
import { Undated } from "./Timeline";

const FIRST = 6;

interface Props {
  chart: Chart;
  timeline: Timeline;
  filters: Filters;
  onFilters: (filters: Filters) => void;
}

// Patient History on phones: the line runs down the screen, latest year first,
// and every dated record hangs from its year. Nothing is squeezed into a narrow chart.
export default function UprightTimeline({ chart, timeline: t, filters, onFilters }: Props) {
  const [all, setAll] = useState(false);
  const years = [...t.recordedYears].reverse().filter((y) => {
    const { encounters, onsets, ends } = recordsIn(t, y);
    return encounters.length + onsets.length + ends.length > 0;
  });
  const shown = all ? years : years.slice(0, FIRST);
  const { Condition, Encounter } = chart.records;

  const event = (i: number, kind: "onset" | "abatement") => (
    <li key={`${kind}${i}`}>
      <SelectButton selection={record("Condition", i)} className="visit-row">
        <span className={`tile event is-${kind}`}>
          <i
            className={`${kind === "onset" ? "mark-onset" : "mark-end"} ${hasSpecialtyTerm(conditionName(Condition![i])) ? "is-ortho" : ""}`}
            aria-hidden="true"
          />
        </span>
        <span>
          {conditionName(Condition![i])}
          <small>
            {hasSpecialtyTerm(conditionName(Condition![i])) && <CategoryIcon of="orthopedics" />}
            {kind === "onset" ? "Onset" : "End"} recorded {eventDate(Condition![i], kind)}
          </small>
        </span>
      </SelectButton>
    </li>
  );

  return (
    <section className="upright history">
      <div className="history-head">
        <div>
          <h2>Available record history</h2>
          <p className="muted">
            Records span {t.first} to {t.last}
          </p>
        </div>
      </div>
      <ClassFilter chart={chart} filters={filters} onFilters={onFilters} />
      <ConditionFilterBar chart={chart} filters={filters} onFilters={onFilters} />
      {(!Encounter || !Condition) && (
        <p className="limit-note">
          <StatusGlyph kind="failed" />
          {[!Encounter && "Encounters", !Condition && "Conditions"]
            .filter(Boolean)
            .join(" and ")}{" "}
          could not be loaded, so every year may be incomplete.
        </p>
      )}
      <ol className="upright-years">
        {shown.map((y) => {
          const { encounters, onsets, ends } = recordsIn(t, y);
          return (
            <li key={y}>
              <h3>
                {y} <small>{describeYear(t, y)}</small>
              </h3>
              <ul>
                {encounters.map((i) => (
                  <li key={i}>
                    <VisitRow chart={chart} index={i} />
                  </li>
                ))}
                {onsets.map((i) => event(i, "onset"))}
                {ends.map((i) => event(i, "abatement"))}
              </ul>
            </li>
          );
        })}
      </ol>
      {years.length > FIRST && (
        <button
          type="button"
          className="button is-wide"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all
            ? "Show the latest years only"
            : `Show ${plural(years.length - FIRST, "earlier year")}`}
        </button>
      )}
      {years.length === 0 && <p className="muted">No dated record matches these filters.</p>}
      <Undated chart={chart} filters={filters} />
      <p className="fine">
        Only years with retrieved records are listed. A missing year does not mean no care took
        place. {limitNote(chart, "Encounter")} {limitNote(chart, "Condition")}{" "}
        {withdrawnNote(chart)}
      </p>
    </section>
  );
}
