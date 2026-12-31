import ExplorerView from "@/components/explorer/ExplorerView";
import { fetchChart } from "@/lib/fhir/service";
import { simulation } from "@/lib/simulation/source";

export default async function SimulationExplorerPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string | string[] }>;
}) {
  const { patient } = await searchParams;
  return <ExplorerView data={await fetchChart(patient, simulation)} />;
}
