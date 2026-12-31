"use client";

import { useShell } from "./ShellContext";

// For pages without a patient bar. The sidebar already offers the list on wide screens.
export default function ChoosePatient() {
  const { openPatientPicker } = useShell();
  return (
    <button type="button" className="button narrow-only" onClick={openPatientPicker}>
      Choose a patient
    </button>
  );
}
