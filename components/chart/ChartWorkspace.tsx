"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useShell } from "@/components/layout/ShellContext";
import { Icon } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { DOCKED, useMedia } from "@/components/ui/useMedia";
import { buildChart, defaultSelection, selectionKey, type Selection } from "@/lib/chart/chart";
import type { ChartData } from "@/types/chart";
import { ChartContext, type ChartState } from "./ChartContext";
import Footer from "./Footer";
import Inspector, { selectionTitle } from "./Inspector";
import PatientBar from "./PatientBar";

interface Props {
  data: ChartData;
  // Whether details sit beside the content on wide screens. Otherwise, and on every
  // narrower screen, they open over it.
  dock?: boolean;
  // Shown in the docked panel while nothing is selected. Without it, the panel opens on
  // the default finding.
  home?: { title: string; content: React.ReactNode };
  children: React.ReactNode;
}

// The frame every patient view shares: patient identity and allergy status on top, the
// view's content, and the details panel. Mounted once per patient.
export default function ChartWorkspace({ data, dock = false, home, children }: Props) {
  const { detailsOpen, setDetailsOpen, announce } = useShell();
  const chart = useMemo(() => buildChart(data), [data]);
  const wide = useMedia(DOCKED);
  const docked = dock && wide;
  const hasHome = home !== undefined;

  const [selection, setSelection] = useState<Selection | null>(() =>
    hasHome ? null : defaultSelection(chart),
  );
  const [trail, setTrail] = useState<Array<Selection | null>>([]);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const reopen = useRef<HTMLButtonElement>(null);

  const state = useMemo<ChartState>(() => {
    const reset = hasHome ? null : defaultSelection(chart);
    return {
      chart,
      selection,
      docked,
      canGoBack: trail.length > 0 || (docked && hasHome && selection !== null),
      select(next) {
        const fromPanel =
          document.activeElement?.closest("[data-details]") != null && (docked || overlayOpen);
        if (selectionKey(next) !== selectionKey(selection)) {
          setTrail(fromPanel ? [...trail, selection] : []);
        }
        setSelection(next);
        if (docked) {
          setDetailsOpen(true);
          announce(`Details shown for ${selectionTitle(chart, next)}`);
        } else {
          setOverlayOpen(true);
        }
      },
      deselect() {
        setTrail([]);
        setSelection(reset);
      },
      back() {
        setSelection(trail[trail.length - 1] ?? reset);
        setTrail(trail.slice(0, -1));
        panel.current?.focus({ preventScroll: true });
      },
      close() {
        setTrail([]);
        if (docked) {
          setDetailsOpen(false);
          announce("Details closed");
          requestAnimationFrame(() => reopen.current?.focus());
        } else {
          setOverlayOpen(false);
        }
        if (hasHome) setSelection(null);
      },
    };
  }, [chart, selection, docked, trail, overlayOpen, hasHome, setDetailsOpen, announce]);

  // New details start at the top, not where the last ones were scrolled to.
  const key = selectionKey(selection);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [key]);

  const details = selection ? <Inspector key={key} selection={selection} /> : home?.content;
  const showOverlay = overlayOpen && !docked && selection !== null;

  return (
    <ChartContext value={state}>
      <div className="page" data-dock={dock ? (detailsOpen ? "open" : "closed") : undefined}>
        <div className="page-main">
          <PatientBar />
          <main>{children}</main>
          <Footer />
        </div>

        {dock && detailsOpen && (
          <aside
            ref={panel}
            className="inspector"
            aria-label={home ? home.title : "Details"}
            tabIndex={-1}
            data-details
            onKeyDown={(e) => {
              if (e.key === "Escape" && docked) state.close();
            }}
          >
            {details}
          </aside>
        )}
        {dock && !detailsOpen && (
          <button
            ref={reopen}
            type="button"
            className="inspector-rail"
            onClick={() => {
              setDetailsOpen(true);
              requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
            }}
          >
            <Icon name="panel" />
            <span>Show details</span>
          </button>
        )}
      </div>

      {showOverlay && (
        <Modal
          label={`Details for ${selectionTitle(chart, selection)}`}
          className="sheet"
          onClose={state.close}
        >
          <div className="sheet-body" data-details>
            {details}
          </div>
        </Modal>
      )}
    </ChartContext>
  );
}
