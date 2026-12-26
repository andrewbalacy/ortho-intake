import DashboardHeader from "@/components/dashboard/DashboardHeader";
import SummaryCards from "@/components/dashboard/SummaryCards";
import ChartContext from "@/components/dashboard/ChartContext";
import AllergiesCard from "@/components/patient/AllergiesCard";
import ConditionsCard from "@/components/patient/ConditionsCard";
import RecentEncountersCard from "@/components/patient/RecentEncountersCard";
import { fetchIntakeData } from "@/lib/fhir/service";

// searchParams is a Promise in Next.js 16 — must be awaited.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string }>;
}) {
  const { patient: urlPatientId } = await searchParams;

  // Without a URL param, the service falls back to its default patient.
  const intake = await fetchIntakeData(urlPatientId);

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-5">
      {/* Patient hero card */}
      <DashboardHeader patient={intake.patient} />

      {/* Summary cards row */}
      <SummaryCards
        appointmentType={intake.patient.appointmentType}
        conditions={intake.conditions}
        encounters={intake.recentEncounters}
        allergies={intake.allergies}
      />

      {/* Pre-intake briefing */}
      <ChartContext items={intake.chartContext} />

      {/* Clinical cards grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5">
        <ConditionsCard conditions={intake.conditions} />
        <AllergiesCard allergies={intake.allergies} />
        <RecentEncountersCard
          encounters={intake.recentEncounters}
          patientId={intake.patient.fhirId}
        />
      </div>
    </div>
  );
}
