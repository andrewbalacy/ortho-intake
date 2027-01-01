import { expect, it } from "vitest";
import { findTimes } from "@/lib/intake/capture/times";
import { SIMULATED_TODAY as TODAY } from "@/lib/simulation/today";

const read = (text: string) =>
  findTimes(text, TODAY).map(({ when, ask }) => (when.kind === "date" ? when.date : when.kind === "ago" ? `~${when.count ?? "?"} ${when.unit}` : "") + (ask ? "?" : ""));

it.each([
  ["slipped on ice yesterday", ["2026-12-29"]], ["fell last night", ["2026-12-29"]], ["fell this morning", ["2026-12-30"]],
  ["twisted it on sunday", ["2026-12-27"]], ["hurt since the 27th", ["2026-12-27"]], ["on december twenty ninth", ["2026-12-29"]],
  ["replaced november fourth", ["2026-11-04"]], ["on november 4, 2026", ["2026-11-04"]], ["since early november 2026", ["2026-11"]],
  ["since october", ["2026-10"]], ["inj 12/24", ["2026-12-24"]], ["pain 7/10", []], ["x 6 wks", ["~6 week"]], ["x2mos", ["~2 month"]],
  ["about three months ago", ["~3 month"]], ["for more than fifteen years", ["~15 year"]], ["x 10+ yrs", ["~10 year"]],
  ["a couple months ago", ["~2 month"]], ["x few mos", ["~? month"]], ["for years", ["~? year"]], ["for about a year", ["~1 year"]],
  ["for 2-3 weeks", ["~? week?"]], ["last week", ["~1 week?"]], ["sitting for ten minutes", []], ["may be stiff", []], ["takes 2 a day", []],
  ["an mri in 2024 and 2025", ["2024", "2025"]], ["hurt it last year", ["2025"]], ["two days ago", ["~2 day"]], ["on 1/15", ["2026-01-15"]],
])("%s", (text, times) => expect(read(text)).toEqual(times));
