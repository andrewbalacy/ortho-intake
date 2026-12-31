import HistoryView from "@/components/history/HistoryView";
import { fetchChart } from "@/lib/fhir/service";
import { simulation } from "@/lib/simulation/source";

export default async function SimulationHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string | string[] }>;
}) {
  const { patient } = await searchParams;
  return <HistoryView data={await fetchChart(patient, simulation)} />;
}
