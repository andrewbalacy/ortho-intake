"use client";

import { useRef } from "react";
import { swatchClass } from "@/lib/chart/visitClass";
import SelectButton from "@/components/chart/SelectButton";
import { useShell } from "@/components/layout/ShellContext";
import { CategoryIcon, Icon, StatusGlyph } from "@/components/ui/Icon";
import StateMessage from "@/components/ui/StateMessage";
import { matches, type Filters } from "@/lib/chart/filters";
import { limitNote, record, withdrawnNote, type Chart, type StatusKind } from "@/lib/chart/chart";
import {
  clamp,
  conditionRows,
  describeYear,
  goToYear,
  RANGES,
  recordsIn,
  setRange,
  shiftRange,
  type ConditionRow,
  type Timeline as TimelineModel,
  type TimelineView,
} from "@/lib/chart/timeline";
import { eventDate, NOT_RECORDED, statusOf } from "@/lib/chart/resources";
import { datePosition, plural, yearOf } from "@/lib/dates";
import { conditionName } from "@/lib/fhir/transforms";
import { hasSpecialtyTerm } from "@/lib/relevance";
import { ClassFilter, ConditionFilterBar } from "./FilterBar";

interface Props {
  chart: Chart;
  timeline: TimelineModel | null;
  view: TimelineView;
  onView: (view: TimelineView) => void;
  filters: Filters;
  onFilters: (filters: Filters) => void;
  yearPanel: React.ReactNode;
}

export default function Timeline({
  chart,
  timeline: t,
  view,
  onView,
  filters,
  onFilters,
  yearPanel,
}: Props) {
  const { Encounter, Condition } = chart.records;

  if (!t) {
    const failed = !Encounter || !Condition;
    const note = [limitNote(chart, "Encounter"), limitNote(chart, "Condition")]
      .filter(Boolean)
      .join(" ");
    return (
      <section className="card">
        <h2>Available record history</h2>
        <StateMessage
          kind={failed ? "failed" : "unknown"}
          title={failed ? "Record history is unavailable" : "No dated records"}
        >
          {failed
            ? "Requests for conditions or encounters failed. This says nothing about the chart."
            : "The requests worked, and no condition or encounter to list here has a date."}
        </StateMessage>
        {note && <p className="muted">{note}</p>}
        {withdrawnNote(chart) && <p className="muted">{withdrawnNote(chart)}</p>}
      </section>
    );
  }

  const every = conditionRows(chart, t);
  const seen = (r: ConditionRow) => matches(r.condition, filters.conditions);
  const rows = {
    active: every.active.filter(seen),
    unrecorded: every.unrecorded.filter(seen),
    other: every.other.filter(seen),
  };
  const earlier = t.recordedYears
    .filter((y) => y < t.from)
    .reduce((sum, y) => sum + recordsIn(t, y).encounters.length, 0);
  const outside = [
    earlier > 0 && `${plural(earlier, "encounter")} before ${t.from}`,
    every.hidden > 0 && `${plural(every.hidden, "condition")} outside this range`,
  ].filter(Boolean);
  const ranges = RANGES.filter((r) => r < t.last - t.first + 1);
  const undatedEncounters = (Encounter ?? []).filter((e) => !e.period?.start && !e.period?.end);

  return (
    <section
      className="history"
      style={
        {
          "--span": t.span,
          "--focus-year": (t.year - t.from) / t.span,
        } as React.CSSProperties
      }
    >
      <div className="history-head">
        <div>
          <h2>Available record history</h2>
          <p className="muted">
            {t.showsAll
              ? `All retrieved records, ${t.first} to ${t.last}`
              : `${t.from} to ${t.to}. Records span ${t.first} to ${t.last}.`}
          </p>
        </div>
        {ranges.length > 0 && (
          <div className="segments" role="group" aria-label="Time range">
            {ranges.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={!t.showsAll && view.range === r}
                onClick={() => onView(setRange(t, view, r))}
              >
                {r} years
              </button>
            ))}
            <button
              type="button"
              aria-pressed={t.showsAll}
              onClick={() => onView(setRange(t, view, "all"))}
            >
              All<span className="nav-long"> retrieved</span>
            </button>
          </div>
        )}
      </div>

      <div className="history-body">
        <div className={`plot ${t.showsAll ? "" : "can-shift"}`}>
          <ClassFilter chart={chart} filters={filters} onFilters={onFilters} />
          <Grid timeline={t} />
          <div className="axis">
            <b className="axis-title">
              <CategoryIcon of="encounters" />
              Encounters
            </b>
            {!t.showsAll && (
              <span className="axis-steps">
                <button
                  type="button"
                  aria-label="Show earlier years"
                  disabled={t.from <= t.first}
                  onClick={() => onView(shiftRange(t, view, -1))}
                >
                  <Icon name="prev" />
                </button>
                <button
                  type="button"
                  aria-label="Show later years"
                  disabled={t.to >= t.last}
                  onClick={() => onView(shiftRange(t, view, 1))}
                >
                  <Icon name="next" />
                </button>
              </span>
            )}
            <AxisLabels timeline={t} />
          </div>
          <EncounterLane chart={chart} timeline={t} view={view} onView={onView} />
        </div>

        <section className="year-slot" aria-label="Year details">
          {yearPanel}
        </section>

        <div className="plot is-conditions">
          <ConditionFilterBar chart={chart} filters={filters} onFilters={onFilters} />
          <Grid timeline={t} />
          <div className="axis">
            <b className="axis-title">
              <CategoryIcon of="conditions" />
              Conditions
            </b>
            <AxisLabels timeline={t} />
          </div>
          {Condition ? (
            <>
              <ConditionGroup title="Active" kind="active" rows={rows.active} timeline={t} />
              <ConditionGroup title="No recorded status" kind="unknown" rows={rows.unrecorded} timeline={t} />
              <ConditionGroup title="Not active" kind="inactive" rows={rows.other} timeline={t} />
              {Object.values(rows).every((group) => group.length === 0) && (
                <p className="muted plot-empty">
                  No condition {filters.conditions === "all" ? "" : "matching this filter "}has a
                  recorded date in these years.
                </p>
              )}
            </>
          ) : (
            <StateMessage kind="failed" title="Conditions could not be loaded">
              Their absence here says nothing about the chart.
            </StateMessage>
          )}
          <Undated chart={chart} filters={filters} />
        </div>
      </div>

      {!t.showsAll && outside.length > 0 && (
        <p className="muted history-more">
          {outside.join(" and ")}.{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => onView(setRange(t, view, "all"))}
          >
            Show all retrieved
          </button>
        </p>
      )}

      <Key />
      <p className="fine">
        Only documented dates are plotted. An empty year means no retrieved records, not that no
        care took place. An active status is as of retrieval and does not show a condition was
        continuous. {limitNote(chart, "Encounter")} {limitNote(chart, "Condition")}{" "}
        {withdrawnNote(chart)}
        {undatedEncounters.length > 0 &&
          ` ${plural(undatedEncounters.length, "encounter")} without a date cannot be placed here.`}
      </p>
    </section>
  );
}

