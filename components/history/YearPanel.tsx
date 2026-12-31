"use client";

import { Swatch, swatchClass } from "@/components/chart/ClassSwatch";
import SelectButton from "@/components/chart/SelectButton";
import { Icon } from "@/components/ui/Icon";
import StateMessage from "@/components/ui/StateMessage";
import { record, type Chart } from "@/lib/chart/chart";
import { className, eventDate, nameOf, summaryOf } from "@/lib/chart/resources";
import { describeYear, openBefore, recordsIn, type Timeline } from "@/lib/chart/timeline";
import { formatDate, plural, yearOf } from "@/lib/dates";
import { conditionName } from "@/lib/fhir/transforms";

interface Props {
  chart: Chart;
  timeline: Timeline;
  onYear: (year: number) => void;
}

// Everything retrieved that is dated in one year.
export default function YearPanel({ chart, timeline, onYear }: Props) {
  const { year, recordedYears } = timeline;
  const { encounters, onsets, ends } = recordsIn(timeline, year);
  const open = openBefore(chart, year);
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
      </div>

      <YearGroup title="Encounters" items={encounters}>
        {(i) => (
          <li key={i}>
            <SelectButton selection={record("Encounter", i)}>
              <Swatch pattern={swatchClass(Encounter![i])} />
              <span>
                {nameOf("Encounter", Encounter![i])}
                <small>
                  {summaryOf("Encounter", Encounter![i])}, {className(Encounter![i]).toLowerCase()}
                </small>
              </span>
            </SelectButton>
          </li>
        )}
      </YearGroup>
      <YearGroup title="Onset recorded" items={onsets}>
        {conditionRow("onset")}
      </YearGroup>
      <YearGroup title="End recorded" items={ends}>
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
        <p className="muted">The Patient record gives a date of death of {formatDate(death!)}.</p>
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
  );
}

function YearGroup({
  title,
  items,
  children,
}: {
  title: string;
  items: number[];
  children: (index: number) => React.ReactNode;
}) {
  if (items.length === 0) return null;
  return (
    <section className="details-section">
      <h3>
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
      className="round"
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
