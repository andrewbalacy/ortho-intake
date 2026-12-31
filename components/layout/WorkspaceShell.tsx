"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { isWide, setLayout } from "@/lib/layout";
import { ShellContext, type ExplorerTarget, type Shell } from "./ShellContext";
import Sidebar, { PickerItem } from "./Sidebar";
import SourceSwitch from "./SourceSwitch";
import SyntheticLabel from "./SyntheticLabel";
import { useSource } from "./useSource";
import ViewNav from "./ViewNav";

interface Props {
  children: React.ReactNode;
  patientList: React.ReactNode;
}

const searchIn = (container: string) =>
  document.querySelector<HTMLInputElement>(`${container} input[type=search]`);

export default function WorkspaceShell({ children, patientList }: Props) {
  const patientId = useSearchParams().get("patient") ?? undefined;
  // About is not about a patient, so the directory gives up its place there.
  const aboutPatient = useSource().view !== "/about";
  const [pickerOpen, setPickerOpen] = useState(false);
  const [explorer, setExplorer] = useState<ExplorerTarget>({ type: "Patient", index: 0 });
  const [message, setMessage] = useState("");

  const shell = useMemo<Shell>(
    () => ({
      // Wide screens open the directory beside the record; others open it over the page.
      openPatientPicker: () => {
        if (!isWide() || !aboutPatient) return setPickerOpen(true);
        setLayout({ directory: "open" });
        searchIn("#directory")?.focus();
      },
      closePatientPicker: () => setPickerOpen(false),
      explorer,
      setExplorer,
      announce: setMessage,
    }),
    [explorer, aboutPatient],
  );

  // "/" or Ctrl/Cmd+K goes to patient search, wherever it is at this width.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof Element && e.target.closest("input, textarea, select");
      const shortcut = e.key === "/" ? !typing : e.key === "k" && (e.metaKey || e.ctrlKey);
      if (!shortcut || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      shell.openPatientPicker();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shell]);

  return (
    <ShellContext value={shell}>
      <div className="shell" data-directory-here={aboutPatient}>
        <Sidebar />
        {aboutPatient && (
          <aside
            id="directory"
            className="directory-panel"
            aria-label="Patients"
            onKeyDown={(e) => {
              if (e.key === "Escape" && !(e.target instanceof HTMLInputElement && e.target.value)) {
                e.stopPropagation();
                closeDirectory();
              }
            }}
          >
            <div className="panel-head">
              <h2>Patients</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Close patient directory"
                onClick={closeDirectory}
              >
                <Icon name="close" />
              </button>
            </div>
            <SourceSwitch />
            {patientList}
          </aside>
        )}

        <div className="shell-body">
          <SyntheticLabel strip />
          {/* Next.js treats a change of ?patient= as the same page: it keeps the old
              record on screen until the new one is ready, and keeps showing a previous
              error. The key makes each patient a fresh page, so loading.tsx appears at
              once and one patient's record or error never stands in for another's. */}
          <Fragment key={patientId}>{children}</Fragment>
          <ViewNav className="nav-bottom" patients={<PickerItem />} />
        </div>
      </div>

      {pickerOpen && (
        <Modal label="Choose a patient" className="picker" onClose={shell.closePatientPicker}>
          <div className="panel-head">
            <h2>Patients</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close patient directory"
              onClick={shell.closePatientPicker}
            >
              <Icon name="close" />
            </button>
          </div>
          <SourceSwitch />
          {patientList}
        </Modal>
      )}
      <div role="status" className="sr-only">
        {message}
      </div>
    </ShellContext>
  );
}

function closeDirectory() {
  setLayout({ directory: "closed" });
  document.querySelector<HTMLElement>(".directory-toggle")?.focus();
}
