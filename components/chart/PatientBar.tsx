"use client";

import Logo from "@/components/layout/Logo";
import ModeToggle from "@/components/layout/ModeToggle";
import { useShell } from "@/components/layout/ShellContext";
import { Icon, StatusGlyph } from "@/components/ui/Icon";
import { allergyKind, record } from "@/lib/chart/chart";
import { NOT_RECORDED } from "@/lib/chart/resources";
import { formatDate } from "@/lib/dates";
import { describeAge, describeDeath } from "@/lib/fhir/age";
import { describeAllergies } from "@/lib/fhir/allergies";
import { useChart } from "./ChartContext";
import SelectButton from "./SelectButton";

// The same on every view and always on screen, so staff can see whose chart is open and
// what is known about allergies.
export default function PatientBar() {
  const { chart } = useChart();
  const { openPatientPicker } = useShell();
  const { patient, allergies } = chart.intake;
  const kind = allergyKind(allergies);
  const { title, detail } = describeAllergies(allergies);

  const facts = [
    describeAge(patient),
    patient.sex,
    `Born ${patient.birthDate ? formatDate(patient.birthDate) : NOT_RECORDED.toLowerCase()}`,
    `MRN ${patient.mrn}`,
  ];

  return (
    <section className="patient-bar" aria-label="Selected patient">
      <div className="phone-only">
        <Logo markOnly />
      </div>
      <div className="patient-id">
        <h1>
          <span className="wide-only">{patient.name}</span>
          <button
            type="button"
            className="patient-switch narrow-only"
            aria-label={`${patient.name}, change patient`}
            onClick={openPatientPicker}
          >
            {patient.name}
            <Icon name="down" />
          </button>
        </h1>
        <SelectButton selection={record("Patient", 0)} className="patient-facts">
          {facts.map((fact, i) => (
            <span key={i}>
              {fact}
              {i < facts.length - 1 && <span className="sr-only">, </span>}
            </span>
          ))}
        </SelectButton>
        {patient.death && <p className="patient-death">{describeDeath(patient.death)}</p>}
      </div>
      <div className="phone-only patient-mode">
        <ModeToggle />
      </div>
      <SelectButton selection={{ kind: "allergies" }} className={`allergy-status is-${kind}`}>
        <StatusGlyph kind={kind} />
        <span>
          <span className="sr-only">Allergies: </span>
          <b>{title}</b>
          <small>{detail}</small>
        </span>
        <Icon name="next" />
      </SelectButton>
    </section>
  );
}
