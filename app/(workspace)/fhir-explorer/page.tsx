import ExplorerView from "@/components/explorer/ExplorerView";
import { fetchChart } from "@/lib/fhir/service";

export default async function FhirExplorerPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string }>;
}) {
  const { patient } = await searchParams;
  return <ExplorerView data={await fetchChart(patient, 50)} />;
}
