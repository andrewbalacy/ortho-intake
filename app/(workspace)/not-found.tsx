import ChoosePatient from "@/components/layout/ChoosePatient";
import { StatusGlyph } from "@/components/ui/Icon";

export default function PatientNotFound() {
  return (
    <main className="notice">
      <StatusGlyph kind="unknown" />
      <h1>Patient not found</h1>
      <p>The FHIR sandbox has no patient with this ID. Choose a patient from the list.</p>
      <div className="notice-actions">
        <ChoosePatient />
      </div>
    </main>
  );
}
