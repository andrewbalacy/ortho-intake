import IntakeView from "@/components/intake/IntakeView";
import { fetchIntakeChart } from "@/lib/fhir/service";

export default async function PatientIntakePage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string }>;
}) {
  const { patient } = await searchParams;

  // Without a URL param, the service falls back to its default patient.
  return <IntakeView data={await fetchIntakeChart(patient)} />;
}
