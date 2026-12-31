"use client";

import { StatusGlyph } from "@/components/ui/Icon";
import ChoosePatient from "./ChoosePatient";
import SyntheticLabel from "./SyntheticLabel";
import { useSource } from "./useSource";

export default function PatientNotFound() {
  const { simulated } = useSource();
  return (
    <main className="notice">
      <SyntheticLabel />
      <StatusGlyph kind="unknown" />
      <h1>Patient not found</h1>
      <p>
        The {simulated ? "simulation" : "FHIR sandbox"} has no patient with this ID. Choose a
        patient from the list.
      </p>
      <div className="notice-actions">
        <ChoosePatient />
      </div>
    </main>
  );
}
