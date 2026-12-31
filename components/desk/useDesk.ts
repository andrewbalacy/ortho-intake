"use client";

import { useSyncExternalStore } from "react";
import { canUndoDraft, emptyDesk, readDesk, subscribeDesk } from "@/lib/intake/deskStore";

export function useDesk(patientId: string) {
  const record = useSyncExternalStore(
    subscribeDesk,
    () => readDesk(patientId),
    () => emptyDesk(patientId),
  );
  const undoable = useSyncExternalStore(
    subscribeDesk,
    () => canUndoDraft(patientId),
    () => false,
  );
  return { record, undoable };
}

// The time of day only, because the simulated visit has a date of its own.
export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
