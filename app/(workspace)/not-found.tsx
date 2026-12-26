export default function PatientNotFound() {
  return (
    <div className="px-5 pt-8 md:px-12 md:pt-14">
      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-gray-400 mb-4">
        No Record
      </p>
      <h1 className="text-2xl font-semibold text-gray-900 mb-3">Patient not found</h1>
      <p className="text-sm text-gray-500 max-w-md">
        The FHIR sandbox has no patient with this ID. Choose a patient from the list.
      </p>
    </div>
  );
}
