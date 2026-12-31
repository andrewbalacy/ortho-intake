import HistoryView from "@/components/history/HistoryView";
import { fetchFullChart } from "@/lib/fhir/service";

export default async function PatientHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string }>;
}) {
  const { patient } = await searchParams;
  return <HistoryView data={await fetchFullChart(patient)} />;
}
