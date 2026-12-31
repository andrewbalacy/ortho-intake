"use client";

import { useLayout } from "@/components/layout/useLayout";
import { DETAILS_WIDTH, setLayout } from "@/lib/layout";

const { min, max, standard } = DETAILS_WIDTH;
const clamp = (width: number) => Math.round(Math.min(max, Math.max(min, width)));

// The left edge of the details panel. Drag it, use the arrow keys, or double-click to go
// back to the standard width.
export default function DetailsResizer() {
  const { detailsWidth } = useLayout();

  function onKeyDown(e: React.KeyboardEvent) {
    const width = {
      ArrowLeft: detailsWidth + 16,
      ArrowRight: detailsWidth - 16,
      Home: max,
      End: min,
    }[e.key];
    if (width === undefined) return;
    e.preventDefault();
    setLayout({ detailsWidth: clamp(width) });
  }

  return (
    <div
      className="resizer"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Details panel width"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={detailsWidth}
      aria-valuetext={`${detailsWidth} pixels`}
      onKeyDown={onKeyDown}
      onDoubleClick={() => setLayout({ detailsWidth: standard })}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        setLayout({ detailsWidth: clamp(window.innerWidth - e.clientX) }, false);
      }}
      onPointerUp={() => setLayout({ detailsWidth })}
    />
  );
}
