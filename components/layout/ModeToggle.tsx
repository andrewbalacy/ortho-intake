"use client";

import { Icon } from "@/components/ui/Icon";
import { MODE_KEY } from "@/lib/mode";

// The current mode lives on <html>, set before the first paint by the script in
// app/layout.tsx. Styles pick the icon, so nothing here can disagree with the page.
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

export default function ModeToggle() {
  return (
    <button
      type="button"
      className="round mode-toggle"
      onClick={toggle}
      aria-label="Switch between light and dark mode"
      title="Switch between light and dark mode"
    >
      <Icon name="sun" />
      <Icon name="moon" />
    </button>
  );
}
