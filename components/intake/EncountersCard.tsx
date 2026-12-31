"use client";

import Link from "next/link";
import { useChart } from "@/components/chart/ChartContext";
import { Swatch, swatchClass } from "@/components/chart/ClassSwatch";
import SelectButton from "@/components/chart/SelectButton";
import { viewHref } from "@/components/layout/views";
import Card from "@/components/ui/Card";
import StateMessage from "@/components/ui/StateMessage";
import { record } from "@/lib/chart/chart";
import { className, nameOf, summaryOf } from "@/lib/chart/resources";
import { encounterReason, hasPeriod, RECENT_ENCOUNTERS } from "@/lib/fhir/transforms";

export default function EncountersCard() {
  const { records, intake } = useChart().chart;

  if (!records.Encounter) {
    return (
      <Card title="Recent encounters" className="encounters">
        <StateMessage kind="failed" title="Encounters unavailable">
          The request failed, so recent visits are unknown.
        </StateMessage>
      </Card>
    );
  }

  // Undated encounters sort last, so positions match the full list.
  const recent = records.Encounter.filter(hasPeriod).slice(0, RECENT_ENCOUNTERS);
  return (
    <Card
      title="Recent encounters"
      className="encounters"
      aside={
        <>
          <b>{recent.length}</b> of {records.Encounter.length} retrieved
        </>
      }
    >
      {recent.length === 0 ? (
        <StateMessage kind="unknown" title="No encounters on file">
          {records.Encounter.length > 0
            ? "None of the retrieved encounters has a date."
            : "The request worked and returned nothing."}
        </StateMessage>
      ) : (
        <ul className="rows">
          {recent.map((encounter, i) => {
            const reason = encounterReason(encounter);
            const encounterClass = className(encounter);
            return (
              <li key={i}>
                <SelectButton selection={record("Encounter", i)}>
                  <Swatch pattern={swatchClass(encounter)} />
                  <span>
                    {nameOf("Encounter", encounter)}
                    <small>{reason ? `${reason}, ${encounterClass.toLowerCase()}` : encounterClass}</small>
                  </span>
                  <small>{summaryOf("Encounter", encounter)}</small>
                </SelectButton>
              </li>
            );
          })}
        </ul>
      )}
      <Link className="text-button" href={viewHref("/history", intake.patient.fhirId)}>
        Open Patient History
      </Link>
    </Card>
  );
}
