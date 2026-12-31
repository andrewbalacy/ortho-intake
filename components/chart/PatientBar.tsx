"use client";

import { useEffect, useRef, useState } from "react";
import Logo from "@/components/layout/Logo";
import ModeToggle from "@/components/layout/ModeToggle";
import { useShell } from "@/components/layout/ShellContext";
import RoleSwitch from "@/components/layout/RoleSwitch";
import SyntheticLabel from "@/components/layout/SyntheticLabel";
import { useSource } from "@/components/layout/useSource";
import { CategoryIcon, Icon, StatusGlyph } from "@/components/ui/Icon";
import { allergyKind, record } from "@/lib/chart/chart";
import { NOT_RECORDED } from "@/lib/chart/resources";
import { formatDate } from "@/lib/dates";
import { describeAge, describeDeath } from "@/lib/fhir/age";
import { describeAllergies } from "@/lib/fhir/allergies";
import { useChart } from "./ChartContext";
import SelectButton from "./SelectButton";

// Whose chart this is and what is known about allergies, at full size on top of every view.
// Once it scrolls away, one line with the same two facts stays on screen.
export default function PatientBar() {
  const { chart } = useChart();
  const { openPatientPicker } = useShell();
  const { view } = useSource();
  const { patient, allergies } = chart.intake;
  const kind = allergyKind(allergies);
  const { title, detail } = describeAllergies(allergies);
  const denial = allergies.status === "documented" ? allergies.denial : undefined;

  const header = useRef<HTMLElement>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => setAway(!e.isIntersecting), {
      rootMargin: "-40px 0px 0px",
    });
    watch.observe(header.current!);
    return () => watch.disconnect();
  }, []);

  const facts = [
    describeAge(patient),
    patient.sex,
    `Born ${patient.birthDate ? formatDate(patient.birthDate) : NOT_RECORDED.toLowerCase()}`,
    `MRN ${patient.mrn}`,
  ];

  return (
    <>
      <div className="patient-strip" data-shown={away} aria-hidden="true">
        <div>
          <b>{patient.name}</b>
          <span>
            {facts[0]}, {facts[1]}
          </span>
          <span className={`strip-allergy is-${kind}`}>
            <StatusGlyph kind={kind} />
            <span>
              {kind === "documented" ? `Allergies: ${title}` : title}
              {denial && <small>{denial.scope === "all" ? "Records conflict" : "Records may conflict"}</small>}
            </span>
          </span>
          <SyntheticLabel />
        </div>
      </div>
      <section
        ref={header}
        className={`patient-bar ${view === "/" ? "is-full" : view === "/visit" ? "is-brief" : ""}`}
        aria-label="Selected patient"
      >
        <div className="phone-only">
          <Logo markOnly />
        </div>
        <div className="phone-only patient-mode">
          <ModeToggle />
        </div>
        <div className="patient-id">
          <h1>
            <button
              type="button"
              className="patient-switch"
              aria-label={`${patient.name}, change patient`}
              onClick={openPatientPicker}
            >
              {patient.name}
              <Icon name="switch" />
            </button>
          </h1>
          <div className="patient-line">
            {patient.death && <p className="patient-death">{describeDeath(patient.death)}</p>}
            <SelectButton selection={record("Patient", 0)} className="patient-facts">
              {facts.map((fact, i) => (
                <span key={i}>
                  {fact}
                  {i < facts.length - 1 && <span className="sr-only">, </span>}
                </span>
              ))}
            </SelectButton>
            <SyntheticLabel />
            {view === "/visit" && <RoleSwitch />}
          </div>
        </div>
        <SelectButton selection={{ kind: "allergies" }} className={`allergy-status is-${kind}`}>
          <CategoryIcon of="allergies" tile />
          <span>
            <span className="sr-only">Allergies: </span>
            <b>
              <StatusGlyph kind={kind} />
              {title}
            </b>
            <small>{detail}</small>
          </span>
          <Icon name="next" />
        </SelectButton>
      </section>
    </>
  );
}
