"use client";

import LoadError from "@/components/ui/LoadError";

export default function Error(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <LoadError label="FHIR Explorer · Connection Error" {...props} />;
}