// ---- Scale

const xOf = (t: TimelineModel, position: number): number => ((position - t.from) / t.span) * 100;

// Years labelled at each width. Fewer fit on phones, so each label says where it is shown
// and styles hide the rest.
interface YearLabel {
  year: number;
  className: "" | "on-phones" | "not-on-phones";
}

function labelledYears(t: TimelineModel): YearLabel[] {
  const step = (roomy: boolean) => {
    if (t.span <= 6) return 1;
    if (t.span <= 12) return roomy ? 1 : 2;
    if (t.span <= 20) return roomy ? 2 : 5;
    if (t.span <= 45) return roomy ? 5 : 10;
    return roomy ? 10 : 20;
  };
  // Short steps count back from the last year; long ones fall on round years.
  const falls = (year: number, by: number) => (by < 3 ? (t.to - year) % by : year % by) === 0;
  return Array.from({ length: t.span }, (_, i) => t.from + i).flatMap((year): YearLabel[] => {
    const phone = falls(year, step(false));
    const wider = falls(year, step(true));
    if (phone && wider) return [{ year, className: "" }];
    if (phone) return [{ year, className: "on-phones" }];
    return wider ? [{ year, className: "not-on-phones" }] : [];
  });
}

function Grid({ timeline: t }: { timeline: TimelineModel }) {
  return (
    <>
      <div className="grid-lines" aria-hidden="true">
        {labelledYears(t).map(({ year, className }) => (
          <i key={year} className={className} style={{ left: `${xOf(t, year)}%` }} />
        ))}
      </div>
      <div className="year-marker" aria-hidden="true" />
    </>
  );
}

