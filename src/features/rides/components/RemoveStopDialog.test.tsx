import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { he, tv } from "@/i18n/he";

import { RemoveStopDialog } from "./RemoveStopDialog";

const mutate = vi.hoisted(() => vi.fn());
vi.mock("../hooks", () => ({
  useRideStopRemovePreviewQuery: () => ({
    isLoading: false,
    data: {
      version: 3,
      place: "רכבת חדרה",
      riders: [
        { id: "added:p1:out:off", name: "נגה", side: "off", leg: "out", keep_place: "רעננה" },
        { id: "rider:guest:1:return:on", name: "דני", side: "on", leg: "return", keep_place: "רעננה" },
      ],
      notify: ["נגה", "דני"],
    },
  }),
  useRemoveRideStopMutation: () => ({ mutate, isPending: false }),
}));

// REQ item 289 (owner 2026-12-09): a removed stop's riders, one row each - kept for the way by default, or taken off it.
describe("RemoveStopDialog", () => {
  it("asks about each rider, keeps them by default, and sends only the ones taken off", () => {
    render(
      <RemoveStopDialog open onOpenChange={() => {}} rideId="r" expectedVersion={3} departmentId="d" weekStart="2026-12-06"
        target={{ leg: "out", name: "רכבת חדרה", place: { placeId: null, placeText: "רכבת חדרה" } }} />,
    );
    expect(screen.getByText(tv("rideStop.riderOff", { name: "נגה", place: "רכבת חדרה" }))).toBeTruthy();
    expect(screen.getByText(tv("rideStop.riderOn", { name: "דני", place: "רכבת חדרה" }))).toBeTruthy();
    expect(screen.getByText(tv("rideStop.keepOff", { place: "רעננה" }))).toBeTruthy();
    expect(screen.getByText(tv("rideStop.keepOn", { place: "רעננה" }))).toBeTruthy();
    const keep = screen.getAllByTestId("remove-stop-keep");
    expect(keep.every((chip) => chip.getAttribute("aria-pressed") === "true")).toBe(true);
    expect(screen.getByText(he.rideStop.dropOut)).toBeTruthy();
    expect(screen.getByText(he.rideStop.dropReturn)).toBeTruthy();

    fireEvent.click(screen.getAllByTestId("remove-stop-drop")[1] as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: he.rideStop.removeSubmit }));
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ leg: "out", remove: ["rider:guest:1:return:on"], place: { placeId: null, placeText: "רכבת חדרה" } }),
      expect.anything(),
    );
  });
});
