import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { he, tv } from "@/i18n/he";

import type { RidePerson } from "../ridePeople";
import { RidePassengersList } from "./RidePassengersList";

vi.mock("../hooks", () => ({
  useRemoveRidePassengerMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useSetRidePersonPartMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useRideStretchesQuery: () => ({ data: undefined }),
  useRideOffRouteMarksQuery: () => ({ data: undefined }),
  useLeaveRideAsGuestMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useSetRideDriverFromPeopleMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useRideDriverChoicesQuery: () => ({ data: choicesMock.current }),
}));
const choicesMock = vi.hoisted(() => ({ current: undefined as undefined | { available: boolean; people: Record<string, string | null>; told?: boolean } }));

const person = (key: string, source: RidePerson["source"], name: string): RidePerson => ({
  key, source, request_id: null, ride_passenger_id: null, person_id: null, child_id: null,
  display_name: name, seat_kind: "adult", added_by: null, removable: source !== "driver", leg: "both",
});
const people = [
  person("driver:d", "driver", "דנה"), person("req:r2", "requester", "גיל"), person("comp:r2:p", "companion", "רותי"),
  person("child:r2:c", "child", "נועם"), person("added:a", "added", "אורח"),
];
const openFor = (name: string) => screen.queryByRole("button", { name: tv("addPassengers.openAriaLabel", { name }) });
const editFor = (name: string) => screen.queryByRole("button", { name: tv("addPassengers.editAriaLabel", { name }) });
const route = [
  { leg: "out", position: 0, place_id: "a", kind: "origin", name: "נבו", request_id: "r2", eta: null },
  { leg: "out", position: 1, place_id: "b", kind: "destination", name: "חיפה", request_id: "r2", eta: null },
];

// Owner 2026-12-03 (parity): no ✕ or button on any row - a name opens the dialog, the actions are inside it.
describe("RidePassengersList — every row the same", () => {
  it("no row carries a ✕; the people who can be taken off open on tap", () => {
    choicesMock.current = undefined;
    render(<RidePassengersList rideId="r" expectedVersion={1} people={people} served={[]} canManagePeople />);
    expect(screen.queryByRole("button", { name: tv("addPassengers.removeAriaLabel", { name: "גיל" }) })).toBeNull();
    for (const name of ["גיל", "רותי", "נועם", "אורח"]) expect(openFor(name)).not.toBeNull();
    expect(openFor("דנה")).toBeNull();
    fireEvent.click(openFor("גיל") as HTMLElement);
    expect(screen.getByTestId("ride-person-remove")).toBeTruthy();
  });

  it("a merged ride: requester and companion rows have no removal; children and added people do", () => {
    choicesMock.current = undefined;
    render(<RidePassengersList rideId="r" expectedVersion={1} people={people} served={[]} canManagePeople requestRowsLocked />);
    expect(openFor("גיל")).toBeNull();
    expect(openFor("רותי")).toBeNull();
    expect(openFor("נועם")).not.toBeNull();
    expect(openFor("אורח")).not.toBeNull();
  });

  // REQ item 246 h: with the ride's route, a companion / child / added person opens "איזה חלק מהנסיעה?"
  it("with a route, companion / child / added rows open the parts dialog", () => {
    choicesMock.current = undefined;
    render(<RidePassengersList rideId="r" expectedVersion={1} people={people} served={[]} canManagePeople route={route} />);
    for (const name of ["רותי", "נועם", "אורח"]) expect(editFor(name)).not.toBeNull();
    expect(openFor("גיל")).not.toBeNull();
  });

  // REQ item 246 h (phase 2d): my own row as a guest on someone else's ride has "לצאת מהנסיעה" inside its dialog.
  it("a guest's own row: the dialog offers to leave", () => {
    choicesMock.current = undefined;
    const guest = { ...person("req:g", "requester", "גיל"), request_id: "g", person_id: "me" };
    const main = { ...person("driver:d", "driver", "דנה"), request_id: "r2" };
    const served = [{ request_id: "r2", role: "driver" }, { request_id: "g", role: "passenger" }] as never;
    render(<RidePassengersList rideId="r" expectedVersion={1} people={[main, guest]} served={served} viewerId="me" />);
    fireEvent.click(openFor("גיל") as HTMLElement);
    expect(screen.getByTestId("ride-guest-leave")).toBeTruthy();
  });
});

// WH1 (REQ item 282): tap any member's name → "הגדרה כנהג/ת"; greyed with the reason when they cannot drive.
describe("RidePassengersList — set as driver", () => {
  const withIds = [
    { ...person("driver:d", "driver", "ירדן"), person_id: "d" },
    { ...person("req:r2", "requester", "גיל"), person_id: "g", request_id: "r2" },
    { ...person("added:a", "added", "שחר"), person_id: "s", leg: "out" as const },
  ];
  it("a requester's name opens the action; the out-only rider sees why not", () => {
    choicesMock.current = { available: true, people: { "driver:d": "already_driver", "req:r2": null, "added:a": "one_leg_out" }, told: true };
    render(<RidePassengersList rideId="r" expectedVersion={1} people={withIds} served={[]} canManagePeople viewerId="s" />);
    fireEvent.click(openFor("גיל") as HTMLElement);
    const action = screen.getByTestId("ride-person-set-driver");
    expect((action as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(action);
    expect(screen.getByText(tv("addPassengers.setDriver.confirmTitle", { name: "גיל" }))).toBeTruthy();
    expect(screen.getByText(tv("addPassengers.setDriver.oldStays", { name: "ירדן" }))).toBeTruthy();
  });
  it("no action when the server says it is not available and nothing else can be done", () => {
    choicesMock.current = { available: false, people: {} };
    render(<RidePassengersList rideId="r" expectedVersion={1} people={withIds} served={[]} />);
    expect(openFor("גיל")).toBeNull();
  });
});

// RM1 (U3, owner 2026-12-04): my own "+ נוסעים" row offers "לצאת מהנסיעה", not "הסרה מהנסיעה".
describe("RidePassengersList — my own row", () => {
  it("reads leave, not remove", () => {
    choicesMock.current = undefined;
    const me = { ...person("added:me", "added", "אני"), person_id: "me" };
    render(<RidePassengersList rideId="r" expectedVersion={1} people={[person("driver:d", "driver", "דנה"), me]} served={[]} canManagePeople viewerId="me" />);
    fireEvent.click(openFor("אני") as HTMLElement);
    expect(screen.getByTestId("ride-person-remove").textContent).toBe(he.addPassengers.leave);
  });
});
