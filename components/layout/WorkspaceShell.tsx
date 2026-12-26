"use client";

import { Fragment } from "react";
import { useSearchParams } from "next/navigation";
import AppShell from "./AppShell";
import { ExplorerSelectionProvider } from "@/components/explorer/ExplorerSelection";

interface Props {
  children: React.ReactNode;
  patientList: React.ReactNode;
}

export default function WorkspaceShell({ children, patientList }: Props) {
  const patientId = useSearchParams().get("patient") ?? undefined;

  return (
    <AppShell patientList={patientList} patientId={patientId}>
      <ExplorerSelectionProvider>
        {/* Next.js treats a change of ?patient= as the same page: it keeps the old
            record on screen until the new one is ready, and keeps showing a previous
            error. The key makes each patient a fresh page, so loading.tsx appears at
            once and one patient's record or error never stands in for another's. */}
        <Fragment key={patientId}>{children}</Fragment>
      </ExplorerSelectionProvider>
    </AppShell>
  );
}
