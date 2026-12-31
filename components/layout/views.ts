import type { IconName } from "@/components/ui/Icon";

// Every view of the workspace, in navigation order. Only built views belong here.
export const VIEWS: Array<{ href: string; label: string; short: string; icon: IconName }> = [
  { href: "/", label: "Patient Intake", short: "Intake", icon: "intake" },
  { href: "/history", label: "Patient History", short: "History", icon: "history" },
  { href: "/fhir-explorer", label: "FHIR Explorer", short: "FHIR", icon: "explorer" },
  { href: "/about", label: "About", short: "About", icon: "about" },
];

// ?patient= is the only record of which patient is selected, so every link carries it.
export const viewHref = (href: string, patientId?: string | null): string =>
  patientId ? `${href}?patient=${encodeURIComponent(patientId)}` : href;
