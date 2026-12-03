import { describe, expect, it } from "vitest";

import { driverChoiceReason, toldNames } from "./driverChoice";
import type { RidePerson } from "./ridePeople";

function person(key: string, source: RidePerson["source"], personId: string | null, name = key): RidePerson {
  return { key, source, request_id: null, ride_passenger_id: null, person_id: personId, child_id: null, display_name: name,
    seat_kind: "adult", added_by: null, removable: source !== "driver", leg: "both" };
}

describe("driverChoiceReason", () => {
  const choices = { available: true, people: { "driver:a": "already_driver", "added:1": "one_leg_out", "added:2": null, "req:9": "weird" } };
  it("reads the server's reason, null when they can drive", () => {
    expect(driverChoiceReason(person("added:1", "added", "b"), choices)).toBe("one_leg_out");
    expect(driverChoiceReason(person("added:2", "added", "c"), choices)).toBeNull();
    expect(driverChoiceReason(person("driver:a", "driver", "a"), choices)).toBe("already_driver");
  });
  it("a row the server did not list is not a member who can drive; an unknown reason leaves it to the server", () => {
    expect(driverChoiceReason(person("child:1:2", "child", null), choices)).toBe("not_member");
    expect(driverChoiceReason(person("req:9", "requester", "d"), choices)).toBeNull();
  });
});

describe("toldNames", () => {
  it("every member once, driver first, never the one making the change", () => {
    const people = [person("driver:a", "driver", "a", "ירדן"), person("added:1", "added", "b", "גלפי"), person("added:2", "added", "c", "שחר"),
      person("comp:x:b", "companion", "b", "גלפי"), person("guest:x:1", "guest", null, "אורח")];
    expect(toldNames(people, "c")).toEqual(["ירדן", "גלפי"]);
  });
});
