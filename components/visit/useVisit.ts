"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  canUndo,
  changeVisit,
  DEFAULT_PREFS,
  emptyFor,
  readPrefs,
  readVisit,
  subscribe,
  undo,
} from "@/lib/intake/store";
import type { Visit } from "@/lib/intake/types";

export function useVisit(patientId: string) {
  const visit = useSyncExternalStore(
    subscribe,
    () => readVisit(patientId),
    () => emptyFor(patientId),
  );
  const undoable = useSyncExternalStore(
    subscribe,
    () => canUndo(patientId),
    () => false,
  );
  const change = useCallback(
    (fn: (v: Visit) => Visit, merge?: string) => changeVisit(patientId, fn, merge),
    [patientId],
  );
  return { visit, change, undoable, undo: useCallback(() => undo(patientId), [patientId]) };
}

export const usePrefs = () => useSyncExternalStore(subscribe, readPrefs, () => DEFAULT_PREFS);
