import { describe, expect, it } from "vitest";

import { he } from "@/i18n/he";

import { askReservation, isReservationQuestion, registerReservationAsker, reservationPrompt } from "./reservationQuestion";
import { AppError } from "./rpc";

// DB3-R (REQ item 285, owner-approved wordings 2026-12-04): the question for a שמירת זמן in the way of a ride.
const base = { reservation_id: "res-1", starts_at: "2026-12-07T07:00:00Z", ends_at: "2026-12-07T11:00:00Z", version: 1 };
const refusal = (detail: object, code = "ride_over_reservation") => new AppError(code as never, "x", undefined, JSON.stringify(detail));

describe("reservationPrompt", () => {
  it("an empty reservation: keep / shorten (what stays) / remove, nobody told", () => {
    const prompt = reservationPrompt(refusal({ ...base, notes: "טסט", can_keep: true, names: [],
      before: ["2026-12-07T07:00:00Z", "2026-12-07T08:00:00Z"], after: null }))!;
    expect(prompt.key).toBe("res-1");
    expect(prompt.title).toBe(he.reservationQuestion.title);
    expect(prompt.body).toContain("(טסט)");
    expect(prompt.body).toContain("לשבץ בכל זאת?");
    expect(prompt.told).toBeNull();
    expect(prompt.choices.map((c) => c.answer)).toEqual(["keep", "shorten", "remove"]);
    expect(prompt.choices[1]!.label).toContain("תישאר");
    expect(prompt.choices[2]!.label).toBe(he.reservationQuestion.remove);
  });

  it("a named reservation: join / cancel, the people named and told", () => {
    const prompt = reservationPrompt(refusal({ ...base, notes: null, can_keep: false, names: ["דנה", "יוסי"] }))!;
    expect(prompt.title).toBe("הרכב שמור בזמן הזה ל-דנה ו-יוסי");
    expect(prompt.told).toBe("דנה ו-יוסי יקבלו הודעה.");
    expect(prompt.choices.map((c) => c.answer)).toEqual(["join", "remove"]);
    expect(prompt.choices[0]!.label).toBe("לצרף את דנה ו-יוסי לנסיעה");
    expect(prompt.choices[1]).toMatchObject({ label: he.reservationQuestion.cancelNamed, destructive: true });
  });

  it("a split: both parts that stay are named", () => {
    const prompt = reservationPrompt(refusal({ ...base, can_keep: false, names: [],
      before: ["2026-12-07T07:00:00Z", "2026-12-07T08:00:00Z"], after: ["2026-12-07T10:00:00Z", "2026-12-07T11:00:00Z"] }))!;
    expect(prompt.choices.map((c) => c.answer)).toEqual(["shorten", "remove"]);
    expect(prompt.choices[0]!.label).toContain(" ו-");
  });

  it("a new empty reservation over rides names them and keeps on yes", () => {
    const prompt = reservationPrompt(refusal({ rides: [{ ride_id: "r1", name: "דנה", starts_at: base.starts_at, ends_at: base.ends_at }] },
      "reservation_over_rides"))!;
    expect(prompt.key).toBe("rides");
    expect(prompt.body).toContain("דנה");
    expect(prompt.choices).toEqual([{ answer: "keep", label: he.reservationQuestion.overRidesConfirm }]);
  });

  it("no detail: not a question", () => {
    expect(isReservationQuestion(new AppError("ride_over_reservation" as never, "x"))).toBe(false);
    expect(reservationPrompt(new AppError("ride_maintenance" as never, "x"))).toBeNull();
  });
});

describe("askReservation", () => {
  it("never goes ahead without a dialog; an answer goes under the reservation's id", async () => {
    const error = refusal({ ...base, can_keep: true, names: [] });
    await expect(askReservation(error)).resolves.toBeNull();
    registerReservationAsker(async () => "keep");
    await expect(askReservation(error)).resolves.toEqual({ "res-1": "keep" });
    registerReservationAsker(async () => null);
    await expect(askReservation(error)).resolves.toBeNull();
    registerReservationAsker(null);
  });
});
