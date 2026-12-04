import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { he } from "@/i18n/he";

import { RideRoute } from "./RideRoute";

// RM1 (owner 2026-12-04): a place kept on the ride for someone who left it, which nobody on it needs now, stays on
// the route - greyed, with "אולי כבר לא צריך".
describe("RideRoute — a kept place nobody needs", () => {
  const point = (position: number, name: string, kind: string, extra: Record<string, unknown> = {}) =>
    ({ leg: "out", position, place_id: name, name, kind, request_id: "r", eta: null, ...extra });

  it("marks only the place nobody needs", () => {
    render(<RideRoute route={[
      point(0, "נבו", "origin"),
      point(1, "עין שמר", "stop", { maybe_unneeded: true }),
      point(2, "חיפה", "destination"),
    ]} />);
    const marks = screen.getAllByTestId("route-maybe-unneeded");
    expect(marks).toHaveLength(1);
    expect(marks[0]!.textContent).toContain(he.rideRoute.maybeUnneeded);
    expect(marks[0]!.closest("li")?.textContent).toContain("עין שמר");
  });
});
