import Bone from "@/components/ui/Bone";

const CARD = "bg-white rounded-xl border border-gray-100 shadow-sm";

// Mirrors the card layout of ExplorerView so the record settles into place.
export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading FHIR resources"
      className="p-4 md:p-6 space-y-4 md:space-y-5"
    >
      {/* Header */}
      <div className={`${CARD} px-5 py-5 md:px-8 md:py-7`}>
        <Bone className="h-4 w-44 mb-5" />
        <Bone className="h-9 md:h-11 w-full max-w-72" />
        <Bone className="mt-4 h-4 w-full max-w-xl" />
        <Bone className="mt-2 h-4 w-full max-w-sm" />
      </div>

      <div className="flex flex-col md:flex-row gap-4 md:gap-5 items-start">
        {/* Resource groups */}
        <div className={`${CARD} w-full md:w-56 md:shrink-0 py-5 px-3 space-y-2`}>
          <Bone className="h-2.5 w-24 mx-3 mb-3" />
          {[0, 1, 2, 3].map((i) => (
            <Bone key={i} className="h-12 rounded-lg" />
          ))}
        </div>

        {/* Detail panel */}
        <div className={`${CARD} w-full md:w-auto flex-1 min-w-0 p-5 md:p-8 space-y-5`}>
          <Bone className="h-4 w-20" />
          <Bone className="h-4 w-full max-w-xl" />
          <Bone className="h-4 w-full max-w-md" />
          <div className="border-t border-gray-100" />
          {[0, 1, 2, 3].map((i) => (
            <Bone key={i} className="h-4 w-full max-w-sm" />
          ))}
        </div>
      </div>
    </div>
  );
}
