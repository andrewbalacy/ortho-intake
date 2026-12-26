import Bone from "@/components/ui/Bone";

export default function PatientListSkeleton() {
  return (
    <div role="status" aria-label="Loading patients" className="space-y-0.5">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex items-center gap-2.5 px-2 py-2">
          <Bone className="w-7 h-7 rounded-full flex-shrink-0" />
          <div className="flex-1 space-y-1.5">
            <Bone className="h-3 w-24" />
            <Bone className="h-2 w-14" />
          </div>
        </div>
      ))}
    </div>
  );
}
