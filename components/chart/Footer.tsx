"use client";

import { useSource } from "@/components/layout/useSource";
import { formatDate } from "@/lib/dates";
import { SIMULATED_TODAY } from "@/lib/simulation/today";

export default function Footer() {
  const { simulated } = useSource();
  return (
    <footer className="footer">
      {simulated
        ? `Invented patients stored with OrthoIntake, FHIR R4. Ages are as of ${formatDate(SIMULATED_TODAY)}, the day of the simulated visit.`
        : "Synthetic data from the SMART Health IT sandbox, FHIR R4."}{" "}
      Educational prototype, not for clinical use.
    </footer>
  );
}
