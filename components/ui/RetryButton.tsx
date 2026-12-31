"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

// Asks the server for the page data again. What is on screen stays until it arrives.
export default function RetryButton() {
  const router = useRouter();
  const [retrying, startTransition] = useTransition();

  return (
    <button
      type="button"
      className="button"
      onClick={() => startTransition(() => router.refresh())}
      disabled={retrying}
    >
      {retrying ? "Loading…" : "Try again"}
    </button>
  );
}
