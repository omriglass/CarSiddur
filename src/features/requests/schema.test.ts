import { describe, expect, it } from "vitest";
import { he } from "@/i18n/he";

import { REQUEST_FORM_DEFAULTS, requestFormSchema, templateSuggestionRowSchema, type RequestFormValues } from "./schema";

function baseValues(overrides: Partial<RequestFormValues> = {}): RequestFormValues {
  return {
    ...REQUEST_FORM_DEFAULTS,
    departmentId: "dept-1",
    weekStart: "2026-09-13",
    day: "2026-09-15",
    dayIndex: 2,
    destination: { presetId: "dest-1", name: "חיפה" },
    origin: { freeText: "" },
    rideTypeId: "type-1",
    ...overrides,
  } as RequestFormValues;
}

describe("requestFormSchema", () => {
  it("accepts a well-formed round-trip request", () => {
    const result = requestFormSchema.safeParse(baseValues());
    expect(result.success).toBe(true);
  });

  it("rejects a return time before the departure time", () => {
    const result = requestFormSchema.safeParse(
      baseValues({ departTime: "13:00", returnTime: "09:00" }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.join(".") === "returnTime")).toBe(true);
    }
  });

  it("rejects next-day requests even before the end of the week", () => {
    const result = requestFormSchema.safeParse(
      baseValues({ departTime: "20:00", returnTime: "07:00", returnNextDay: true }),
    );
    expect(result.success).toBe(false);
  });

  it("rejects returnNextDay on the last day of the week (would leave the target week)", () => {
    const result = requestFormSchema.safeParse(
      baseValues({ day: "2026-09-19", dayIndex: 6, departTime: "20:00", returnTime: "07:00", returnNextDay: true }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.join(".") === "returnNextDay")).toBe(true);
    }
  });

  it("permits 23:59 only as the same-day end, while departure stays on the quarter-hour grid", () => {
    expect(requestFormSchema.safeParse(baseValues({ departTime: "23:45", returnTime: "23:59" })).success).toBe(true);
    expect(requestFormSchema.safeParse(baseValues({ departTime: "23:59", returnTime: "23:59" })).success).toBe(false);
    expect(requestFormSchema.safeParse(baseValues({ returnTime: "23:58" })).success).toBe(false);
  });

  it("accepts a one-way trip shape with no car mode at all (REQ §88 — the member no longer chooses it)", () => {
    const result = requestFormSchema.safeParse(
      baseValues({ tripShape: "one_way_to", departTime: "08:00", returnTime: undefined, oneWayCarMode: undefined }),
    );
    expect(result.success).toBe(true);
  });

  it("accepts one_way_to with no return time", () => {
    const result = requestFormSchema.safeParse(
      baseValues({ tripShape: "one_way_to", departTime: "08:00", returnTime: undefined }),
    );
    expect(result.success).toBe(true);
  });

  it("accepts one_way_from with no depart time", () => {
    const result = requestFormSchema.safeParse(
      baseValues({ tripShape: "one_way_from", departTime: undefined, returnTime: "12:00" }),
    );
    expect(result.success).toBe(true);
  });

  it("requires a depart time for round trips", () => {
    const result = requestFormSchema.safeParse(baseValues({ departTime: undefined }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.join(".") === "departTime")).toBe(true);
    }
  });

  it("accepts every flexibility value on all four flex fields", () => {
    for (const flex of [0, 15, 30, 60, 120, "any"] as const) {
      const result = requestFormSchema.safeParse(
        baseValues({ flexDepartEarly: flex, flexDepartLate: flex, flexReturnEarly: flex, flexReturnLate: flex }),
      );
      expect(result.success).toBe(true);
    }
  });

  it("rejects an out-of-domain flexibility value", () => {
    const result = requestFormSchema.safeParse(baseValues({ flexDepartEarly: 45 as unknown as 0 }));
    expect(result.success).toBe(false);
  });

  it("requires at least one adult", () => {
    const result = requestFormSchema.safeParse(baseValues({ adults: 0 }));
    expect(result.success).toBe(false);
  });

  it("requires a destination (preset or free text)", () => {
    const result = requestFormSchema.safeParse(
      baseValues({ destination: { freeText: "" } as unknown as RequestFormValues["destination"] }),
    );
    expect(result.success).toBe(false);
  });
});


it("identifies a missing ride type with a localized actionable message", () => {
  const result = requestFormSchema.safeParse(baseValues({ rideTypeId: "" }));
  expect(result.success).toBe(false);
  if (!result.success) {
    expect(result.error.issues).toContainEqual(expect.objectContaining({ path: ["rideTypeId"], message: he.request.rideTypeRequired }));
  }
});

