import ExplorerView from "@/components/explorer/ExplorerView";
import { fetchExplorerData } from "@/lib/fhir/service";

// searchParams is a Promise in Next.js 16 — must be awaited.
export default async function FhirExplorerPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string }>;
}) {
  const { patient: urlPatientId } = await searchParams;

  // Without a URL param, the service falls back to its default patient.
  return <ExplorerView data={await fetchExplorerData(urlPatientId)} />;
}
