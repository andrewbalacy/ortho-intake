"use client";

import Link from "next/link";
import { useState } from "react";
import { useChart } from "@/components/chart/ChartContext";
import Footer from "@/components/chart/Footer";
import SelectButton from "@/components/chart/SelectButton";
import RoleSwitch from "@/components/layout/RoleSwitch";
import { useShell } from "@/components/layout/ShellContext";
import { useSource } from "@/components/layout/useSource";
import { Icon, StatusGlyph } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { allergyKind, record } from "@/lib/chart/chart";
import { NOT_RECORDED } from "@/lib/chart/resources";
import { formatDate } from "@/lib/dates";
import { describeAge } from "@/lib/fhir/age";
import { describeAllergies } from "@/lib/fhir/allergies";
import { setPrefs } from "@/lib/intake/store";
import OnFile from "./OnFile";
import type { Comparison } from "./useDiscrepancies";
import { usePrefs } from "./useVisit";

// Rooming Mode on a phone: who the patient is and what is known about allergies, in one line
// that never scrolls away. The chart opens over the visit, so nothing entered is left behind.
export default function RoomingBar({ comparison }: { comparison: Comparison }) {
  const { chart } = useChart();
  const { openPatientPicker } = useShell();
  const { href } = useSource();
  const { mode } = usePrefs();
  const [open, setOpen] = useState(false);
  const { patient, allergies } = chart.intake;
  const kind = allergyKind(allergies);
  const { title, detail } = describeAllergies(allergies);
  const conflict = allergies.status === "documented" && allergies.denial;
  const age = describeAge(patient);

  return (
    <>
      <section className="rooming-bar" aria-label="Patient and allergies">
        <button type="button" className="rooming-patient" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <h1>{patient.name}</h1>
          <small>
            {age}
            <Icon name="down" />
          </small>
          <span className="sr-only">Open chart and options</span>
        </button>
        <SelectButton selection={{ kind: "allergies" }} className={`rooming-allergies is-${kind}`}>
          <StatusGlyph kind={kind} />
          <span>
            <small>
              {conflict
                ? conflict.scope === "all"
                  ? "Records conflict"
                  : "Records may conflict"
                : detail.startsWith("1 ") || kind !== "documented"
                  ? "Allergies"
                  : `Allergies, ${detail.split(".")[0]}`}
            </small>
            <b>{title}</b>
          </span>
        </SelectButton>
      </section>

      {open && (
        <Modal label="Chart and options" className="sheet visit-sheet" onClose={() => setOpen(false)}>
          <div className="panel-head">
            <h2>{patient.name}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close chart and options"
              onClick={() => setOpen(false)}
            >
              <Icon name="close" />
            </button>
          </div>
          <div className="visit-sheet-scroll rooming-chart">
            <SelectButton selection={record("Patient", 0)}>
              <span>
                {age}, {patient.sex}
                <small>
                  Born {patient.birthDate ? formatDate(patient.birthDate) : NOT_RECORDED.toLowerCase()}, MRN{" "}
                  {patient.mrn}
                </small>
              </span>
              <Icon name="next" />
            </SelectButton>
            <SelectButton selection={{ kind: "allergies" }}>
              <span>
                Allergies: {title}
                <small>{detail}</small>
              </span>
              <Icon name="next" />
            </SelectButton>
            <OnFile />
            {comparison.open > 0 && (
              <p className="fine">A possible discrepancy with today’s answers is listed in the HPI preview.</p>
            )}
            <nav aria-label="Chart">
              <Link className="button" href={href("/", patient.fhirId)}>
                Chart Overview
              </Link>
              <Link className="button" href={href("/history", patient.fhirId)}>
                Patient History
              </Link>
            </nav>
            <p className="fine">Today’s answers stay in this tab while you look at the chart.</p>
            <div className="rooming-options">
              <RoleSwitch />
              <div className="segments" role="group" aria-label="Capture mode">
                {(["quick", "guided"] as const).map((m) => (
                  <button key={m} type="button" aria-pressed={mode === m} onClick={() => setPrefs({ mode: m })}>
                    {m === "quick" ? "Quick Capture" : "Guided Capture"}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setOpen(false);
                  openPatientPicker();
                }}
              >
                Change patient
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setOpen(false);
                  setPrefs({ rooming: "off" });
                }}
              >
                Leave Rooming Mode
              </button>
            </div>
            <Footer />
          </div>
        </Modal>
      )}
    </>
  );
}
