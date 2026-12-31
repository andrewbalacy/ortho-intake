import FrontDesk from "@/components/desk/FrontDesk";
import { fetchChart } from "@/lib/fhir/service";
import { registrationOf } from "@/lib/simulation/registration";
import { simulation } from "@/lib/simulation/source";

// The front desk's pre-intake. Only who the patient is goes from here to the browser,
// because the front desk needs none of the chart. The patient list is shared with every page.
export default async function FrontDeskPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string | string[] }>;
}) {
  const { patient } = await searchParams;
  const { fhirId, name, birthDate } = (await fetchChart(patient, simulation)).intake.patient;
  return <FrontDesk key={fhirId} patient={{ id: fhirId, name, birthDate }} registration={registrationOf(fhirId)} />;
}
