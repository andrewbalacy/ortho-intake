import HistoryView from "@/components/history/HistoryView";
import { fetchChart } from "@/lib/fhir/service";

export default async function PatientHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string | string[] }>;
}) {
  const { patient } = await searchParams;
  return <HistoryView data={await fetchChart(patient)} />;
}
