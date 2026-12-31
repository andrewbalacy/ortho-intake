"use client";

import { useSyncExternalStore } from "react";
import {
  DETAILS_WIDTH,
  getDetailsWidth,
  getDirectory,
  getNav,
  subscribe,
  type Layout,
} from "@/lib/layout";

export function useLayout(): Layout {
  return {
    nav: useSyncExternalStore(subscribe, getNav, () => "expanded" as const),
    directory: useSyncExternalStore(subscribe, getDirectory, () => "closed" as const),
    detailsWidth: useSyncExternalStore(subscribe, getDetailsWidth, () => DETAILS_WIDTH.standard),
  };
}
