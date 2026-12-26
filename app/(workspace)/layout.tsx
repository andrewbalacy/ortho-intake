import { Suspense } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import PatientListPanel from "@/components/layout/PatientListPanel";
import PatientListSkeleton from "@/components/layout/PatientListSkeleton";

// Every view reads live FHIR data for the patient in the URL; nothing here can be prerendered.
export const dynamic = "force-dynamic";

// Shared by Patient Intake and FHIR Explorer. A layout stays mounted while the
// pages inside it change, so the patient list is fetched once, not per click.
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceShell
      patientList={
        <Suspense fallback={<PatientListSkeleton />}>
          <PatientListPanel />
        </Suspense>
      }
    >
      {children}
    </WorkspaceShell>
  );
}
