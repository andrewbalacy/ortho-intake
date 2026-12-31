import type { Category, IconName } from "@/components/ui/Icon";

// Every view of the workspace, in navigation order. Only built views belong here.
export const VIEWS: Array<{
  href: string;
  label: string;
  short: string;
  icon?: IconName;
  category?: Category;
  simulated?: true; // only a simulated patient has a visit today
}> = [
  { href: "/visit", label: "Today’s Visit", short: "Visit", icon: "visit", simulated: true },
  { href: "/", label: "Chart Overview", short: "Overview", icon: "overview" },
  { href: "/history", label: "Patient History", short: "History", category: "history" },
  { href: "/fhir-explorer", label: "FHIR Explorer", short: "FHIR", category: "fhir" },
  { href: "/about", label: "About", short: "About", icon: "about" },
];

// ?patient= is the only record of which patient is selected, so every link carries it.
export const viewHref = (href: string, patientId?: string | null): string =>
  patientId ? `${href}?patient=${encodeURIComponent(patientId)}` : href;
