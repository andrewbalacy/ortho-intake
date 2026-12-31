import { datePosition, plural, yearOf } from "@/lib/dates";
import { isWithdrawn, statusGroup, type StatusGroup } from "@/lib/fhir/transforms";
import type { FHIRCondition } from "@/lib/fhir/types";
import type { Chart } from "./chart";
import { encounterDate } from "./resources";

// Patient History places documented dates on a scale of years. Nothing here fills the
// time between dates: a line joins two marks only when both ends are recorded.

export interface TimelineView {
  range: number | "all"; // years shown at once
  end: number | null; // last year shown; null for the latest
  year: number | null; // year in focus; null for the latest with records
}

export const DEFAULT_VIEW: TimelineView = { range: "all", end: null, year: null };
export const RANGES = [5, 10, 20];

// Positions in the chart's record lists.
export interface YearRecords {
  encounters: number[];
  onsets: number[];
  ends: number[];
}

export interface Timeline {
  first: number; // first and last year with a record
  last: number;
  from: number; // first and last year on screen
  to: number;
  span: number;
  showsAll: boolean;
  years: Map<number, YearRecords>;
  recordedYears: number[];
  year: number;
}

const EMPTY: YearRecords = { encounters: [], onsets: [], ends: [] };

// null when no record has a usable date.
export function buildTimeline({ records }: Chart, view: TimelineView): Timeline | null {
  const years = new Map<number, YearRecords>();
  const add = (date: string | undefined, kind: keyof YearRecords, index: number) => {
    const year = yearOf(date);
    if (year === undefined) return;
    if (!years.has(year)) years.set(year, { encounters: [], onsets: [], ends: [] });
    years.get(year)![kind].push(index);
  };
  records.Encounter?.forEach((e, i) => add(encounterDate(e), "encounters", i));
  records.Condition?.forEach((c, i) => {
    if (isWithdrawn(c)) return;
    add(c.onsetDateTime, "onsets", i);
    add(c.abatementDateTime, "ends", i);
  });
  if (years.size === 0) return null;

  const recordedYears = [...years.keys()].sort((a, b) => a - b);
  const first = recordedYears[0];
  const last = recordedYears[recordedYears.length - 1];
  const total = last - first + 1;
  const showsAll = view.range === "all" || total <= view.range;
  const span = view.range === "all" ? total : showsAll ? total : view.range;
  const to = showsAll ? last : clamp(view.end ?? last, first + span - 1, last);
  const from = to - span + 1;
  const latest = recordedYears.filter((y) => y <= to).pop() ?? to;

  return {
    first,
    last,
    from,
    to,
    span,
    showsAll,
    years,
    recordedYears,
    year: clamp(view.year ?? latest, from, to),
  };
}

export const clamp = (n: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, n));

export const recordsIn = (t: Timeline, year: number): YearRecords => t.years.get(year) ?? EMPTY;

export function describeYear(t: Timeline, year: number): string {
  const { encounters, onsets, ends } = recordsIn(t, year);
  return (
    [
      encounters.length && plural(encounters.length, "encounter"),
      onsets.length && plural(onsets.length, "condition onset"),
      ends.length && plural(ends.length, "condition end"),
    ]
      .filter(Boolean)
      .join(", ") || "no retrieved records"
  );
}

// ---- Moving through time

export function goToYear(t: Timeline, view: TimelineView, year: number): TimelineView {
  const target = clamp(year, t.first, t.last);
  if (target < t.from) return { ...view, year: target, end: target + t.span - 1 };
  if (target > t.to) return { ...view, year: target, end: target };
  return { ...view, year: target };
}

export function shiftRange(t: Timeline, view: TimelineView, direction: 1 | -1): TimelineView {
  const end = clamp(
    t.to + direction * Math.ceil(t.span / 2),
    Math.min(t.first + t.span - 1, t.last),
    t.last,
  );
  return { ...view, end, year: null };
}

// Keeps the year in focus on screen when the range changes.
export function setRange(
  t: Timeline,
  view: TimelineView,
  range: TimelineView["range"],
): TimelineView {
  if (range === "all") return { ...view, range, end: null };
  const visibleByDefault = view.year === null || view.year > t.last - range;
  return {
    ...view,
    range,
    end: visibleByDefault ? null : Math.min(t.last, view.year! + Math.floor(range / 2)),
  };
}

// ---- Condition rows

export interface ConditionRow {
  index: number;
  condition: FHIRCondition;
  group: StatusGroup;
  onset?: number; // years
  end?: number;
}

export interface ConditionRows {
  active: ConditionRow[];
  unrecorded: ConditionRow[]; // no clinical status recorded
  other: ConditionRow[];
  undated: ConditionRow[]; // cannot be placed on the scale
  hidden: number; // dated, but outside the years on screen
}

export function conditionRows({ records }: Chart, t: Timeline): ConditionRows {
  const rows = (records.Condition ?? [])
    .map((condition, index): ConditionRow => ({
      index,
      condition,
      group: statusGroup(condition),
      onset: yearOf(condition.onsetDateTime),
      end: yearOf(condition.abatementDateTime),
    }))
    .filter((r) => !isWithdrawn(r.condition));
  const inRange = (year?: number) => year !== undefined && year >= t.from && year <= t.to;
  const undated = rows.filter((r) => r.onset === undefined && r.end === undefined);
  const dated = rows.filter((r) => !undated.includes(r));
  // An active condition stays listed after its onset, because its status is current. One
  // without a recorded status stays too, in its own group, so that it is not missed.
  const shown = dated.filter(
    (r) =>
      inRange(r.onset) || inRange(r.end) || (r.group !== "other" && r.onset !== undefined && r.onset <= t.to),
  );
  const latestFirst = (a: ConditionRow, b: ConditionRow) => position(b) - position(a);
  const inGroup = (group: StatusGroup) =>
    shown.filter((r) => r.group === group).sort(latestFirst);

  return {
    active: inGroup("active"),
    unrecorded: inGroup("unrecorded"),
    other: inGroup("other"),
    undated,
    hidden: dated.length - shown.length,
  };
}

const position = ({ condition }: ConditionRow): number =>
  datePosition((condition.onsetDateTime ?? condition.abatementDateTime)!);

// Conditions with an earlier onset and no recorded end by the given year. The records do
// not say whether they were present during it.
export function openBefore({ records }: Chart, year: number): number[] {
  return (records.Condition ?? []).flatMap((c, i) => {
    if (isWithdrawn(c)) return [];
    const onset = yearOf(c.onsetDateTime);
    const end = yearOf(c.abatementDateTime);
    return onset !== undefined && onset < year && (end === undefined || end > year) ? [i] : [];
  });
}
