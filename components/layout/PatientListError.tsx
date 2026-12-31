import StateMessage from "@/components/ui/StateMessage";

export default function PatientListError() {
  return (
    <div role="alert" className="directory-note">
      <StateMessage kind="failed" title="Patient list unavailable" />
    </div>
  );
}
