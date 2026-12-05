import { describe, expect, it } from "vitest";

import type { BoardRide } from "@/features/siddur/api";

import { dayRuns, matchSiddurRides, nameMatches, rangeDays, siddurRange } from "./siddurQuestion";

// Wednesday 2026-12-09; that week is 6.12–12.12, the next 13.12–19.12.
const TODAY = "2026-12-09";
const METZER = "dest-metzer";
const person = (key: string, name: string, source: "driver" | "child", personId: string | null) => ({
  key, source, request_id: null, ride_passenger_id: null, person_id: personId, child_id: source === "child" ? key : null,
  display_name: name, seat_kind: "adult", added_by: null, removable: source !== "driver",
});

function ride(id: string, startsAt: string, extra: Partial<BoardRide> = {}): BoardRide {
  return {
    id, starts_at: startsAt, ends_at: null, status: "confirmed", auto_relocation: false, destination_id: "home", destination_name: "Home",
    route: [], driver_name: "Dana Cohen", car_name: "Car 1",
    served: [{ request_id: `req-${id}`, destination: "Haifa" }],
    people: [person(`driver:${id}`, "Dana Cohen", "driver", `p-${id}`)],
    ...extra,
  } as unknown as BoardRide;
}

describe("siddurRange", () => {
  it("names how the days were asked", () => {
    expect(siddurRange("2026-12-10", null, TODAY)).toEqual({ from: "2026-12-10", to: "2026-12-10", kind: "day" });
    expect(siddurRange(TODAY, "2026-12-12", TODAY).kind).toBe("this_week");
    expect(siddurRange("2026-12-13", "2026-12-19", TODAY).kind).toBe("next_week");
    expect(siddurRange("2026-12-10", "2026-12-15", TODAY).kind).toBe("range");
    // nothing said: today to the end of next week
    expect(siddurRange(null, null, TODAY)).toEqual({ from: TODAY, to: "2026-12-19", kind: "all" });
    expect(rangeDays({ from: TODAY, to: "2026-12-12" })).toEqual([TODAY, "2026-12-10", "2026-12-11", "2026-12-12"]);
  });
});

describe("matchSiddurRides", () => {
  const visible = new Set(["2026-12-09", "2026-12-10"]);
  const rides = [
    ride("b", "2026-12-10T08:00:00+02:00", { served: [{ request_id: "req-b", destination: "Metzer" }] }),
    ride("a", "2026-12-09T09:00:00+02:00"),
    ride("via", "2026-12-09T07:00:00+02:00", { route: [{ leg: "out", position: 1, place_id: METZER, name: "Metzer", kind: "stop" }] }),
    ride("hidden", "2026-12-11T08:00:00+02:00", { served: [{ request_id: "req-h", destination: "Metzer" }] }),
    ride("cancelled", "2026-12-10T10:00:00+02:00", { served: [{ request_id: "req-c", destination: "Metzer" }], status: "cancelled" }),
    ride("reservation", "2026-12-10T11:00:00+02:00", { served: [], driver_id: null, people: [], route: [{ leg: "out", position: 1, place_id: METZER, name: "Metzer", kind: "stop" }] }),
    // owner 2026-12-05 (production, עומר): a ride set up by hand, a driver and people on it but no request, still counts
    ride("byHand", "2026-12-10T13:00:00+02:00", { served: [], driver_id: "p-omer", driver_name: "Omer", destination_name: "Metzer",
      people: [person("driver:o", "Omer", "driver", "p-omer"), person("added:x", "Gal", "driver", "p-gal")] }),
    ride("yael", "2026-12-10T12:00:00+02:00", { driver_name: "Yael Levi",
      people: [person("driver:y", "Yael Levi", "driver", "p-y"), person("child:n", "Noa", "child", null)] }),
  ];

  it("a place anywhere on the route, published days only, no cancelled rides or empty time holds, oldest first", () => {
    const ids = matchSiddurRides({ rides, visibleDays: visible, place: { id: METZER, name: "Metzer" }, placeText: null, people: [] }).map((r) => r.id);
    expect(ids).toEqual(["via", "b", "byHand"]);
  });

  it("a person on a ride set up by hand (no request) is found", () => {
    expect(matchSiddurRides({ rides, visibleDays: visible, place: null, placeText: null, people: ["Omer"] }).map((r) => r.id)).toEqual(["byHand"]);
  });

  it("a typed place matches by name; a person by every word typed", () => {
    expect(matchSiddurRides({ rides, visibleDays: visible, place: null, placeText: "metz", people: [] }).map((r) => r.id)).toEqual(["via", "b", "byHand"]);
    expect(matchSiddurRides({ rides, visibleDays: visible, place: null, placeText: null, people: ["Yael"] }).map((r) => r.id)).toEqual(["yael"]);
    expect(matchSiddurRides({ rides, visibleDays: visible, place: null, placeText: null, people: ["Noa"] }).map((r) => r.id)).toEqual(["yael"]);
    expect(matchSiddurRides({ rides, visibleDays: visible, place: null, placeText: null, people: ["Yael Cohen"] })).toEqual([]);
    expect(nameMatches("dana", "Dana Cohen")).toBe(true);
    expect(nameMatches("", "Dana Cohen")).toBe(false);
  });
});

describe("dayRuns", () => {
  it("joins consecutive days", () => {
    expect(dayRuns(["2026-12-12", "2026-12-10", "2026-12-11", "2026-12-14"])).toEqual([["2026-12-10", "2026-12-12"], ["2026-12-14", "2026-12-14"]]);
  });
});
