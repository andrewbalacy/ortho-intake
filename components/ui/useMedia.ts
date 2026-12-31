"use client";

import { useCallback, useSyncExternalStore } from "react";

// Where the details panel sits beside the content instead of over it. The same width is
// used in app/styles; styles alone decide layout, this only decides behaviour.
export const DOCKED = "(width >= 1300px)";

export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => true,
  );
}
