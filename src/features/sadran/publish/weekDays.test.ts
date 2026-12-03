import { describe, expect, it } from "vitest";

import { dayListLabel, publishedDaysAhead, unpublishedDaysAhead, weekDayKeys } from "./weekDays";

describe("UP1 — a published week's days", () => {
  const week = { phase: "published", published_days: ["2026-12-07", "2026-12-08"] };

  it("lists the week's seven days from Sunday", () => {
    expect(weekDayKeys("2026-12-06")).toEqual(["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
  });

  it("the unpublished days from today on open for requests; the published ones from today on can go back to draft", () => {
    expect(unpublishedDaysAhead(week, "2026-12-06", "2026-12-09")).toEqual(["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
    expect(publishedDaysAhead(week, "2026-12-08")).toEqual(["2026-12-08"]);
    expect(unpublishedDaysAhead({ ...week, phase: "open" }, "2026-12-06", "2026-12-01")).toEqual([]);
  });

  it("names days with their weekday", () => {
    expect(dayListLabel(["2026-12-09", "2026-12-10"])).toBe("\u2068ד׳ 9.12\u2069, \u2068ה׳ 10.12\u2069");
  });
});
