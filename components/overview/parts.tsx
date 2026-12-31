"use client";

import { Fragment } from "react";
import Link from "next/link";
import { swatchClass } from "@/lib/chart/visitClass";
import { retrievalStatus } from "@/components/chart/RetrievalChip";
import SelectButton from "@/components/chart/SelectButton";
import { useSource } from "@/components/layout/useSource";
import { CATEGORY_OF, CategoryIcon, Icon, StatusGlyph, VisitIcon } from "@/components/ui/Icon";
import StateMessage from "@/components/ui/StateMessage";
import type { Finding } from "@/lib/chart/briefing";
import {
  conditionKind,
  gapLabel,
  limitNote,
  record,
  RESOURCE_TYPES,
  retrievalOf,
  standingConditions,
  withdrawnNote,
  type Chart,
} from "@/lib/chart/chart";
import { openQuestions } from "@/lib/chart/checks";
import {
  className,
  eventDate,
  nameOf,
  NOT_RECORDED,
  statusOf,
  summaryOf,
} from "@/lib/chart/resources";
import { plural } from "@/lib/dates";
import { encounterReason, RECENT_ENCOUNTERS } from "@/lib/fhir/transforms";

// ---- Conditions

function datesOf({ condition }: Finding): string[] {
  const onset = eventDate(condition, "onset");
  const end = eventDate(condition, "abatement");
  if (onset === NOT_RECORDED && end === NOT_RECORDED) return ["No dates recorded"];
  if (end === NOT_RECORDED) return [`Onset ${onset}`];
  return onset === NOT_RECORDED ? [`Ended ${end}`] : [`Onset ${onset}`, `Ended ${end}`];
}

const statusText = ({ condition }: Finding) => `Status ${statusOf(condition)}`;

export function FindingRows({ findings }: { findings: Finding[] }) {
  return (
    <ul className="rows">
      {findings.map((f) => (
        <li key={f.index}>
          <SelectButton selection={record("Condition", f.index)} className="finding">
            <span>{f.name}</span>
            <small className="finding-status">
              <StatusGlyph kind={conditionKind(f.condition)} />
              {statusText(f)}
            </small>
            <small className="finding-dates">{datesOf(f).join(", ")}</small>
          </SelectButton>
        </li>
      ))}
    </ul>
  );
}

const GROUPS = [
  ["active", "Active"],
  ["unrecorded", "No recorded status"],
  ["other", "Not active"],
] as const;

export function HistoryGroups({ findings }: { findings: Finding[] }) {
  return GROUPS.map(([group, title]) => {
    const rows = findings.filter((f) => f.group === group);
    return (
      rows.length > 0 && (
        <section key={group} className="history-group">
          <h3>
            {title} <span>{rows.length}</span>
          </h3>
          <FindingRows findings={rows} />
        </section>
      )
    );
  });
}

// The documented orthopedic conditions. Active ones lead; the others stay in view, under
// their own labels, because an old injury is still worth asking about.
export function OrthopedicFindings({ chart, findings }: { chart: Chart; findings: Finding[] }) {
  if (!chart.records.Condition)
    return (
      <StateMessage kind="failed" title="Conditions unavailable">
        The request failed, so orthopedic findings are unknown.
      </StateMessage>
    );
  const listed = standingConditions(chart).length;
  if (findings.length === 0)
    return (
      <>
        <StateMessage kind="unknown" title="No orthopedic terms found">
          {listed > 0
            ? `Checked the names of ${plural(listed, "retrieved condition")}. This does not rule one out.`
            : `The request worked and returned no condition ${withdrawnNote(chart) ? "to list here" : "records"}.`}
        </StateMessage>
        <WithdrawnNote chart={chart} />
        <LimitNote chart={chart} type="Condition" />
      </>
    );
  const active = findings.filter((f) => f.group === "active");
  return (
    <>
      {active.length > 0 && <OrthopedicList findings={active} />}
      {GROUPS.map(([group, title]) => {
        const rows = findings.filter((f) => f.group === group);
        return (
          group !== "active" &&
          rows.length > 0 && (
            <Fragment key={group}>
              <h3 className="ortho-past">{title}</h3>
              <OrthopedicList findings={rows} />
            </Fragment>
          )
        );
      })}
      <p className="fine">
        Matched by condition name. Not recorded as the reason for today’s visit.
      </p>
      <WithdrawnNote chart={chart} />
      <LimitNote chart={chart} type="Condition" />
    </>
  );
}

// Always in view, so that no condition is left out in silence.
function WithdrawnNote({ chart }: { chart: Chart }) {
  const note = withdrawnNote(chart);
  return note && <p className="fine">{note}</p>;
}

function OrthopedicList({ findings }: { findings: Finding[] }) {
  return (
    <ul className="ortho-list">
      {findings.map((f) => (
        <li key={f.index}>
          <SelectButton selection={record("Condition", f.index)} className="ortho-finding">
            <span>
              <b>{f.name}</b>
              <small>
                <span>
                  <StatusGlyph kind={conditionKind(f.condition)} />
                  {statusText(f)}
                </span>
                {datesOf(f).map((date) => (
                  <span key={date}>{date}</span>
                ))}
              </small>
            </span>
            <Icon name="next" />
          </SelectButton>
        </li>
      ))}
    </ul>
  );
}

// ---- Encounters

