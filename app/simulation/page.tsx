import OverviewView from "@/components/overview/OverviewView";
import { fetchChart } from "@/lib/fhir/service";
import { simulation } from "@/lib/simulation/source";

export default async function SimulationOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string | string[] }>;
}) {
  const { patient } = await searchParams;
  return <OverviewView data={await fetchChart(patient, simulation)} />;
}
