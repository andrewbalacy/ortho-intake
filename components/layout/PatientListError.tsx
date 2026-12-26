"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

export default function PatientListError() {
  const router = useRouter();
  const [retrying, startTransition] = useTransition();

  return (
    <div role="alert" className="px-2 text-[11px] text-gray-500">
      <p>Patient list unavailable.</p>
      <button
        onClick={() => startTransition(() => router.refresh())}
        disabled={retrying}
        className="mt-1 font-medium text-brand underline underline-offset-2"
      >
        {retrying ? "Loading…" : "Try again"}
      </button>
    </div>
  );
}
