"use client";

import ChartWorkspace from "@/components/chart/ChartWorkspace";
import type { Registration } from "@/lib/intake/types";
import type { ChartData } from "@/types/chart";
import VisitWorkspace from "./VisitWorkspace";

export default function VisitView({ data, registration }: { data: ChartData; registration?: Registration }) {
  return (
    <ChartWorkspace data={data}>
      <VisitWorkspace key={data.intake.patient.fhirId} patientId={data.intake.patient.fhirId} registration={registration} />
    </ChartWorkspace>
  );
}