describe("templateSuggestionRowSchema", () => {
  function baseSuggestionRow() {
    return {
      template_id: "template-1",
      department_id: "dept-1",
      week_start: "2027-01-10",
      destination_id: "dest-1",
      destination_text: null,
      destination_name: "עפולה",
      ride_type_id: "ride-type-1",
      ride_type_name: "אחר",
      trip_shape: "round_trip",
      origin_id: "home-dest-1",
      origin_text: null,
      origin_name: "נבו",
      trip_type: "round_trip",
      depart_dow: 2,
      depart_time: "08:00:00",
      return_dow: 2,
      return_time: "12:00:00",
      depart_at: "2027-01-12T06:00:00+00:00",
      return_at: "2027-01-12T10:00:00+00:00",
      one_way_car_mode: null,
      needs_car_at_destination: true,
      adults: 1,
      child_seats: 0,
      boosters: 0,
      child_ids: [],
      companion_ids: [],
      has_luggage: false,
      flex_depart_early: "00:00:00",
      flex_depart_late: "00:00:00",
      flex_return_early: "00:00:00",
      flex_return_late: "00:00:00",
      preferred_car_id: null,
      ride_description: null,
      guest_passenger_names: [],
      notes: null,
      stops: [],
    };
  }

  it("accepts a well-formed view row", () => {
    const result = templateSuggestionRowSchema.safeParse(baseSuggestionRow());
    expect(result.success).toBe(true);
  });

  it("rejects an unknown trip_shape", () => {
    const result = templateSuggestionRowSchema.safeParse({ ...baseSuggestionRow(), trip_shape: "sideways" });
    expect(result.success).toBe(false);
  });
});

describe("isSamePlace (R3B21)", () => {
  it("matches same preset or same free text only", async () => {
    const { isSamePlace } = await import("./schema");
    expect(isSamePlace({ presetId: "a", name: "x" }, { presetId: "a", name: "y" })).toBe(true);
    expect(isSamePlace({ presetId: "a", name: "x" }, { presetId: "b", name: "x" })).toBe(false);
    expect(isSamePlace({ freeText: " Foo " }, { freeText: "foo" })).toBe(true);
    expect(isSamePlace({ freeText: "" }, { freeText: "" })).toBe(false);
  });
});

describe("origin = destination (R7B12)", () => {
  it("refuses the same list place or the same free text as origin and destination", () => {
    const place = { presetId: "p1", name: "x" };
    const same = requestFormSchema.safeParse(baseValues({ origin: place, destination: place }));
    expect(same.success).toBe(false);
    if (!same.success) expect(same.error.issues.some((i) => i.path[0] === "destination")).toBe(true);
    expect(requestFormSchema.safeParse(baseValues({ origin: { freeText: " Foo " }, destination: { freeText: "foo" } })).success).toBe(false);
    expect(requestFormSchema.safeParse(baseValues({ origin: { presetId: "p2", name: "y" }, destination: place })).success).toBe(true);
  });
});

describe("repeated stops (REQ item 294)", () => {
  const home = { presetId: "home", name: "home" };
  const school = { presetId: "school", name: "school" };
  const shop = { presetId: "shop", name: "shop" };
  const stopIssues = (overrides: Partial<RequestFormValues>) => {
    const result = requestFormSchema.safeParse(baseValues({ origin: home, destination: school, ...overrides }));
    return result.success ? [] : result.error.issues.map((i) => [i.path.join("."), i.message]);
  };

  it("accepts coming back to the destination or the start later on the route", () => {
    expect(stopIssues({ returnStops: [home, school] })).toEqual([]);
    expect(stopIssues({ returnStops: [shop, school] })).toEqual([]);
    expect(stopIssues({ outStops: [school, home] })).toEqual([]);
  });

  it("refuses the place right before or after", () => {
    expect(stopIssues({ returnStops: [school] })).toEqual([["returnStops.0", he.request.stopEqualsDestination]]);
    expect(stopIssues({ returnStops: [shop, home] })).toEqual([["returnStops.1", he.request.stopEqualsOrigin]]);
    expect(stopIssues({ outStops: [home] })).toEqual([["outStops.0", he.request.stopEqualsOrigin]]);
    expect(stopIssues({ outStops: [shop, school] })).toEqual([["outStops.1", he.request.stopEqualsDestination]]);
    expect(stopIssues({ outStops: [shop, shop] })).toEqual([["outStops.1", he.request.stopRepeatsPrevious]]);
  });

  it("ignores return stops kept while the trip has no return", () => {
    expect(stopIssues({ tripType: "one_way", tripShape: "one_way_to", returnStops: [school] })).toEqual([]);
  });
});
