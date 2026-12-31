import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";
import { ChartContext } from "@/components/chart/ChartContext";
import Inspector from "@/components/chart/Inspector";
import ExplorerView from "@/components/explorer/ExplorerView";
import HistoryView from "@/components/history/HistoryView";
import OverviewView from "@/components/overview/OverviewView";
import { buildChart, type Selection } from "@/lib/chart/chart";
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

// The details panel for one selection, as text.
export function renderDetails(data: ChartData, selection: Selection): string {
  const noop = () => {};
  const state = {
    chart: buildChart(data),
    selection,
    select: noop,
    docked: true,
    canGoBack: false,
    back: noop,
    close: noop,
  };
  return textOf(
    renderToStaticMarkup(
      <ChartContext value={state}>
        <Inspector selection={selection} />
      </ChartContext>,
    ),
  );
}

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
