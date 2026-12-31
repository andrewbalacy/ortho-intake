import Logo from "@/components/layout/Logo";
import ModeToggle from "@/components/layout/ModeToggle";
import Bone from "./Bone";

// Takes the place of a record while it loads: the patient bar, then the view's cards.
export default function RecordSkeleton({ label }: { label: string }) {
  return (
    <main className="page">
      <div className="page-main">
        <div className="patient-bar">
          <div className="phone-only">
            <Logo markOnly />
          </div>
          <div className="patient-id" aria-hidden="true">
            <Bone className="h-8 w-56 max-w-full rounded-lg" />
            <Bone className="mt-2 h-5 w-72 max-w-full rounded-lg" />
          </div>
          <div className="phone-only patient-mode">
            <ModeToggle />
          </div>
          <Bone className="allergy-status h-15 w-80" />
        </div>
        <div role="status" aria-label={label} className="skeleton">
          <p>{label}</p>
          <Bone className="h-48 rounded-2xl" />
          <Bone className="h-72 rounded-2xl" />
          <Bone className="h-72 rounded-2xl" />
        </div>
      </div>
    </main>
  );
}
