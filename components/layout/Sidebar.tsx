"use client";

import { useState } from "react";
import { CategoryIcon, Icon } from "@/components/ui/Icon";
import { setLayout } from "@/lib/layout";
import Logo from "./Logo";
import ModeToggle from "./ModeToggle";
import ViewNav from "./ViewNav";
import { useShell } from "./ShellContext";
import { useLayout } from "./useLayout";
import { useSource } from "./useSource";

// Every destination, as icons with labels or as icons alone. Collapsed items keep their
// accessible names and show them as tooltips on hover and focus.
export default function Sidebar() {
  const { nav } = useLayout();
  const [tipsOff, setTipsOff] = useState(false); // Escape puts a tooltip away
  const expanded = nav === "expanded";

  return (
    <aside
      className="sidebar"
      aria-label="Navigation"
      data-tips={tipsOff ? "off" : undefined}
      onKeyDown={(e) => {
        if (e.key === "Escape") setTipsOff(true);
      }}
      onPointerLeave={() => setTipsOff(false)}
      onBlur={() => setTipsOff(false)}
    >
      <Logo />
      <ViewNav className="nav-side" patients={<PatientsItem />} />
      <div className="sidebar-foot">
        <ModeToggle row />
        <button
          type="button"
          className="nav-item"
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse navigation" : "Expand navigation"}
          onClick={() => setLayout({ nav: expanded ? "collapsed" : "expanded" })}
        >
          <Icon name={expanded ? "collapseNav" : "expandNav"} />
          <span className="nav-label">Collapse</span>
          <span className="tip" aria-hidden="true">
            Expand
          </span>
        </button>
      </div>
    </aside>
  );
}

// Opens the patient directory beside the navigation, or over the page on tablets.
function PatientsItem() {
  const { directory } = useLayout();
  const { view } = useSource();
  const open = directory === "open";
  if (view === "/about") return <PickerItem />;
  return (
    <>
      <button
        type="button"
        className="nav-item directory-toggle is-patients wide-only"
        aria-label="Patients"
        aria-expanded={open}
        aria-controls="directory"
        onClick={() => setLayout({ directory: open ? "closed" : "open" })}
      >
        <CategoryIcon of="patients" />
        <span className="nav-label">Patients</span>
        <Icon name={open ? "prev" : "next"} />
        <span className="tip" aria-hidden="true">
          {open ? "Hide patients" : "Patients"}
        </span>
      </button>
      <PickerItem className="narrow-only" />
    </>
  );
}

export function PickerItem({ className = "" }: { className?: string }) {
  const { openPatientPicker } = useShell();
  return (
    <button
      type="button"
      className={`nav-item is-patients ${className}`}
      aria-label="Patients"
      aria-haspopup="dialog"
      onClick={openPatientPicker}
    >
      <CategoryIcon of="patients" />
      <span className="nav-label">Patients</span>
      <span className="tip" aria-hidden="true">
        Patients
      </span>
    </button>
  );
}
