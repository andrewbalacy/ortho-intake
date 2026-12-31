import type { Metadata } from "next";
import { Suspense } from "react";
import PatientListPanel from "@/components/layout/PatientListPanel";
import PatientListSkeleton from "@/components/layout/PatientListSkeleton";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import { simulation } from "@/lib/simulation/source";

export const metadata: Metadata = { title: "Simulation | OrthoIntake" };

// The patient is in the URL, so nothing here can be prerendered.
export const dynamic = "force-dynamic";

// The same workspace as the live sandbox, over invented patients stored with the code.
// It has its own address because a layout cannot read ?patient= or any other parameter.
export default function SimulationLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceShell
      patientList={
        <Suspense fallback={<PatientListSkeleton />}>
          <PatientListPanel source={simulation} />
        </Suspense>
      }
    >
      {children}
    </WorkspaceShell>
  );
}
