"use client";

import ChoosePatient from "@/components/layout/ChoosePatient";
import SyntheticLabel from "@/components/layout/SyntheticLabel";
import { useSource } from "@/components/layout/useSource";
import { StatusGlyph } from "./Icon";

interface Props {
  error: Error & { digest?: string };
  retry: () => void;
}

export default function LoadError({ error, retry }: Props) {
  const { simulated } = useSource();
  return (
    <main className="notice">
      <SyntheticLabel />
      <div role="alert">
        <StatusGlyph kind="failed" />
        <h1>{simulated ? "Unable to open the simulation" : "Unable to reach FHIR sandbox"}</h1>
        {/* error.message is not shown: production builds replace it with a generic
            React message. The digest matches the entry in the server logs. */}
        <p>
          The patient record could not be loaded, so nothing can be concluded about it.
          {!simulated && " The sandbox may be slow or temporarily unavailable."}
        </p>
        {error.digest && <p className="mono">ref: {error.digest}</p>}
      </div>
      <div className="notice-actions">
        <button type="button" className="button" onClick={retry}>
          Try again
        </button>
        <ChoosePatient />
      </div>
    </main>
  );
}
