"use client";

import { useShell } from "./ShellContext";

// For pages without a patient bar. Opens the directory, or the patient dialog on narrower screens.
export default function ChoosePatient() {
  const { openPatientPicker } = useShell();
  return (
    <button type="button" className="button" onClick={openPatientPicker}>
      Choose a patient
    </button>
  );
}
