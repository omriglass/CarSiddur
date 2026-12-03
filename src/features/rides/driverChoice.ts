// WH1 (REQ item 282): reading `ride_driver_choices` for one row of the אנשים tab. Pure; the server decides for real.
import type { he } from "@/i18n/he";

import type { RideDriverChoices } from "./api";
import type { RidePerson } from "./ridePeople";

export type DriverChoiceReason = keyof typeof he.addPassengers.setDriver.why;

const REASONS: readonly DriverChoiceReason[] = ["one_leg_out", "one_leg_return", "does_not_drive", "not_member", "already_driver", "series"];

/** Why this person cannot be set as the driver, or null when they can. A row the server did not list (a child, a guest
 * name) is not a member who can drive. */
export function driverChoiceReason(person: RidePerson, choices: RideDriverChoices): DriverChoiceReason | null {
  if (!(person.key in choices.people)) return person.source === "driver" ? "already_driver" : "not_member";
  const reason = choices.people[person.key];
  return reason && (REASONS as readonly string[]).includes(reason) ? (reason as DriverChoiceReason) : null;
}

/** The people told about the change: every member on the ride once (driver first), except whoever makes it. */
export function toldNames(people: readonly RidePerson[], viewerId: string | null | undefined): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const person of people) {
    if (!person.person_id || person.person_id === viewerId || seen.has(person.person_id)) continue;
    seen.add(person.person_id);
    names.push(person.display_name.trim());
  }
  return names;
}
