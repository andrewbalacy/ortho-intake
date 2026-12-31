"use client";

import { Icon } from "@/components/ui/Icon";
import { MODE_KEY } from "@/lib/mode";

// The current mode lives on <html>, set before the first paint by the script in
// app/layout.tsx. Styles pick the icon of the current mode, so nothing here can disagree with the page.
function toggle() {
  const root = document.documentElement;
  const mode = root.dataset.mode === "dark" ? "light" : "dark";
  root.dataset.mode = mode;
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Storage can be blocked. The choice then lasts until the page is reloaded.
  }
}

// An icon button on phones, a full row in the sidebar.
export default function ModeToggle({ row = false }: { row?: boolean }) {
  return (
    <button
      type="button"
      className={`mode-toggle ${row ? "nav-item" : "icon-button"}`}
      onClick={toggle}
      aria-label="Theme, switch between light and dark"
    >
      <Icon name="sun" />
      <Icon name="moon" />
      {row && (
        <>
          <span className="nav-label">Theme</span>
          <span className="tip" aria-hidden="true">
            Theme
          </span>
        </>
      )}
    </button>
  );
}
