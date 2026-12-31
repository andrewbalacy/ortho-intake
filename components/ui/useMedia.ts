"use client";

import { useCallback, useSyncExternalStore } from "react";

// Where the details panel sits beside the content instead of over it. The same width is
// used in app/styles; styles alone decide layout, this only decides behaviour.
export const DOCKED = "(width >= 1180px)";

// The server cannot know the screen, so until the page is live this gives the fallback.
export function useMedia<T>(query: string, fallback: T): boolean | T {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore<boolean | T>(
    subscribe,
    () => window.matchMedia(query).matches,
    () => fallback,
  );
}
