"use client";

interface Props {
  label: string;
  error: Error & { digest?: string };
  retry: () => void;
}

export default function LoadError({ label, error, retry }: Props) {
  return (
    <div role="alert" className="px-5 pt-8 md:px-12 md:pt-14">
      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-gray-400 mb-4">
        {label}
      </p>
      <h1 className="text-2xl font-semibold text-gray-900 mb-3">
        Unable to reach FHIR sandbox
      </h1>
      {/* error.message is not shown: production builds replace it with a generic
          React message. The digest matches the entry in the server logs. */}
      <p className="text-sm text-gray-500 mb-1 max-w-md">
        The patient record could not be loaded. The sandbox may be slow or
        temporarily unavailable.
      </p>
      {error.digest && (
        <p className="text-[11px] font-mono text-gray-400">ref: {error.digest}</p>
      )}
      <button
        onClick={retry}
        className="mt-5 text-sm font-medium text-brand underline underline-offset-2"
      >
        Try again
      </button>
    </div>
  );
}
