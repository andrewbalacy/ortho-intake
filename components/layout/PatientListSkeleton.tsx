import Bone from "@/components/ui/Bone";

export default function PatientListSkeleton() {
  return (
    <div role="status" aria-label="Loading patients" className="directory">
      <Bone className="h-11 rounded-full" />
      {Array.from({ length: 8 }, (_, i) => (
        <Bone key={i} className="h-10 rounded-xl" />
      ))}
    </div>
  );
}
