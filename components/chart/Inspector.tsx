"use client";

import { useState } from "react";
import Link from "next/link";
import { useShell } from "@/components/layout/ShellContext";
import { useSource } from "@/components/layout/useSource";
import { useLayout } from "@/components/layout/useLayout";
import {
  CATEGORY_OF,
  CategoryIcon,
  Icon,
  StatusGlyph,
  VisitIcon,
  type Category,
} from "@/components/ui/Icon";
import RetryButton from "@/components/ui/RetryButton";
import {
  allergyKind,
  conditionKind,
  limitNote,
  record,
  retrievalOf,
  type Chart,
  type ResourceType,
  type Selection,
} from "@/lib/chart/chart";
import {
  allergyRecordKind,
  allergyStatusOf,
  className as encounterClass,
  encounterDate,
  eventDate,
  fieldsOf,
  nameOf,
  NOT_RECORDED,
  reactionsOf,
  statusOf,
  summaryOf,
  usageOf,
  verificationOf,
} from "@/lib/chart/resources";
import { formatDate, plural } from "@/lib/dates";
import { DETAILS_WIDTH, setLayout } from "@/lib/layout";
import { describeAllergies } from "@/lib/fhir/allergies";
import { conditionName, encounterReason, isWithdrawn, statusGroup } from "@/lib/fhir/transforms";
import { hasSpecialtyTerm } from "@/lib/relevance";
import { useChart } from "./ChartContext";
import FieldList from "./FieldList";
import JsonSource from "./JsonSource";
import { swatchClass } from "@/lib/chart/visitClass";
import { Chip, retrievalStatus } from "./RetrievalChip";
import SelectButton from "./SelectButton";

const FAILED = "The server did not return these records, so nothing can be concluded about them.";

export function selectionTitle(chart: Chart, s: Selection): string {
  if (s.kind === "allergies") return describeAllergies(chart.intake.allergies).title;
  if (s.kind === "source") return s.type;
  if (s.type === "Patient") return chart.intake.patient.name;
  const resource = chart.records[s.type]?.[s.index];
  return resource ? nameOf(s.type, resource) : "Unavailable";
}

// Answers four questions about the selected finding: what else is recorded, where each
// value came from, whether retrieval worked, and what the record cannot tell.
export default function Inspector({ selection }: { selection: Selection }) {
  const { chart } = useChart();
  if (selection.kind === "allergies") return <AllergyDetails />;
  if (selection.kind === "source") return <SourceDetails type={selection.type} />;
  if (!chart.records[selection.type]?.[selection.index]) {
    return (
      <Details
        icon={CATEGORY_OF[selection.type]}
        kind={selection.type}
        title="Unavailable"
        badge={<Chip kind="failed">Request failed</Chip>}
      >
        <Limits items={[FAILED]} />
      </Details>
    );
  }
  return <RecordDetails type={selection.type} index={selection.index} />;
}

// ---- Layout

interface DetailsProps {
  icon: Category;
  kind: string;
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}

// The header every details panel shares, with its way back and its way out.
export function Details({ icon, kind, title, badge, children }: DetailsProps) {
  return (
    <>
      <DetailsToolbar />
      <header className="details-head">
        <CategoryIcon of={icon} tile />
        <div>
          <p>{kind}</p>
          <h2>{title}</h2>
        </div>
        {badge && <div className="chips">{badge}</div>}
      </header>
      {children}
    </>
  );
}

