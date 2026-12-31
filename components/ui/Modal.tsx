"use client";

import { useEffect, useRef } from "react";

interface Props {
  label: string;
  className: string;
  onClose: () => void;
  children: React.ReactNode;
}

// Rendered only while open. The native dialog keeps focus inside, closes on Escape and
// returns focus to the control that opened it.
export default function Modal({ label, className, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    // Ready to type, except where that would raise a keyboard over the list.
    if (!matchMedia("(pointer: coarse)").matches) dialog.querySelector("input")?.focus();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={`modal ${className}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // the backdrop
      }}
    >
      {children}
    </dialog>
  );
}