function AxisLabels({ timeline: t }: { timeline: TimelineModel }) {
  return (
    <div className="axis-labels" aria-hidden="true">
      {labelledYears(t).map(({ year, className }) => (
        <span
          key={year}
          className={`${className} ${year === t.year ? "is-year" : ""}`}
          style={{ left: `clamp(12px, ${xOf(t, year + 0.5)}%, calc(100% - 12px))` }}
        >
          {year}
        </span>
      ))}
    </div>
  );
}

// ---- Encounters: one block each, stacked by year. The lane is a slider over the years.

const LANE_HEIGHT = 148;

function EncounterLane({
  chart,
  timeline: t,
  view,
  onView,
}: Pick<Props, "chart" | "view" | "onView"> & { timeline: TimelineModel }) {
  const { announce } = useShell();
  const dragging = useRef(false);
  const encounters = chart.records.Encounter;
  const most = Math.max(1, ...[...t.years.values()].map((y) => y.encounters.length));
  const height = Math.max(2, Math.min(26, Math.floor(LANE_HEIGHT / most) - 2));
  const go = (year: number) => {
    if (year !== t.year) onView(goToYear(t, view, year));
  };
  const yearAt = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return clamp(Math.floor(t.from + ((e.clientX - box.left) / box.width) * t.span), t.from, t.to);
  };

  function onKeyDown(e: React.KeyboardEvent) {
    const step = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
      PageDown: -5,
      PageUp: 5,
    }[e.key];
    const year = step
      ? t.year + step
      : e.key === "Home"
        ? t.first
        : e.key === "End"
          ? t.last
          : null;
    if (year === null) return;
    e.preventDefault();
    go(year);
  }

  const stopDragging = () => {
    if (!dragging.current) return;
    dragging.current = false;
    announce(`${t.year}, ${describeYear(t, t.year)}`);
  };

  return (
    <div className="encounter-lane">
      <p className="plot-label">
        <small>
          {encounters ? "One block for each. Drag or use the arrow keys." : "Unavailable"}
        </small>
      </p>
      {!encounters && <StateMessage kind="failed" title="Encounters could not be loaded" />}
      <div
        className="lane"
        style={{
          height: encounters
            ? `calc(${Math.max(76, most * (height + 2) + 16)}px * var(--grow, 1))`
            : 44,
        }}
        role="slider"
        tabIndex={0}
        aria-label="Year"
        aria-valuemin={t.first}
        aria-valuemax={t.last}
        aria-valuenow={t.year}
        aria-valuetext={`${t.year}, ${describeYear(t, t.year)}`}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          go(yearAt(e));
        }}
        onPointerMove={(e) => {
          if (dragging.current) go(yearAt(e));
        }}
        onPointerUp={stopDragging}
        onPointerCancel={stopDragging}
      >
        {encounters &&
          t.recordedYears
            .filter((y) => y >= t.from && y <= t.to)
            .map((y) => (
              <div key={y} className="lane-year" style={{ left: `${xOf(t, y)}%` }}>
                {recordsIn(t, y)
                  .encounters.map((i) => swatchClass(encounters[i]))
                  .sort()
                  .map((pattern, i) => (
                    <i key={i} className={`block is-${pattern}`} style={{ height: `calc(${height}px * var(--grow, 1))` }} />
                  ))}
              </div>
            ))}
      </div>
    </div>
  );
}

// ---- Conditions: a filled dot for a recorded onset, a ring for a recorded end

function ConditionGroup({
  title,
  kind,
  rows,
  timeline,
}: {
  title: string;
  kind: StatusKind;
  rows: ConditionRow[];
  timeline: TimelineModel;
}) {
  if (rows.length === 0) return null;
  return (
    <>
      <h3>
        <StatusGlyph kind={kind} />
        {title} <span>{rows.length}</span>
      </h3>
      <ul className="condition-rows">
        {rows.map((row) => (
          <li key={row.index}>
            <SelectButton
              selection={record("Condition", row.index)}
              className={`condition-row ${hasSpecialtyTerm(conditionName(row.condition)) ? "is-ortho" : ""}`}
            >
              <span className="plot-label" {...labelPlace(row, timeline)}>
                <b>
                  {hasSpecialtyTerm(conditionName(row.condition)) && (
                    <CategoryIcon of="orthopedics" />
                  )}
                  {conditionName(row.condition)}
                </b>
                <small>
                  {span(row)}
                  {statusNote(row)}
                </small>
              </span>
              <Track row={row} timeline={timeline} />
            </SelectButton>
          </li>
        ))}
      </ul>
    </>
  );
}

