import ExplorerView from "@/components/explorer/ExplorerView";
import { fetchFullChart } from "@/lib/fhir/service";

export default async function FhirExplorerPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string }>;
}) {
  const { patient } = await searchParams;
  return <ExplorerView data={await fetchFullChart(patient)} />;
}
