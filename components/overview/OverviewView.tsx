"use client";

import { useMemo, useState } from "react";
import ChartWorkspace from "@/components/chart/ChartWorkspace";
import { useChart } from "@/components/chart/ChartContext";
import { swatchClass } from "@/lib/chart/visitClass";
import SelectButton from "@/components/chart/SelectButton";
import { useSource } from "@/components/layout/useSource";
import { CategoryIcon, Icon, StatusGlyph, VisitIcon } from "@/components/ui/Icon";
import StateMessage from "@/components/ui/StateMessage";
import { buildBriefing, describeStatuses } from "@/lib/chart/briefing";
import { record } from "@/lib/chart/chart";
import { className, nameOf, summaryOf } from "@/lib/chart/resources";
import { encounterReason } from "@/lib/fhir/transforms";
import type { ChartData } from "@/types/chart";
import LifelineStrip from "./LifelineStrip";
import {
  ConfirmList,
  DataStatusRows,
  dataSummary,
  EarlierVisits,
  FindingRows,
  HistoryGroups,
  LimitNote,
  OrthopedicFindings,
} from "./parts";

export default function OverviewView({ data }: { data: ChartData }) {
  return (
    <ChartWorkspace data={data}>
      <Overview />
    </ChartWorkspace>
  );
}

// The record's span comes first, then one statement panel with the three things to know,
// then supporting context one drawer at a time.
function Overview() {
  const { chart } = useChart();
  const { simulated } = useSource();
  const b = useMemo(() => buildBriefing(chart), [chart]);
  const [drawer, setDrawer] = useState<string | null>(null);
  const { Encounter, Condition } = chart.records;
  const data = dataSummary(chart);
  const current = b.others.filter((f) => f.group === "active");
  const unrecorded = b.others.filter((f) => f.group === "unrecorded");
  const past = b.others.filter((f) => f.group === "other");
  const last = b.lastVisit === null ? null : Encounter![b.lastVisit];
  const reason = last && encounterReason(last);

  const failed = (what: string) => <StateMessage kind="failed" title={`${what} unavailable`} />;
  const drawers = [
    {
      id: "active",
      icon: <CategoryIcon of="conditions" />,
      title: "Other active conditions",
      note: Condition ? String(current.length) : "Failed",
      body: !Condition ? (
        failed("Conditions")
      ) : current.length ? (
        <HistoryGroups findings={current} />
      ) : (
        <p className="muted">None on file, which is not a confirmed negative.</p>
      ),
    },
    ...(unrecorded.length
      ? [
          {
            id: "unrecorded",
            icon: <StatusGlyph kind="unknown" />,
            title: "No recorded status",
            note: String(unrecorded.length),
            body: (
              <>
                <p className="muted">The records do not say whether these are current.</p>
                <FindingRows findings={unrecorded} />
              </>
            ),
          },
        ]
      : []),
    {
      id: "past",
      icon: <CategoryIcon of="history" />,
      title: "Historical conditions",
      note: Condition ? String(past.length) : "Failed",
      body: !Condition ? (
        failed("Conditions")
      ) : past.length ? (
        <>
          <p className="muted">{describeStatuses(past)}</p>
          <HistoryGroups findings={past} />
        </>
      ) : (
        <p className="muted">None on file.</p>
      ),
    },
    {
      id: "visits",
      icon: <CategoryIcon of="encounters" />,
      title: "Earlier encounters",
      note: Encounter ? String(b.earlierVisits.length) : "Failed",
      body: Encounter ? (
        <EarlierVisits chart={chart} visits={b.earlierVisits} undated={b.undatedVisits} />
      ) : (
        failed("Encounters")
      ),
    },
    {
      id: "data",
      icon: <StatusGlyph kind={data.kind} />,
      title: "Data status",
      note:
        data.kind === "failed"
          ? data.title
          : data.kind === "unknown"
            ? "Has gaps"
            : simulated
              ? "Simulation files"
              : "4 requests worked",
      body: <DataStatusRows chart={chart} />,
    },
  ];
  const shown = drawers.find((d) => d.id === drawer);

  return (
    <div className="overview">
      <LifelineStrip chart={chart} />

      <section className="statement" aria-labelledby="statement-title">
        <h2 id="statement-title" className="sr-only">
          Chart briefing
        </h2>
        <section className="statement-ortho">
          <h3>
            <CategoryIcon of="orthopedics" />
            Orthopedic findings
          </h3>
          <OrthopedicFindings chart={chart} findings={b.orthopedic} />
        </section>
        <section className="statement-visit">
          <h3>
            <CategoryIcon of="encounters" />
            Last retrieved visit
          </h3>
          {!Encounter ? (
            <StateMessage kind="failed" title="Encounters unavailable">
              The request failed, so past visits are unknown.
            </StateMessage>
          ) : last === null ? (
            <>
              <StateMessage kind="unknown" title="No dated encounter on file">
                The request worked. This does not mean no care took place.
              </StateMessage>
              <LimitNote chart={chart} />
            </>
          ) : (
            <>
              <SelectButton selection={record("Encounter", b.lastVisit!)} className="visit-hero">
                <span>
                  <b>{summaryOf("Encounter", last)}</b>
                  {nameOf("Encounter", last)}
                  {reason && <small>For {reason}</small>}
                  <small className="visit-class">
                    <VisitIcon of={swatchClass(last)} />
                    {className(last)}
                  </small>
                </span>
              </SelectButton>
              <LimitNote chart={chart} />
            </>
          )}
        </section>
        <section className="statement-ask">
          <h3>
            <Icon name="ask" />
            Confirm with the patient
          </h3>
          <ConfirmList chart={chart} />
        </section>
      </section>

      <section className="drawers" aria-label="More from the record">
        <div className="drawer-tabs">
          {drawers.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`drawer-tab ${d.id === "data" ? "is-data" : ""}`}
              aria-expanded={d.id === drawer}
              aria-controls={d.id === drawer ? "drawer" : undefined}
              onClick={() => setDrawer(d.id === drawer ? null : d.id)}
            >
              {d.icon}
              <span>{d.title}</span>
              <small>{d.note}</small>
              <Icon name="down" />
            </button>
          ))}
        </div>
        {shown && (
          <section id="drawer" className="card drawer" aria-label={shown.title}>
            <h2>{shown.title}</h2>
            {shown.body}
            {["active", "unrecorded", "past"].includes(shown.id) && (
              <LimitNote chart={chart} type="Condition" />
            )}
          </section>
        )}
      </section>
    </div>
  );
}
