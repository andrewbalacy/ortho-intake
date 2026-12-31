"use client";

import { VisitRow } from "@/components/overview/parts";
import SelectButton from "@/components/chart/SelectButton";
import { CategoryIcon, Icon, type Category } from "@/components/ui/Icon";
import StateMessage from "@/components/ui/StateMessage";
import { record, type Chart } from "@/lib/chart/chart";
import { eventDate } from "@/lib/chart/resources";
import {
  describeYear,
  openBefore,
  recordsIn,
  type Timeline,
  type YearRecords,
} from "@/lib/chart/timeline";
import { formatDate, plural, yearOf } from "@/lib/dates";
import { conditionName } from "@/lib/fhir/transforms";

interface Props {
  chart: Chart;
  timeline: Timeline;
  open: boolean;
  onToggle: () => void;
  hidden?: YearRecords; // the same year before filters
  onYear: (year: number) => void;
}

// Everything retrieved that is dated in one year.
export default function YearPanel({
  chart,
  timeline,
  open: shown,
  onToggle,
  hidden,
  onYear,
}: Props) {
  const { year, recordedYears } = timeline;
  const { encounters, onsets, ends } = recordsIn(timeline, year);
  const open = openBefore(chart, year);
  const total = (y?: YearRecords) =>
    y ? y.encounters.length + y.onsets.length + y.ends.length : 0;
  const filtered = total(hidden) - total({ encounters, onsets, ends });
  const { Encounter, Condition } = chart.records;
  const death = chart.intake.patient.death?.date;

  const conditionRow = (event: "onset" | "abatement", prefix = "") =>
    function ConditionItem(i: number) {
      return (
        <li key={i}>
          <SelectButton selection={record("Condition", i)}>
            <span>
              {conditionName(Condition![i])}
              <small>
                {prefix}
                {eventDate(Condition![i], event)}
              </small>
            </span>
          </SelectButton>
        </li>
      );
    };

  return (
    <div className="year">
      <div className="year-head">
        <YearStep
          direction="prev"
          year={recordedYears.filter((y) => y < year).pop()}
          onYear={onYear}
        />
        <div>
          <h2>{year}</h2>
          <p>{describeYear(timeline, year)}</p>
        </div>
        <YearStep direction="next" year={recordedYears.find((y) => y > year)} onYear={onYear} />
        <button
          type="button"
          className="icon-button year-toggle"
          aria-expanded={shown}
          aria-label="Year details"
          title={shown ? "Hide year details" : "Show year details"}
          onClick={onToggle}
        >
          <Icon name="down" />
        </button>
      </div>
      {shown && (
        <div className="year-body">
          {filtered > 0 && (
            <p className="muted">
              {filtered} dated {filtered === 1 ? "entry" : "entries"} hidden by filters.
            </p>
          )}

          <YearGroup title="Encounters" icon="encounters" items={encounters}>
            {(i) => (
              <li key={i}>
                <VisitRow chart={chart} index={i} />
              </li>
            )}
          </YearGroup>
          <YearGroup title="Onset recorded" icon="conditions" items={onsets}>
            {conditionRow("onset")}
          </YearGroup>
          <YearGroup title="End recorded" icon="conditions" items={ends}>
            {conditionRow("abatement")}
          </YearGroup>

          {!Encounter && (
            <StateMessage kind="failed" title="Encounters unavailable">
              The request failed, so this year may be incomplete.
            </StateMessage>
          )}
          {!Condition && (
            <StateMessage kind="failed" title="Conditions unavailable">
              The request failed, so this year may be incomplete.
            </StateMessage>
          )}
          {!recordedYears.includes(year) && (
            <p className="muted">
              No retrieved records are dated {year}. That does not mean no care took place.
            </p>
          )}
          {yearOf(death) === year && (
            <p className="muted">
              The Patient record gives a date of death of {formatDate(death!)}.
            </p>
          )}

          {open.length > 0 && (
            <details className="disclosure">
              <summary>
                {plural(open.length, "condition")} with an earlier onset and no end by {year}
              </summary>
              <p className="fine">
                Listed from recorded dates only. The records do not show whether these were present
                during {year}.
              </p>
              <ul className="rows">{open.map(conditionRow("onset", "Onset "))}</ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

function YearGroup({
  title,
  icon,
  items,
  children,
}: {
  title: string;
  icon: Category;
  items: number[];
  children: (index: number) => React.ReactNode;
}) {
  if (items.length === 0) return null;
  return (
    <section className="details-section">
      <h3>
        <CategoryIcon of={icon} />
        {title} <span>{items.length}</span>
      </h3>
      <ul className="rows">{items.map((i) => children(i))}</ul>
    </section>
  );
}

function YearStep({
  direction,
  year,
  onYear,
}: {
  direction: "prev" | "next";
  year?: number;
  onYear: (year: number) => void;
}) {
  const [side, none] = direction === "prev" ? ["Previous", "earlier"] : ["Next", "later"];
  return (
    <button
      type="button"
      className="icon-button"
      disabled={year === undefined}
      aria-label={
        year === undefined ? `No ${none} year with records` : `${side} year with records, ${year}`
      }
      onClick={() => onYear(year!)}
    >
      <Icon name={direction} />
    </button>
  );
}
