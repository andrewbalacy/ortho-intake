import ChoosePatient from "@/components/layout/ChoosePatient";
import SyntheticLabel from "@/components/layout/SyntheticLabel";
import { StatusGlyph } from "@/components/ui/Icon";

export default function PatientNotFound() {
  return (
    <main className="notice">
      <SyntheticLabel />
      <StatusGlyph kind="unknown" />
      <h1>Patient not found</h1>
      <p>The FHIR sandbox has no patient with this ID. Choose a patient from the list.</p>
      <div className="notice-actions">
        <ChoosePatient />
      </div>
    </main>
  );
}
