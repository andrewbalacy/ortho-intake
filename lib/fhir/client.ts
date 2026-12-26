const BASE_URL =
  process.env.FHIR_BASE_URL ?? "https://r4.smarthealthit.org";

const TIMEOUT_MS = Number(process.env.FHIR_TIMEOUT_MS) || 10_000;

export class FHIRClientError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "FHIRClientError";
  }
}

export async function fhirFetch<T>(path: string): Promise<T> {
  // Covers reading the body too. Without a limit, a stalled sandbox leaves the
  // page loading until the hosting platform kills the request.
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { Accept: "application/fhir+json" },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new FHIRClientError(
      res.status,
      `FHIR ${res.status}: ${path}`,
    );
  }

  return res.json() as Promise<T>;
}