// The group heading says "Active", so a more specific recorded status is named beside the dates.
function statusNote({ condition, group }: ConditionRow): string {
  const status = statusOf(condition);
  return group === "active" && status !== "active" ? `, status ${status}` : "";
}

function span({ condition }: ConditionRow): string {
  const onset = eventDate(condition, "onset");
  const end = eventDate(condition, "abatement");
  if (onset === NOT_RECORDED) return `Ended ${end}, no onset date`;
  return end === NOT_RECORDED ? `Onset ${onset}, no end date` : `${onset} to ${end}`;
}

// On the line, a label starts at its onset, or ends at its last mark when it is past the
// middle, so it never runs off the edge.
function labelPlace(row: ConditionRow, t: TimelineModel) {
  const { onsetDateTime, abatementDateTime } = row.condition;
  const at = clamp(xOf(t, datePosition((onsetDateTime ?? abatementDateTime)!)), 0, 100);
  if (at <= 50) return { style: { marginLeft: `${at}%` } };
  const end = abatementDateTime ? clamp(xOf(t, datePosition(abatementDateTime)), 0, 100) : at;
  return { style: { marginRight: `calc(${100 - end}% - 14px)` }, "data-side": "end" };
}

// Marks are 11px wide and are kept inside the track at both ends.
const MARK = 11;

function Track({ row, timeline: t }: { row: ConditionRow; timeline: TimelineModel }) {
  const { onsetDateTime, abatementDateTime } = row.condition;
  const onsetShown = row.onset !== undefined && row.onset >= t.from && row.onset <= t.to;
  const endShown = row.end !== undefined && row.end >= t.from && row.end <= t.to;
  const start = onsetShown ? xOf(t, datePosition(onsetDateTime!)) : 0;
  const stop = endShown ? xOf(t, datePosition(abatementDateTime!)) : 100;
  const hasBoth = row.onset !== undefined && row.end !== undefined;
  // Leaves room for the end mark when both fall close together at the right edge.
  const onsetLeft = `min(${start}%, 100% - ${hasBoth ? 2 * MARK + 5 : MARK + 1}px)`;
  const endLeft = onsetShown
    ? `min(max(${onsetLeft} + ${MARK + 4}px, ${stop}%), 100% - ${MARK}px)`
    : `min(${stop}%, 100% - ${MARK}px)`;

  return (
    <span className={`track ${onsetShown || endShown ? "" : "is-outside"}`} aria-hidden="true">
      {hasBoth && (
        <i
          className="track-line"
          style={{ left: `${start}%`, width: `max(12px, ${stop - start}%)` }}
        />
      )}
      {onsetShown && row.end === undefined && (
        <i className="track-open" style={{ left: onsetLeft }} />
      )}
      {onsetShown && <i className="mark-onset" style={{ left: onsetLeft }} />}
      {!onsetShown && row.onset !== undefined && row.onset < t.from && <em>‹ {row.onset}</em>}
      {endShown && <i className="mark-end" style={{ left: endLeft }} />}
    </span>
  );
}

export function Undated({ chart, filters }: { chart: Chart; filters: Filters }) {
  const undated = (chart.records.Condition ?? []).flatMap((condition, index) =>
    !yearOf(condition.onsetDateTime) &&
    !yearOf(condition.abatementDateTime) &&
    matches(condition, filters.conditions)
      ? [{ condition, index }]
      : [],
  );
  if (undated.length === 0) return null;
  return (
    <div className="undated">
      <h3>
        No date recorded <span>{undated.length}</span>
      </h3>
      <ul className="rows">
        {undated.map(({ index, condition }) => (
          <li key={index}>
            <SelectButton selection={record("Condition", index)}>
              <span>{conditionName(condition)}</span>
            </SelectButton>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Key() {
  return (
    <ul className="key" aria-label="Key">
      <li>
        <i className="mark-onset" aria-hidden="true" />
        Recorded onset
      </li>
      <li>
        <i className="mark-end" aria-hidden="true" />
        Recorded end
      </li>
      <li>
        <i className="track-open" aria-hidden="true" />
        No end recorded, duration unknown
      </li>
      <li>
        <CategoryIcon of="orthopedics" />
        Orthopedic term
      </li>
    </ul>
  );
}