// Expanding makes the panel wider, or taller where it rises from the bottom.
export function DetailsToolbar() {
  const { chart, canGoBack, back, close } = useChart();
  const expanded = useLayout().detailsWidth >= DETAILS_WIDTH.expanded;
  return (
    <div className="details-bar">
      {canGoBack ? (
        <button type="button" className="text-button" onClick={back}>
          <Icon name="prev" />
          Back
        </button>
      ) : (
        <span className="details-bar-title">Details</span>
      )}
      <span className="details-patient">{chart.intake.patient.name}</span>
      <button
        type="button"
        className="icon-button"
        aria-pressed={expanded}
        aria-label="Expand details"
        title={expanded ? "Standard size" : "Expand"}
        onClick={() =>
          setLayout({ detailsWidth: expanded ? DETAILS_WIDTH.standard : DETAILS_WIDTH.expanded })
        }
      >
        <Icon name={expanded ? "shrink" : "expand"} />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Close details"
        title="Close (Esc)"
        onClick={close}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="details-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

// Technical context stays one press away from the finding it explains.
function Technical({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <details className="disclosure technical">
      <summary>
        <span>
          {title}
          <small>{note}</small>
        </span>
      </summary>
      {children}
    </details>
  );
}

function Limits({ items }: { items: Array<string | false | undefined> }) {
  const shown = items.filter((item) => typeof item === "string");
  if (shown.length === 0) return null;
  return (
    <Section title="Keep in mind">
      <ul className="limits">
        {shown.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </Section>
  );
}

type FactRow = [label: string, value: React.ReactNode];

function Facts({ rows }: { rows: FactRow[] }) {
  return (
    <dl className="facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RetrievalSection({ type, index }: { type: ResourceType; index?: number }) {
  const { chart } = useChart();
  const { simulated } = useSource();
  const failed = retrievalOf(chart, type) === "failed";
  const resource = index === undefined ? undefined : chart.records[type]?.[index];
  const rows: FactRow[] = [
    [
      "Status",
      <span key="status" className="inline-status">
        <StatusGlyph kind={failed ? "failed" : "retrieved"} />
        {failed ? "Request failed" : "Retrieved"}
      </span>,
    ],
    ["Returned", failed ? "Nothing received" : plural(chart.records[type]!.length, "record")],
  ];
  if (simulated) rows.unshift(["Source", "Simulation file, not a live server"]);
  if (resource?.meta?.lastUpdated) {
    rows.push(["Source updated", formatDate(resource.meta.lastUpdated)]);
  }
  if (resource?.id) {
    rows.push([
      "Resource",
      <span key="id" className="mono">
        {type}/<wbr />
        {resource.id}
      </span>,
    ]);
  }
  return (
    <Section title="Retrieval">
      <Facts rows={rows} />
      {failed && <RetryButton />}
    </Section>
  );
}

function OpenInExplorer({ type, index = 0 }: { type: ResourceType; index?: number }) {
  const { chart } = useChart();
  const { setExplorer } = useShell();
  const { href } = useSource();
  const patientId = chart.intake.patient.fhirId;
  return (
    <Link
      href={href("/fhir-explorer", patientId)}
      className="button is-primary"
      onClick={() => setExplorer({ type, patientId, index })}
    >
      Open in FHIR Explorer
    </Link>
  );
}

// ---- One record

function RecordDetails({ type, index }: { type: ResourceType; index: number }) {
  const { chart } = useChart();
  const resource = chart.records[type]![index];
  const fields = fieldsOf(chart, type, index);
  const [field, setField] = useState<string | null>(null);
  const [sourceOpen, setSourceOpen] = useState(false);
  const { badge, facts, limits } = supporting(chart, type, index);

  return (
    <Details
      icon={CATEGORY_OF[type]}
      kind={type}
      title={selectionTitle(chart, record(type, index))}
      badge={badge}
    >
      {facts.length > 0 && (
        <Section title="Supporting information">
          <Facts rows={facts} />
        </Section>
      )}
      <Limits items={limits} />
      <Technical title="Where each value came from" note={plural(fields.length, "field")}>
        <FieldList
          fields={fields}
          selected={field}
          onSelect={(f) => {
            setField(f.label);
            setSourceOpen(true);
          }}
        />
        <details
          className="source"
          open={sourceOpen}
          onToggle={(e) => setSourceOpen(e.currentTarget.open)}
        >
          <summary>Source JSON</summary>
          {sourceOpen && (
            <JsonSource
              label={type}
              resource={resource}
              highlight={fields.find((f) => f.label === field)?.paths}
            />
          )}
        </details>
      </Technical>
      <Technical title="Retrieval" note="Succeeded">
        <RetrievalSection type={type} index={index} />
      </Technical>
      <OpenInExplorer type={type} index={index} />
    </Details>
  );
}

interface Supporting {
  badge?: React.ReactNode;
  facts: FactRow[];
  limits: Array<string | false | undefined>;
}

function supporting(chart: Chart, type: ResourceType, index: number): Supporting {
  const { age } = chart.intake.patient;
  switch (type) {
    case "Patient":
      return {
        facts: [],
        limits: [
          chart.intake.patient.death
            ? "The source records a death. Age is calculated from the birth date to the date of death, when both are complete."
            : !age
              ? "Age is unknown, because the record has no usable birth date."
              : age.min === age.max
                ? "Age is calculated from the birth date, not recorded."
                : "The recorded birth date is incomplete, so the age is one of two values. Confirm the full date with the patient.",
          chart.intake.patient.mrn.startsWith("SYN-") && "The MRN is shortened for display.",
        ],
      };
    case "Condition":
      return conditionSupport(chart, index);
    case "Encounter":
      return encounterSupport(chart, index);
    case "AllergyIntolerance":
      return allergySupport(chart, index);
  }
}

const recordedOn = (date?: string) => (date ? formatDate(date) : NOT_RECORDED);

function conditionSupport({ records }: Chart, index: number): Supporting {
  const condition = records.Condition![index];
  const withdrawn = isWithdrawn(condition);
  const group = withdrawn ? null : statusGroup(condition);
  const orthopedic = hasSpecialtyTerm(conditionName(condition));
  const end = eventDate(condition, "abatement");
  const encounterId = condition.encounter?.reference?.split("/").pop();
  const encounterIndex = records.Encounter?.findIndex((e) => e.id === encounterId) ?? -1;

  let encounter: React.ReactNode;
  if (!encounterId) encounter = "Not linked in the record";
  else if (!records.Encounter) encounter = "Encounters unavailable";
  else if (encounterIndex < 0) encounter = "Linked, but not among the retrieved encounters";
  else {
    const linked = records.Encounter[encounterIndex];
    encounter = (
      <SelectButton selection={record("Encounter", encounterIndex)} className="is-link">
        {nameOf("Encounter", linked)}, {summaryOf("Encounter", linked)}
      </SelectButton>
    );
  }

  return {
    badge: (
      <>
        {withdrawn ? (
          <Chip kind="inactive">Verification: {verificationOf(condition)}</Chip>
        ) : (
          <Chip kind={conditionKind(condition)}>Status: {statusOf(condition)}</Chip>
        )}
        {orthopedic && (
          <Chip>
            <CategoryIcon of="orthopedics" />
            Orthopedic term
          </Chip>
        )}
      </>
    ),
    facts: [
      ["Onset", eventDate(condition, "onset")],
      ["End", end],
      ["Recorded", recordedOn(condition.recordedDate)],
      ["Verification", verificationOf(condition)],
      ["Encounter", encounter],
    ],
    limits: [
      withdrawn &&
        `The record is marked ${verificationOf(condition)}, so Chart Overview and Patient History leave it out. It is kept here for reference.`,
      !withdrawn &&
        end === NOT_RECORDED &&
        "No end date is recorded. The status is as of retrieval and does not show that the condition was continuous.",
      group === "unrecorded" &&
        "No clinical status code is recorded, so OrthoIntake lists it apart from active and past conditions. Ask the patient whether it is current.",
      group === "active" &&
        statusOf(condition) !== "active" &&
        `The recorded status is ${statusOf(condition)}. FHIR defines that as a kind of active, so OrthoIntake lists it with the active conditions.`,
      group === "other" && "Chart Overview groups this under Not active because of its status.",
      orthopedic &&
        "The orthopedic label is a word match on the condition name, not part of the source record.",
    ],
  };
}

function encounterSupport(chart: Chart, index: number): Supporting {
  const { records } = chart;
  const encounter = records.Encounter![index];
  const reason = encounterReason(encounter);
  const linked = (records.Condition ?? []).flatMap((c, i) =>
    encounter.id && c.encounter?.reference?.endsWith(`/${encounter.id}`) ? [i] : [],
  );
  return {
    badge: (
      <Chip>
        <VisitIcon of={swatchClass(encounter)} />
        {encounterClass(encounter)}
      </Chip>
    ),
    facts: [
      ["Start", recordedOn(encounter.period?.start)],
      ["End", recordedOn(encounter.period?.end)],
      ["Reason", reason ?? NOT_RECORDED],
      ["Status", encounter.status ?? NOT_RECORDED],
      [
        "Conditions",
        !records.Condition
          ? "Conditions unavailable"
          : linked.length === 0
            ? chart.gaps.Condition
              ? "None of the retrieved conditions is linked to this encounter"
              : "None linked to this encounter"
            : linked.map((i) => (
                <SelectButton key={i} selection={record("Condition", i)} className="is-link">
                  {conditionName(records.Condition![i])}
                  {isWithdrawn(records.Condition![i]) &&
                    ` (${verificationOf(records.Condition![i])})`}
                </SelectButton>
              )),
      ],
    ],
    limits: [
      limitNote(chart, "Encounter"),
      !reason && "No reason is recorded for this encounter.",
      encounterDate(encounter)
        ? "Order comes from the start date, or the end date if there is no start."
        : "No date is recorded, so Chart Overview only counts this encounter and the timeline leaves it out.",
    ],
  };
}

function allergySupport(chart: Chart, index: number): Supporting {
  const allergy = chart.records.AllergyIntolerance![index];
  const reactions = reactionsOf(allergy);
  return {
    badge: (
      <Chip kind={allergyRecordKind(allergy)}>
        Status: {allergyStatusOf(allergy)}
      </Chip>
    ),
    facts: [
      ["Reaction", reactions.join(", ") || NOT_RECORDED],
      ["Criticality", allergy.criticality ?? NOT_RECORDED],
      ["Verification", allergy.verificationStatus?.coding?.[0]?.code ?? NOT_RECORDED],
      ["Recorded", recordedOn(allergy.recordedDate)],
    ],
    limits: [
      "Verify with the patient at intake.",
      !reactions.length && "No reaction is recorded.",
      limitNote(chart, "AllergyIntolerance"),
    ],
  };
}

// ---- Allergy status, and one resource type as a whole

const ALLERGY_MEANING = {
  documented: null,
  "none-known": "A record in the chart says so. Confirm with the patient at intake.",
  "no-information":
    "The request worked and returned no current allergy records. That is missing information, not a statement of no known allergies. Ask the patient.",
  unavailable:
    "The response does not show that every allergy record was received, so allergy status is unknown. Ask the patient.",
};
const ALLERGY_LABEL = {
  documented: "Documented",
  "none-known": "Documented",
  "no-information": "No information",
  unavailable: "Unavailable",
};

function AllergyDetails() {
  const { chart } = useChart();
  const { allergies } = chart.intake;
  const sources = chart.records.AllergyIntolerance ?? [];
  const onlyOld = allergies.status === "no-information" && allergies.past + allergies.withdrawn > 0;
  const meaning = onlyOld
    ? "The records on file are resolved, inactive, refuted or entered in error, so none is current. They do not say that the patient has no allergies. Ask the patient."
    : ALLERGY_MEANING[allergies.status];
  const withheld = allergies.status === "unavailable" && allergies.gap;

  return (
    <Details
      icon="allergies"
      kind="Allergies"
      title={describeAllergies(allergies).title}
      badge={<Chip kind={allergyKind(allergies)}>{withheld ? "Status unknown" : onlyOld ? "No current record" : ALLERGY_LABEL[allergies.status]}</Chip>}
    >
      {meaning && (
        <Section title="What this means">
          <p>{meaning}</p>
        </Section>
      )}
      {allergies.status === "documented" && allergies.denial && (
        <Section title={allergies.denial.scope === "all" ? "Records conflict" : "Records may conflict"}>
          <p>
            {describeAllergies(allergies).detail} OrthoIntake shows the recorded allergies and does
            not decide which record is right.
          </p>
        </Section>
      )}
      {sources.length > 0 && (
        <Section title={plural(sources.length, "source record")}>
          <ul className="rows">
            {sources.map((allergy, i) => (
              <li key={i}>
                <SelectButton selection={record("AllergyIntolerance", i)}>
                  <span>{nameOf("AllergyIntolerance", allergy)}</span>
                  <small>{allergyStatusOf(allergy)}</small>
                </SelectButton>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <RetrievalSection type="AllergyIntolerance" />
      <Limits
        items={[
          sources.length > 1 &&
            "Records are listed as received. OrthoIntake does not merge them or decide which is current.",
          allergies.status === "documented"
            ? "Verify with the patient at intake."
            : "OrthoIntake shows no known allergies only when a record says so and nothing in the response suggests that records are missing.",
          limitNote(chart, "AllergyIntolerance"),
        ]}
      />
      <OpenInExplorer type="AllergyIntolerance" />
    </Details>
  );
}

function SourceDetails({ type }: { type: ResourceType }) {
  const { chart } = useChart();
  const { kind, text } = retrievalStatus(chart, type);
  return (
    <Details
      icon={CATEGORY_OF[type]}
      kind="Source records"
      title={type}
      badge={<Chip kind={kind}>{text}</Chip>}
    >
      <Section title="How it is used">
        <p>{usageOf(type)}</p>
      </Section>
      <RetrievalSection type={type} />
      <Limits
        items={[
          kind === "failed" && FAILED,
          retrievalOf(chart, type) === "empty" &&
            "An empty result is missing information, not a negative finding.",
          limitNote(chart, type),
          "OrthoIntake does not request medications, procedures or imaging.",
        ]}
      />
      <OpenInExplorer type={type} />
    </Details>
  );
}
