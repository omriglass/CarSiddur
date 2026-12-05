import { describe, expect, it } from "vitest";

import { REQUEST_FORM_DEFAULTS, type RequestFormValues } from "@/features/requests/schema";

import { RESPONSE_SCHEMA } from "../../../supabase/functions/_shared/askPrompt";
import { applyDraftEdit, draftToNewRequest } from "./draftToForm";
import { DRAFT_FIELDS_NOT_IN_FORM, FORM_FIELDS_IN_CHAT } from "./formParity";
import type { AskDraft } from "./types";

// REQ item 258: the chat ⇄ form parity list is true. A new form field fails typecheck until listed in formParity.ts;
// a field listed as filled by the chat must really be filled; a new field of the model's answer must reach the form.

const catalog = {
  destinations: [{ id: "d-haifa", name: "Haifa" }, { id: "d-bin", name: "Binyamina" }, { id: "d-zich", name: "Zichron" }],
  people: {
    "Dana Cohen": { id: "p-dana", kind: "member" as const },
    "Omer Bar": { id: "p-omer", kind: "member" as const },
    "Noa Glass": { id: "c-noa", kind: "child" as const },
  },
  rideTypes: [{ id: "rt-doctor", name: "Doctor" }],
  cars: [{ id: "car-1", name: "Hyundai 1" }],
};
const draft = (over: Partial<AskDraft>): AskDraft => ({
  intent: "new_request", target_ride: null, ride_choices: [], flags: [], people: [], remove_people: [], stops: [], needs: [], ...over,
});
const place = (name: string) => ({ text: name, list_name: name });

/** Between them, the samples say everything the chat can say. */
const NEW_SAMPLES: AskDraft[] = [
  draft({
    date: "2026-11-24", return_date: "2026-11-26", time: "09:50", time_mode: "arrive_by", return_time: "13:00", trip_type: "round_trip",
    destination: place("Haifa"), origin: place("Binyamina"),
    stops: [{ leg: "out", ...place("Zichron"), time: "08:30", time_mode: "arrive_by" }, { leg: "return", ...place("Binyamina") }],
    people: ["Dana Cohen", "Noa Glass"], for_person: "Omer Bar", guests: ["Ruth"], extra_adults: 1, needs: ["large_trunk", "tow_hitch"],
    flex: { leg: "both", early_minutes: 30, late_minutes: 60, all_day: false }, ride_type: "Doctor", car: "Hyundai 1",
    child_seats: 1, boosters: 1, repeat_weeks: 2, keep_car: true,
    fallback: { kind: "alternative", place: place("Binyamina"), arrive_by: "09:00", pickup_at: "14:00", pickup_place: place("Zichron") },
    riders: [{ name: "Dana Cohen", leg: "return", board_at: "Haifa", alight_at: "Zichron" }],
  }),
  draft({ date: "2026-11-24", trip_type: "drop_off", time: "08:00", time_mode: "depart", return_time: "12:00", destination: place("Haifa") }),
  draft({ date: "2026-11-24", trip_type: "one_way", time: "08:00", destination: place("Haifa"), fallback: { kind: "manage", place: null, arrive_by: null, pickup_at: null, pickup_place: null } }),
  draft({ date: "2026-11-24", destination: place("Haifa"), window: { hours: 3, start: "09:00", end: "13:00" } }),
  draft({ date: "2026-11-24", time: "09:00", return_time: "13:00", return_time_mode: "leave", destination: place("Haifa"), ride_description: "We meet at the gate" }),
];
const base: RequestFormValues = {
  ...REQUEST_FORM_DEFAULTS, departmentId: "dep", weekStart: "2026-11-22", day: "2026-11-23", dayIndex: 1, rideTypeId: "rt",
  destination: { presetId: "d-haifa", name: "Haifa" }, origin: { freeText: "" }, companions: ["p-dana"], children: ["c-noa"], childSeats: 1,
};
const EDIT_SAMPLES: AskDraft[] = [
  draft({ intent: "edit_request", remove_people: ["Dana Cohen", "Noa Glass"] }),
  draft({ intent: "edit_request", driver: "Omer Bar" }),
  draft({ intent: "edit_request", driver: "me" }),
];
/** The edit is the member's own request ("I'll drive" makes sure they ride and drive). */
const who = { selfId: "p-me", requesterId: "p-me" };

function filledFields(): Set<string> {
  const filled = new Set<string>();
  for (const sample of NEW_SAMPLES) for (const key of Object.keys(draftToNewRequest(sample, catalog).patch)) filled.add(key);
  for (const sample of [...NEW_SAMPLES, ...EDIT_SAMPLES]) {
    const { values } = applyDraftEdit(base, { ...sample, intent: "edit_request" }, catalog, who);
    for (const key of Object.keys(values) as (keyof RequestFormValues)[]) {
      if (JSON.stringify(values[key] ?? null) !== JSON.stringify(base[key] ?? null)) filled.add(key);
    }
  }
  return filled;
}

describe("chat ⇄ form parity (formParity.ts)", () => {
  const listed = Object.entries(FORM_FIELDS_IN_CHAT);
  const byChat = new Set(listed.filter(([, how]) => "draft" in how).map(([field]) => field));
  const filled = filledFields();

  it("every form field the list says the chat fills is filled by the mapping", () => {
    expect([...byChat].filter((field) => !filled.has(field))).toEqual([]);
  });

  it("every form field the mapping fills is listed as filled by the chat", () => {
    expect([...filled].filter((field) => !byChat.has(field))).toEqual([]);
  });

  it("every field of the model's answer reaches a form field (or steers the chat)", () => {
    const used = new Set(listed.flatMap(([, how]) => ("draft" in how ? how.draft : [])));
    const answerFields = Object.keys(RESPONSE_SCHEMA.properties).filter((key) => key !== "matching_rides");
    expect(answerFields.filter((key) => !used.has(key as keyof AskDraft) && !DRAFT_FIELDS_NOT_IN_FORM.includes(key as keyof AskDraft))).toEqual([]);
  });

  it("the note to the Sadran is the one field the chat never takes (it is never sent to Google)", () => {
    const missing = listed.filter(([, how]) => "notInChat" in how).map(([field]) => field).sort();
    expect(missing).toEqual(["notes"]);
  });
});
