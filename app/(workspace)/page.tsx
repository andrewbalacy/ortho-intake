import OverviewView from "@/components/overview/OverviewView";
import { fetchChart } from "@/lib/fhir/service";

export default async function ChartOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string | string[] }>;
}) {
  const { patient } = await searchParams;

  // Without a URL param, the service falls back to its default patient.
  return <OverviewView data={await fetchChart(patient)} />;
}
