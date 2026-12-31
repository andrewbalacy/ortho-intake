"use client";

import { useState } from "react";
import { useChart } from "@/components/chart/ChartContext";
import ChartWorkspace from "@/components/chart/ChartWorkspace";
import FieldList from "@/components/chart/FieldList";
import JsonSource from "@/components/chart/JsonSource";
import { useShell } from "@/components/layout/ShellContext";
import { useSource } from "@/components/layout/useSource";
import { CATEGORY_OF, CategoryIcon, Icon, StatusGlyph } from "@/components/ui/Icon";
import StateMessage from "@/components/ui/StateMessage";
import { limitNote, RESOURCE_TYPES, type FHIRResource, type ResourceType } from "@/lib/chart/chart";
import { fieldsOf, nameOf, summaryOf, usageOf } from "@/lib/chart/resources";
import type { ChartData } from "@/types/chart";

export default function ExplorerView({ data }: { data: ChartData }) {
  return (
    <ChartWorkspace data={data}>
      <Explorer />
    </ChartWorkspace>
  );
}

function Explorer() {
  const { chart } = useChart();
  const { explorer, setExplorer } = useShell();
  const patientId = chart.intake.patient.fhirId;
  const { type } = explorer;
  const records: FHIRResource[] | null = chart.records[type];
  const index = explorer.patientId === patientId && records?.[explorer.index] ? explorer.index : 0;
  const open = (nextType: ResourceType, nextIndex = 0) =>
    setExplorer({ type: nextType, patientId, index: nextIndex });

  function onTabKey(e: React.KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const at = RESOURCE_TYPES.indexOf(type) + step + RESOURCE_TYPES.length;
    const next = RESOURCE_TYPES[at % RESOURCE_TYPES.length];
    open(next);
    document.getElementById(`tab-${next}`)?.focus();
  }

  return (
    <>
      <div className="tabs" role="tablist" aria-label="Resource types" onKeyDown={onTabKey}>
        {RESOURCE_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`tab-${t}`}
            aria-controls="explorer-panel"
            aria-selected={t === type}
            tabIndex={t === type ? 0 : -1}
            onClick={() => open(t)}
          >
            <CategoryIcon of={CATEGORY_OF[t]} />
            {t}
            <span>{chart.records[t]?.length ?? "Failed"}</span>
          </button>
        ))}
      </div>

      <div
        id="explorer-panel"
        role="tabpanel"
        aria-labelledby={`tab-${type}`}
        className={`explorer ${records && records.length > 0 && type !== "Patient" ? "has-list" : ""}`}
      >
        {records && records.length > 0 && type !== "Patient" && (
          <RecordList
            key={`list-${type}`}
            type={type}
            records={records}
            index={index}
            onOpen={(i) => open(type, i)}
          />
        )}
        <RecordSource key={`${type}/${index}`} type={type} index={index} />
      </div>
      <p className="fine not-requested">
        <StatusGlyph kind="not-requested" />
        OrthoIntake requests these four types only. Medications, procedures and imaging are not
        requested, so their absence says nothing about the chart.
      </p>
    </>
  );
}

// Closed at first on phones, where the sections are stacked. Styles keep it open elsewhere.
function Collapsible({
  className,
  title,
  note,
  open,
  onToggle,
  children,
}: {
  className: string;
  title: string;
  note: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className={`card collapsible ${className}`} data-open={open}>
      <h2>
        <button type="button" aria-expanded={open} onClick={onToggle}>
          <span>
            {title}
            <small>{note}</small>
          </span>
          <Icon name="down" />
        </button>
        <span className="collapsible-title">
          {title}
          <small>{note}</small>
        </span>
      </h2>
      <div className="collapsible-body">{children}</div>
    </section>
  );
}

function RecordList({
  type,
  records,
  index,
  onOpen,
}: {
  type: ResourceType;
  records: FHIRResource[];
  index: number;
  onOpen: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      className="record-list"
      title="Records"
      note={`${index + 1} of ${records.length}`}
      open={open}
      onToggle={() => setOpen(!open)}
    >
      <ul>
        {records.map((resource, i) => (
          <li key={i}>
            <button
              type="button"
              aria-current={i === index ? "true" : undefined}
              onClick={() => onOpen(i)}
            >
              {nameOf(type, resource)}
              <small>{summaryOf(type, resource)}</small>
            </button>
          </li>
        ))}
      </ul>
    </Collapsible>
  );
}

function RecordSource({ type, index }: { type: ResourceType; index: number }) {
  const { chart } = useChart();
  const { simulated } = useSource();
  const [field, setField] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState("Copy JSON");
  const records: FHIRResource[] | null = chart.records[type];
  const resource = records?.[index];
  const fields = fieldsOf(chart, type, index);

  function copy() {
    navigator.clipboard.writeText(JSON.stringify(resource, null, 2)).then(
      () => setCopied("Copied"),
      () => setCopied("Copy blocked by the browser"),
    );
  }

  return (
    <>
      <section className="card extracted">
        <h2>Extracted by OrthoIntake</h2>
        <p className="muted">
          {usageOf(type)} {limitNote(chart, type)}
        </p>
        {!records && (
          <StateMessage kind="failed" title="Retrieval failed">
            The server did not return these records, so nothing can be concluded about them.{" "}
            <span className="mono">{chart.errors[type]}</span>
          </StateMessage>
        )}
        {records && !resource && (
          <StateMessage kind="unknown" title="0 records returned">
            {simulated
              ? `The simulated chart holds no ${type} records.`
              : `The request worked and the server returned no ${type} records.`}{" "}
            This is missing information, not a negative finding.
          </StateMessage>
        )}
        {resource && (
          <>
            <FieldList
              fields={fields}
              selected={field}
              onSelect={(f) => {
                setField(f.label);
                setOpen(true);
              }}
            />
            <p className="fine">Choose a field to find it in the source.</p>
          </>
        )}
      </section>

      <Collapsible
        className="raw"
        title="Source JSON"
        note={resource?.id ? `${type}/${resource.id}` : type}
        open={open}
        onToggle={() => setOpen(!open)}
      >
        {resource ? (
          <>
            <button type="button" className="button" onClick={copy}>
              {copied}
            </button>
            <JsonSource
              label={type}
              resource={resource}
              highlight={fields.find((f) => f.label === field)?.paths}
            />
          </>
        ) : (
          <p className="muted">
            {records ? "No resource to display." : "No response body was received."}
          </p>
        )}
      </Collapsible>
    </>
  );
}
