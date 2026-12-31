"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import Logo from "./Logo";
import ModeToggle from "./ModeToggle";
import SyntheticLabel from "./SyntheticLabel";
import ViewNav from "./ViewNav";
import { ShellContext, type ExplorerTarget, type Shell } from "./ShellContext";

interface Props {
  children: React.ReactNode;
  patientList: React.ReactNode;
}

export default function WorkspaceShell({ children, patientList }: Props) {
  const patientId = useSearchParams().get("patient") ?? undefined;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [explorer, setExplorer] = useState<ExplorerTarget>({ type: "Patient", index: 0 });
  const [message, setMessage] = useState("");

  const shell = useMemo<Shell>(
    () => ({
      openPatientPicker: () => setPickerOpen(true),
      closePatientPicker: () => setPickerOpen(false),
      detailsOpen,
      setDetailsOpen,
      explorer,
      setExplorer,
      announce: setMessage,
    }),
    [detailsOpen, explorer],
  );

  // "/" or Ctrl/Cmd+K goes to patient search, wherever it is at this width.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof Element && e.target.closest("input, textarea, select");
      const shortcut = e.key === "/" ? !typing : e.key === "k" && (e.metaKey || e.ctrlKey);
      if (!shortcut || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      const search = document.querySelector<HTMLInputElement>(".sidebar input[type=search]");
      if (search?.checkVisibility()) search.focus();
      else setPickerOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <ShellContext value={shell}>
      <div className="shell">
        <aside className="sidebar" aria-label="Patients">
          <Logo />
          {patientList}
        </aside>

        <div className="shell-body">
          <SyntheticLabel strip />
          <header className="topbar">
            <Logo />
            <ViewNav className="nav-top" />
            <SyntheticLabel />
            <ModeToggle />
          </header>
          {/* Next.js treats a change of ?patient= as the same page: it keeps the old
              record on screen until the new one is ready, and keeps showing a previous
              error. The key makes each patient a fresh page, so loading.tsx appears at
              once and one patient's record or error never stands in for another's. */}
          <Fragment key={patientId}>{children}</Fragment>
          <ViewNav className="nav-bottom" />
        </div>
      </div>

      {pickerOpen && (
        <Modal label="Choose a patient" className="picker" onClose={shell.closePatientPicker}>
          <button
            type="button"
            className="round picker-close"
            aria-label="Close patient list"
            onClick={shell.closePatientPicker}
          >
            <Icon name="close" />
          </button>
          {patientList}
        </Modal>
      )}
      <div role="status" className="sr-only">
        {message}
      </div>
    </ShellContext>
  );
}
