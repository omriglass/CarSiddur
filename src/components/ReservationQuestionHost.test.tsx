import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { askReservation } from "@/lib/reservationQuestion";
import { AppError } from "@/lib/rpc";

import { ReservationQuestionHost } from "./ReservationQuestionHost";

// DB3-R (REQ item 285): the one "the car is reserved at this time" dialog.
const error = new AppError("ride_over_reservation" as never, "x", undefined, JSON.stringify({
  reservation_id: "res-1", starts_at: "2026-12-07T07:00:00Z", ends_at: "2026-12-07T11:00:00Z", names: ["דנה"], can_keep: false,
}));

describe("ReservationQuestionHost", () => {
  it("shows the choices and answers with the one tapped", async () => {
    render(<ReservationQuestionHost />);
    let answer: Promise<unknown> | null = null;
    await act(async () => { answer = askReservation(error); });
    expect(screen.getByText(/דנה יקבלו הודעה\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "לצרף את דנה לנסיעה" }));
    await expect(answer).resolves.toEqual({ "res-1": "join" });
  });

  it("a second question while one is open answers the first one \"back\"", async () => {
    render(<ReservationQuestionHost />);
    let first: Promise<unknown> | null = null;
    await act(async () => { first = askReservation(error); });
    await act(async () => { void askReservation(error); });
    await expect(first).resolves.toBeNull();
  });
});
