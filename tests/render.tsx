import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";
import ExplorerView from "@/components/explorer/ExplorerView";
import HistoryView from "@/components/history/HistoryView";
import OverviewView from "@/components/overview/OverviewView";
import type { ChartData } from "@/types/chart";

// The views read the URL and refresh through the router, which only exist in the app.
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  usePathname: () => "/",
  useRouter: () => ({ refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

// What the server sends, before any interaction.
export const renderOverview = (data: ChartData) => renderToStaticMarkup(<OverviewView data={data} />);
export const renderHistory = (data: ChartData) => renderToStaticMarkup(<HistoryView data={data} />);
export const renderExplorer = (data: ChartData) => renderToStaticMarkup(<ExplorerView data={data} />);

// The text of one <section>, found by class name.
export function section(html: string, className: string): string {
  const match = new RegExp(`<section class="[^"]*\\b${className}\\b[^"]*"`).exec(html);
  if (!match) throw new Error(`No section "${className}"`);
  const end = html.indexOf("</section>", match.index);
  return html
    .slice(match.index, end)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/&#x27;/g, "'");
}

// All text of a page or part of one, as it reads.
export const textOf = (html: string): string =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/&#x27;/g, "'");
