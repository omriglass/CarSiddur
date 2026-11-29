import { expect, test } from "@playwright/test";
import { fromZonedTime } from "date-fns-tz";

import { paths } from "../src/app/routes";
import { he } from "../src/i18n/he";
import { NEVO_DEPARTMENT_ID, SEEDED_USERS, newSignedInPage, serviceRoleClient } from "./helpers";
import { publishedFixtureWeek } from "./published-week";

// R23U2 (owner 2026-11-29): a published ride whose shift proposal is sent and not answered yet stays at its current
// hours on the siddur and is marked "ממתין לתשובה" for everyone in the department.
const MEMBER1_ID = "00000000-0000-0000-0000-000000000103";
const RIDE_TYPE_ID = "00000000-0000-0000-0000-000000000021";
const HOME_ID = "00000000-0000-0000-0000-000000000010";
const HAIFA_ID = "00000000-0000-0000-0000-000000000011";
const CAR_ID = "00000000-0000-0000-0000-000000000040";

/** A never-used Sunday (published weeks can never be deleted) and its Tuesday. */
function uniqueFutureWeek(): { weekStart: string; day: string } {
  const knownSunday = Date.UTC(2050, 0, 2);
  const weeksAhead = (Math.floor(Date.now() / 1000) % 20_000) + 60_000;
  const start = knownSunday + weeksAhead * 7 * 86_400_000;
  return { weekStart: new Date(start).toISOString().slice(0, 10), day: new Date(start + 2 * 86_400_000).toISOString().slice(0, 10) };
}

test("R23U2: a sent, unanswered shift keeps the ride's hours on the siddur and marks it \"ממתין לתשובה\"", { tag: ["@siddur", "@proposals"] }, async ({ browser }) => {
  const service = serviceRoleClient();
  const { weekStart, day } = uniqueFutureWeek();
  const admin = await publishedFixtureWeek(weekStart);
  const at = (time: string) => fromZonedTime(`${day}T${time}:00`, "Asia/Jerusalem").toISOString();

  const { data: request, error: requestError } = await service.from("requests").insert({
    department_id: NEVO_DEPARTMENT_ID, week_start: weekStart, requester_id: MEMBER1_ID, filed_by: MEMBER1_ID,
    ride_type_id: RIDE_TYPE_ID, destination_id: HAIFA_ID, trip_shape: "round_trip", trip_type: "round_trip",
    depart_at: at("08:00"), return_at: at("10:00"), status: "assigned",
  }).select("id").single();
  if (requestError) throw requestError;
  const { data: ride, error: rideError } = await service.from("rides").insert({
    department_id: NEVO_DEPARTMENT_ID, week_start: weekStart, car_id: CAR_ID, starts_at: at("08:00"), ends_at: at("10:00"),
    origin_id: HOME_ID, destination_id: HOME_ID, driver_id: MEMBER1_ID, status: "confirmed", is_pinned: true,
    pin_reason: "SADRAN_MANUAL", created_by: MEMBER1_ID,
  }).select("id").single();
  if (rideError) throw rideError;
  const { error: linkError } = await service.from("ride_requests").insert({ ride_id: ride.id, request_id: request.id, role: "driver", leg: "both", car_mode: "keep" });
  if (linkError) throw linkError;

  const { data: proposalId, error: createError } = await admin.rpc("create_proposal", {
    p_request_id: request.id, p_ride_id: ride.id, p_type: "shift", p_reason_he: "",
    p_payload: { car_id: CAR_ID, depart_at: at("12:00"), return_at: at("14:00"), ride_id: ride.id },
  });
  if (createError) throw createError;
  const { error: sendError } = await admin.rpc("send_proposal", { p_proposal_id: proposalId as string });
  if (sendError) throw sendError;

  const member = await newSignedInPage(browser, SEEDED_USERS.member2);
  try {
    await member.page.setViewportSize({ width: 1280, height: 900 });
    await member.page.goto(paths.siddur({ dept: NEVO_DEPARTMENT_ID, week: weekStart, day }));
    const block = member.page.locator(`[data-ride-id="${ride.id}"]`).first();
    await expect(block).toContainText(he.rideDetail.awaitingAnswer, { timeout: 15_000 });
    // still at its current hours
    expect((await service.from("rides").select("starts_at").eq("id", ride.id).single()).data?.starts_at).toBe(at("08:00").replace(".000Z", "+00:00"));
  } finally {
    await member.context.close();
  }
});
