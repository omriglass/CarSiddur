// REQ item 258 (owner 2026-11-20 / 2026-12-05): the chat and the request form stay equal. Every field of the form says
// here how the chat covers it — the draft fields that fill it (`draftToForm.ts`), or why it has none. The `Record`
// type makes a new form field a typecheck error until it is listed; `formParity.test.ts` checks the claims against the
// real mapping and that every field the model returns reaches the form.
import type { RequestFormValues } from "@/features/requests/schema";

import type { AskDraft } from "./types";

export type FormFieldInChat =
  /** Filled from these draft fields. */
  | { draft: readonly (keyof AskDraft)[] }
  /** Worked out by the form from other fields or the page (the week of the day, the legacy trip fields, the seats). */
  | { derived: string }
  /** Form state only, never sent (or another form variant's own field). */
  | { formOnly: string }
  /** Not settable in the chat yet — on purpose or still to do. */
  | { notInChat: string };

export const FORM_FIELDS_IN_CHAT: Record<keyof RequestFormValues, FormFieldInChat> = {
  departmentId: { derived: "the department the chat was opened in" },
  weekStart: { derived: "the week of the day" },
  day: { draft: ["date"] },
  dayIndex: { derived: "the weekday of the day" },
  returnDay: { draft: ["date", "return_date"] },
  destination: { draft: ["destination"] },
  origin: { draft: ["origin"] },
  outStops: { draft: ["stops"] },
  returnStops: { draft: ["stops"] },
  stopHours: { draft: ["stops"] },
  rideTypeId: { draft: ["ride_type"] },
  preferredCarId: { draft: ["car"] },
  preferSpecificCar: { draft: ["car"] },
  tripShape: { draft: ["trip_type"] },
  tripType: { draft: ["trip_type"] },
  dropOffPickup: { draft: ["trip_type", "return_time"] },
  pickupOnly: { derived: "a drop-off from a place back home is a pickup (dropOffMode() reads the places)" },
  departTime: { draft: ["time", "start_shift_minutes"] },
  returnTime: { draft: ["return_time", "end_shift_minutes", "duration_minutes", "errand"] },
  departAnchor: { draft: ["time_mode"] },
  arriveByTime: { draft: ["time", "time_mode"] },
  returnAnchor: { draft: ["return_time"] },
  leaveDestTime: { notInChat: "the chat's return hour is when the car is back; \"leaving the place at 13:00\" is not told apart yet" },
  timeMode: { draft: ["window"] },
  windowHours: { draft: ["window", "duration_minutes"] },
  windowStart: { draft: ["window"] },
  windowEnd: { draft: ["window"] },
  fallback: { draft: ["fallback"] },
  keepCarAtDestination: { draft: ["keep_car"] },
  altPlace: { draft: ["fallback"] },
  altArriveBy: { draft: ["fallback"] },
  altPickup: { draft: ["fallback"] },
  altPickupAt: { draft: ["fallback"] },
  altPickupPlace: { draft: ["fallback"] },
  mainTripBackup: { formOnly: "the main trip kept while the form shows plan B" },
  returnNextDay: { formOnly: "kept for old callers; no UI" },
  oneWayCarMode: { draft: ["trip_type"] },
  needsCarAtDestination: { draft: ["trip_type"] },
  adults: { derived: "the member, the named members and the extra adults" },
  childSeats: { draft: ["people", "child_seats"] },
  boosters: { draft: ["boosters"] },
  extraAdults: { draft: ["extra_adults"] },
  companions: { draft: ["people", "remove_people", "for_person"] },
  children: { draft: ["people", "remove_people"] },
  legacyChildSeats: { draft: ["child_seats"] },
  luggage: { draft: ["needs"] },
  towHitch: { draft: ["needs"] },
  flexDepartEarly: { draft: ["flex"] },
  flexDepartLate: { draft: ["flex"] },
  flexReturnEarly: { draft: ["flex"] },
  flexReturnLate: { draft: ["flex"] },
  notes: { notInChat: "the note to the Sadran is written in the form only — never sent to Google (owner 2026-12-05)" },
  rideDescription: { notInChat: "the ride's details for everyone on it (the ride sheet's add-details-for-everyone)" },
  guestNames: { draft: ["guests"] },
  riders: { draft: ["riders"] },
  durationHours: { formOnly: "the car-now form's own hours" },
  repeatWeekly: { draft: ["repeat_weeks"] },
  repeatEveryWeeks: { draft: ["repeat_weeks"] },
  includeMe: { draft: ["for_person"] },
  driverId: { notInChat: "an edit's who-drives question: which of the riders drives" },
};

/** Draft fields that steer the conversation or the app, not a form field. */
export const DRAFT_FIELDS_NOT_IN_FORM: readonly (keyof AskDraft)[] = [
  "intent", "ask", "target_ride", "ride_choices", "flags", "date_to",
];