export function VisitRow({ chart, index }: { chart: Chart; index: number }) {
  const encounter = chart.records.Encounter![index];
  const reason = encounterReason(encounter);
  return (
    <SelectButton selection={record("Encounter", index)} className="visit-row">
      <VisitIcon of={swatchClass(encounter)} tile />
      <span>
        {nameOf("Encounter", encounter)}
        <small>
          {className(encounter)}
          {reason && `, ${reason}`}
        </small>
      </span>
      <small>{summaryOf("Encounter", encounter)}</small>
    </SelectButton>
  );
}

// Listed before the link to all of them. The last visit, shown above, is one of the recent.
const PREVIEW = RECENT_ENCOUNTERS - 1;

export function EarlierVisits({
  chart,
  visits,
  undated,
}: {
  chart: Chart;
  visits: number[];
  undated: number;
}) {
  const { href } = useSource();
  return (
    <>
      {visits.length === 0 && <p className="muted">No other dated encounter was retrieved.</p>}
      <ul className="rows">
        {visits.slice(0, PREVIEW).map((i) => (
          <li key={i}>
            <VisitRow chart={chart} index={i} />
          </li>
        ))}
      </ul>
      {undated > 0 && <p className="fine">{plural(undated, "more encounter")} without a date.</p>}
      <LimitNote chart={chart} />
      <Link className="text-button" href={href("/history", chart.intake.patient.fhirId)}>
        See all {chart.records.Encounter!.length} in Patient History
        <Icon name="next" />
      </Link>
    </>
  );
}

// Shown wherever a cut-off list could change how a finding reads.
export function LimitNote({
  chart,
  type = "Encounter",
}: {
  chart: Chart;
  type?: "Condition" | "Encounter";
}) {
  const note = limitNote(chart, type);
  return (
    note && (
      <p className="limit-note">
        <StatusGlyph kind="unknown" />
        {note}
      </p>
    )
  );
}

// ---- What to ask

export function ConfirmList({ chart }: { chart: Chart }) {
  return (
    <ul className="confirm-list">
      {openQuestions(chart).map(({ kind, title, detail, selection }) => {
        const content = (
          <>
            <StatusGlyph kind={kind} />
            <span>
              {title}
              <small>{title === "Allergies" ? allergyAsk(chart) : detail}</small>
            </span>
            {selection && <Icon name="next" />}
          </>
        );
        return (
          <li key={title}>
            {selection ? (
              <SelectButton selection={selection}>{content}</SelectButton>
            ) : (
              <div className="row">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// The patient header already names the status, so this says only what is left to ask.
function allergyAsk(chart: Chart): string {
  const detail = openQuestions(chart)[0].detail;
  const { allergies } = chart.intake;
  switch (allergies.status) {
    case "documented":
      if (allergies.denial)
        return `${
          allergies.denial.scope === "all"
            ? "Records conflict. One says that no allergies are known."
            : `Records may conflict. One says “${allergies.denial.statement}”.`
        } ${detail.slice(detail.lastIndexOf(". ") + 2)}`;
      return `Verify the list. ${detail.slice(detail.lastIndexOf(". ") + 2)}`;
    case "none-known":
      return allergies.scope === "all"
        ? "Confirm that none are known"
        : "Other allergies are not documented";
    case "no-information":
      return allergies.past + allergies.withdrawn > 0
        ? "No current record, status unknown"
        : "Nothing recorded, status unknown";
    case "unavailable":
      if (allergies.gap && !allergies.gap.certain)
        return "The list may be incomplete, status unknown";
      return "Not fully loaded, status unknown";
  }
}

// ---- Whether the picture is complete

export function dataSummary(chart: Chart) {
  const failed = RESOURCE_TYPES.filter((t) => retrievalOf(chart, t) === "failed");
  const empty = RESOURCE_TYPES.filter((t) => retrievalOf(chart, t) === "empty");
  const gap = (
    [
      ["conditions", gapLabel(chart, "Condition")],
      ["allergies", gapLabel(chart, "AllergyIntolerance")],
      ["encounters", gapLabel(chart, "Encounter")],
    ] as const
  )
    .filter(([, label]) => label)
    .map((part) => part.join(" "))
    .join(", ");
  const kind = failed.length ? "failed" : gap || empty.length ? "unknown" : "retrieved";
  const title = failed.length
    ? `${failed.length} of 4 requests failed`
    : gap
      ? `4 requests worked, ${gap}`
      : empty.length
        ? `4 requests worked, ${empty.length} came back empty`
        : "4 requests worked";
  return { kind, title } as const;
}

export function DataStatusRows({ chart }: { chart: Chart }) {
  const { href } = useSource();
  return (
    <>
      <ul className="rows data-rows">
        {RESOURCE_TYPES.map((type) => {
          const { kind, text } = retrievalStatus(chart, type);
          return (
            <li key={type}>
              <SelectButton selection={{ kind: "source", type }}>
                <CategoryIcon of={CATEGORY_OF[type]} />
                <span>{type}</span>
                <small>
                  <StatusGlyph kind={kind} />
                  {text}
                </small>
              </SelectButton>
            </li>
          );
        })}
      </ul>
      <p className="fine">Medications, procedures and imaging are not requested.</p>
      <Link className="text-button" href={href("/fhir-explorer", chart.intake.patient.fhirId)}>
        Open FHIR Explorer
        <Icon name="next" />
      </Link>
    </>
  );
}
