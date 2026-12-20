// QA run 27 B4: a stop's fixed hour is offered and saved on the 5-minute grid (the server refuses 09:58).
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { NO_STOP_HOURS } from "../../stopHours";
import { StopHoursEditor } from "./StopHours";
import { gridClock, onGrid } from "./stopHoursLabels";

describe("gridClock / onGrid", () => {
  it("rounds to the nearest 5 minutes", () => {
    expect(gridClock(9 * 60 + 58)).toBe("10:00");
    expect(gridClock(12 * 60 + 26)).toBe("12:25");
    expect(gridClock(6 * 60 + 38)).toBe("06:40");
    expect(onGrid("09:58")).toBe("10:00");
    expect(onGrid("23:59")).toBe("00:00");
    expect(onGrid("07:15")).toBe("07:15");
    expect(onGrid("")).toBe("");
  });
});

describe("StopHoursEditor (QA run 27 B4)", () => {
  it("prefills the shown hour on the grid and saves a typed hour on the grid", () => {
    const onApply = vi.fn();
    render(<StopHoursEditor hours={NO_STOP_HOURS} shownMinutes={9 * 60 + 58} onApply={onApply} onCancel={() => {}} />);
    fireEvent.click(screen.getByTestId("stop-hours-arrive"));
    const input = screen.getByTestId("stop-hours-time") as HTMLInputElement;
    expect(input.value).toBe("10:00");
    fireEvent.change(input, { target: { value: "12:26" } });
    fireEvent.click(screen.getByTestId("stop-hours-apply"));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ anchor: "arrive", time: "12:25" }));
  });
});
