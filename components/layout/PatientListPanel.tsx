import PatientList from "./PatientList";
import PatientListError from "./PatientListError";
import { fetchPatientList } from "@/lib/fhir/service";
import { sandbox, type FhirSource } from "@/lib/fhir/source";

// A failed list must not take the open record down with it, so the failure is
// shown here instead of being thrown to the page's error boundary.
export default async function PatientListPanel({ source = sandbox }: { source?: FhirSource }) {
  const list = await fetchPatientList(source).catch((error: unknown) => {
    console.error("Patient list failed to load", error);
    return null;
  });

  if (!list) return <PatientListError />;
  return <PatientList patients={list.patients} defaultPatientId={list.defaultPatientId} />;
}
