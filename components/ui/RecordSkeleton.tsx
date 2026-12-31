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
            <Bone className="h-6 w-48 max-w-full" />
            <Bone className="mt-1 h-4 w-72 max-w-full" />
          </div>
          <div className="phone-only patient-mode">
            <ModeToggle />
          </div>
          <Bone className="h-11 w-72" />
        </div>
        <div role="status" aria-label={label} className="skeleton">
          <p>{label}</p>
          <Bone className="h-40" />
          <Bone className="h-64" />
          <Bone className="h-64" />
        </div>
      </div>
    </main>
  );
}
