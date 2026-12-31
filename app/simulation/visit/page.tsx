import VisitView from "@/components/visit/VisitView";
import { fetchChart } from "@/lib/fhir/service";
import { registrationOf } from "@/lib/simulation/registration";
import { simulation } from "@/lib/simulation/source";

// The active encounter. The server sends the chart and the front desk's line, and nothing
// else about today: every answer is collected in the browser and stays there.
export default async function SimulationVisitPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string | string[] }>;
}) {
  const { patient } = await searchParams;
  const data = await fetchChart(patient, simulation);
  return <VisitView data={data} registration={registrationOf(data.intake.patient.fhirId)} />;
}
