"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useShell } from "@/components/layout/ShellContext";
import Modal from "@/components/ui/Modal";
import { DOCKED, useMedia } from "@/components/ui/useMedia";
import { buildChart, selectionKey, type Selection } from "@/lib/chart/chart";
import type { ChartData } from "@/types/chart";
import { ChartContext, type ChartState } from "./ChartContext";
import DetailsResizer from "./DetailsResizer";
import Footer from "./Footer";
import Inspector, { selectionTitle } from "./Inspector";
import PatientBar from "./PatientBar";

interface Props {
  data: ChartData;
  children: React.ReactNode;
}

// The frame every patient view shares: patient identity and allergy status on top, the
// view's content, and the details panel. The panel exists only while something is
// selected: beside the content on wide screens, over it elsewhere. Mounted once per
// patient, so no selection outlives a change of patient.
export default function ChartWorkspace({ data, children }: Props) {
  const { announce } = useShell();
  const chart = useMemo(() => buildChart(data), [data]);
  const docked = useMedia(DOCKED, true);

  const [selection, setSelection] = useState<Selection | null>(null);
  const [trail, setTrail] = useState<Selection[]>([]);
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const takesFocus = useRef(false);

  const state = useMemo<ChartState>(() => {
    const close = () => {
      setTrail([]);
      setSelection(null);
      if (!docked) return; // the dialog returns focus itself
      announce("Details closed");
      opener.current?.focus({ preventScroll: true });
    };
    return {
      chart,
      selection,
      docked,
      canGoBack: trail.length > 0,
      select(next, from) {
        const inPanel = from.currentTarget.closest("[data-details]") !== null;
        const same = selectionKey(next) === selectionKey(selection);
        if (same && !inPanel) return close(); // a second press puts the details away
        if (!same) setTrail(inPanel && selection ? [...trail, selection] : []);
        if (!inPanel) opener.current = from.currentTarget;
        // The keyboard follows the details. A mouse leaves focus in the list being read.
        takesFocus.current = inPanel || from.detail === 0;
        setSelection(next);
        if (docked) announce(`Details shown for ${selectionTitle(chart, next)}`);
      },
      back() {
        takesFocus.current = true;
        setSelection(trail[trail.length - 1]);
        setTrail(trail.slice(0, -1));
      },
      close,
    };
  }, [chart, selection, docked, trail, announce]);

  // New details start at the top, not where the last ones were scrolled to.
  const key = selectionKey(selection);
  useEffect(() => {
    if (!key) return;
    panel.current?.scrollTo(0, 0);
    if (takesFocus.current) panel.current?.focus({ preventScroll: true });
    takesFocus.current = false;
  }, [key]);

  // Escape closes the panel from anywhere on the page, unless something nearer uses it.
  useEffect(() => {
    if (!docked || !key) return;
    const onKey = (e: KeyboardEvent) => {
      const inField = e.target instanceof Element && e.target.closest("input, dialog");
      if (e.key === "Escape" && !inField && !e.defaultPrevented) state.close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [docked, key, state]);

  const details = selection && <Inspector key={key} selection={selection} />;

  return (
    <ChartContext value={state}>
      <div className="page" data-details-open={docked && details ? "" : undefined}>
        <div className="page-main">
          <PatientBar />
          <main>{children}</main>
          <Footer />
        </div>

        {docked && details && (
          <aside className="inspector" aria-label="Details">
            <DetailsResizer />
            <section
              ref={panel}
              className="inspector-scroll"
              aria-label={`Details for ${selectionTitle(chart, selection)}`}
              tabIndex={-1}
              data-details
            >
              {details}
            </section>
          </aside>
        )}
      </div>

      {!docked && details && (
        <Modal
          label={`Details for ${selectionTitle(chart, selection)}`}
          className="sheet"
          onClose={state.close}
        >
          <section ref={panel} className="inspector-scroll" tabIndex={-1} data-details>
            {details}
          </section>
        </Modal>
      )}
    </ChartContext>
  );
}
