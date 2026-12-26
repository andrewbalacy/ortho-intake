import Bone from "@/components/ui/Bone";

const CARD = "bg-white rounded-xl border border-gray-100 shadow-sm";

// Mirrors the card layout of page.tsx so the record settles into place.
export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading patient record"
      className="p-4 md:p-6 space-y-4 md:space-y-5"
    >
      {/* Patient hero */}
      <div className={`${CARD} px-5 py-5 md:px-8 md:py-7`}>
        <Bone className="h-4 w-44 mb-6" />
        <div className="flex items-start gap-6">
          <Bone className="w-16 h-16 rounded-full flex-shrink-0" />
          <div className="flex-1 min-w-0 space-y-4">
            <Bone className="h-9 md:h-11 w-full max-w-72" />
            <Bone className="h-4 w-full max-w-96" />
            <Bone className="h-8 w-full max-w-64" />
          </div>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${CARD} px-5 py-4 flex items-start gap-4`}>
            <Bone className="w-9 h-9 rounded-lg flex-shrink-0" />
            <div className="flex-1 space-y-2 pt-1">
              <Bone className="h-2.5 w-full max-w-20" />
              <Bone className="h-4 w-full max-w-28" />
            </div>
          </div>
        ))}
      </div>

      {/* Briefing */}
      <div className={`${CARD} px-7 py-6 flex items-start gap-4`}>
        <Bone className="w-9 h-9 rounded-lg flex-shrink-0" />
        <div className="flex-1 space-y-4 pt-1">
          <Bone className="h-3 w-36" />
          <Bone className="h-4 w-full max-w-md" />
          <Bone className="h-4 w-full max-w-lg" />
          <Bone className="h-4 w-full max-w-sm" />
        </div>
      </div>

      {/* Clinical cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`${CARD} px-6 py-5 space-y-4`}>
            <div className="flex items-center gap-3">
              <Bone className="w-8 h-8 rounded-lg" />
              <Bone className="h-3 w-28" />
            </div>
            <Bone className="h-4 w-4/5" />
            <Bone className="h-4 w-3/5" />
            <Bone className="h-4 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}
