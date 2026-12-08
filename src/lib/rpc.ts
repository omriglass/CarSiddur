import { toast } from "sonner";

import { CONFIRM_OVERLAP_HEADER, RESERVATION_ANSWERS_HEADER } from "@/lib/appSurface";
import { askMaintenanceOverlap, isMaintenanceRefusal } from "@/lib/overlapConfirm";
import { askReservation, isReservationQuestion, reservationPrompt, type ReservationAnswers } from "@/lib/reservationQuestion";
import { isUnexpectedErrorCode } from "@/features/diagnostics/report";
import { errorToReport, reportClientError } from "@/features/diagnostics/reportClientError";
import { supabase } from "@/integrations/supabase/client";
import { he } from "@/i18n/he";
import { driverNotAssignableText } from "@/lib/driverNotAssignable";
import { seriesBlockedText } from "@/lib/seriesBlocked";

import type { Database } from "@/integrations/supabase/types";

/**
 * Typed error codes surfaced from Postgres (CLAUDE.md Conventions "Data";
 * ARCHITECTURE.md §12; DATA_MODEL.md #9/#17). RPCs raise either a custom
 * SQLSTATE (`stale_version` = P0409, `car_chain_broken` = P0410,
 * `car_away_at_day_end` = P0411, `no_home_location` = P0412) or a generic
 * `P0001` whose message *is* the identifier (`not_authorized`,
 * `week_not_open`, …) — see supabase/migrations/20260907091500_rpc.sql.
 *
 * `stale_input` (Stage 3 hardening fix #2, `apply_solver_result`'s staleness
 * check, `20260907092600_apply_solver_result_staleness.sql`) intentionally
 * shares SQLSTATE P0409 with `stale_version` — both are "someone changed the
 * data under you" conflicts — so `toAppError` below disambiguates by the
 * exception *message* (checked first) before falling back to the SQLSTATE
 * table for messages it doesn't recognize.
 */
export type ErrorCode =
  | "stale_version"
  | "stale_input"
  | "request_has_ride"
  | "car_chain_broken"
  | "car_away_at_day_end"
  | "no_home_location"
  | "no_car_free"
  | "waitlist_group_closed"
  | "waitlist_selection_invalid"
  | "day_car_swap_blocked"
  | "week_close_not_editable"
  | "week_close_out_of_range"
  | "series_week_not_open"
  | "car_now_week_not_live"
  | "day_not_published"
  | "waitlist_group_unavailable"
  | "series_edit_not_supported"
  | "series_car_unavailable"
  | "handover_not_possible"
  | "handover_driver_invalid"
  | "tires_none_checked"
  | "car_not_diesel"
  | "car_last_owner"
  | "series_split_invalid"
  | "kilometrage_lower_than_last"
  | "invalid_kilometrage"
  | "checklist_incomplete"
  | "checklist_empty"
  | "invalid_answer"
  | "task_note_required"
  | "task_not_open"
  | "task_not_found"
  | "maintenance_period_invalid"
  | "maintenance_in_past"
  | "maintenance_overlap"
  | "maintenance_finished"
  | "not_authorized"
  | "invalid_range"
  | "last_admin_required"
  | "week_not_open"
  | "reservation_out_of_range"
  | "reservation_week_open"
  | "reservation_self_only"
  | "one_way_car_mode_required"
  | "non_driver_cannot_drive"
  | "non_driver_needs_drop_off"
  | "origin_equals_destination"
  | "invalid_fallback"
  | "fallback_not_allowed"
  | "alternative_required"
  | "invalid_alternative"
  | "invalid_alternative_time"
  | "join_own_ride"
  | "trip_type_needs_return"
  | "invalid_duration_lock"
  | "merge_window_locked"
  | "merge_fixed_hour"
  | "merge_boards_at_end"
  | "merge_detour_too_long"
  | "merge_luggage_needs_large_trunk"
  | "merge_turnaround_conflict"
  | "merge_already_on_ride"
  | "merge_leg_missing"
  | "merge_series_day_leg"
  | "series_span_invalid"
  | "series_span_requires_series_head"
  | "series_span_shared_ride"
  | "origin_change_unavailable"
  | "alternative_not_applicable"
  | "alternative_payload_invalid"
  | "alternative_car_required"
  | "alternative_changed"
  | "request_served_by_alternative"
  | "alternative_unavailable"
  | "plan_a_no_car"
  | "alternative_not_applied"
  | "car_not_at_leg_origin"
  | "car_move_invalid"
  | "car_move_same_place"
  | "leg_location_mismatch"
  | "relay_requires_destination_id"
  | "car_next_ride_elsewhere"
  | "car_stays_away"
  | "host_edit_guests"
  | "riders_off_route"
  | "undo_stale"
  | "undo_not_possible"
  | "undo_already_notified"
  | "undo_not_found"
  | "car_not_at_leg_place"
  | "shift_car_invalid"
  | "no_eligible_driver"
  | "invalid_stops"
  | "stop_times_conflict"
  | "invalid_anchor"
  | "invalid_anchor_time"
  | "invalid_place"
  | "unmerge_base_request"
  | "join_legs_not_drop_off"
  | "join_legs_not_two_rides"
  | "join_legs_shared_ride"
  | "join_legs_two_drivers"
  | "join_legs_order"
  | "join_legs_car_busy"
  | "request_not_on_ride"
  | "manual_boost_requires_reason"
  | "request_not_found"
  | "ride_not_found"
  | "proposal_not_found"
  | "proposal_day_public"
  | "proposal_day_published"
  | "private_car_owner_only"
  | "own_car_not_free"
  | "own_car_round_trip_only"
  | "own_car_one_way_place"
  | "proposal_already_sent"
  | "proposal_not_draft"
  | "proposal_replacement_answered"
  | "request_outside_week"
  | "proposal_expired"
  | "proposal_not_answerable"
  | "invalid_token"
  | "offer_not_found"
  | "offer_not_pending"
  | "ride_unavailable"
  | "ride_overlap"
  | "ride_turnaround"
  | "ride_maintenance"
  /** DB3-R (REQ item 285): a שמירת זמן in the way - a question (lib/reservationQuestion.ts), not a refusal. */
  | "ride_over_reservation"
  | "reservation_over_rides"
  | "maintenance_over_rides"
  | "ride_seats"
  | "ride_private_car"
  | "car_not_available"
  | "ride_wrong_day"
  | "ride_same_day"
  | "ride_change_pending"
  | "ride_needs_coordinator"
  | "ride_change_closed"
  | "ride_no_conflict"
  | "week_archived"
  | "publication_scores_invalid"
  | "publication_days_invalid"
  | "publication_conflicts"
  | "publication_unanswered"
  | "publication_driverless"
  | "publication_drafts"
  | "publication_proposals_pending"
  | "publication_held_notices"
  | "publication_alternatives_pending"
  | "pending_ride_changes"
  | "request_window_closed"
  | "driver_unavailable"
  | "own_dropoff_driver"
  /** R24B7 a: the Sadran made a הקפצה's rider its driver - a question (detail: request_id, request_version, name). */
  | "own_dropoff_driver_choice"
  | "driver_assigned"
  | "ride_past"
  | "preferred_car_invalid"
  | "consent_required"
  | "ride_description_invalid"
  | "passenger_names_invalid"
  | "companions_invalid"
  | "passenger_count_mismatch"
  | "quick_ride_unavailable"
  | "ride_seats_exceeded"
  | "ride_stop_on_route"
  | "ride_stop_limit"
  | "ride_stop_no_trip"
  | "ride_stop_leg_missing"
  | "invalid_ride_stop"
  | "ride_stop_detour"
  | "invalid_ride_passenger"
  | "ride_person_not_editable"
  | "ride_driver_not_removable"
  | "ride_driver_not_assignable"
  | "driver_not_member"
  | "luggage_capacity_violation"
  | "needs_large_trunk"
  | "person_busy"
  /** PS1: "+ נוסעים" with "yes, add the request here" that the merge refused (detail: person, name, code). */
  | "merge_refused"
  | "ride_move_needs_agreement"
  | "car_fields_locked"
  | "car_has_upcoming_rides"
  | "ride_week_not_public"
  | "push_unsupported"
  | "push_permission_denied"
  | "push_vapid_key_invalid"
  | "push_service_worker_timeout"
  | "push_subscription_incomplete"
  | "push_subscription_failed"
  | "constraint_violation"
  | "duplicate_value"
  | "network"
  | "server_busy"
  | "unknown";

const SQLSTATE_TO_CODE: Record<string, ErrorCode> = {
  // statement_timeout (8 s for signed-in users): the database was overloaded (production 2026-10-29). Reported, never retried.
  "57014": "server_busy",
  // Two people writing the same rows at the same moment (hardening 2026-10-29): a deadlock the database broke
  // (ride writes lock per car), a serialization failure, a lock not available. Nothing was saved; same "try again".
  "40P01": "server_busy",
  "40001": "server_busy",
  "55P03": "server_busy",
  // A ride overlapping another on the car (the `rides_no_overlap_per_car` exclusion constraint; RC1B1).
  "23P01": "ride_overlap",
  P0409: "stale_version",
  P0410: "car_chain_broken",
  P0411: "car_away_at_day_end",
  P0412: "no_home_location",
  // Contested waiting-list groups: resolve_waitlist_group() found no shared car that can
  // take the whole chosen party for the whole window (20260910091400).
  WLG01: "no_car_free",
  // Multi-day requests / "series" (REQ §13.77, 20260910093000..20260910094000):
  // MDR01 the span reaches past the last open week, MDR02 a series leg/ride cannot be
  // edited in v1, MDR03 no single car is free for the whole span.
  MDR01: "series_week_not_open",
  MDR02: "series_edit_not_supported",
  MDR03: "series_car_unavailable",
  // Generic constraint failures not covered by a more specific mapping above
  // (owner decision 2026-09-10: surface unmapped DB errors instead of the
  // generic "unknown" toast — a CHECK violation almost always means a form
  // field is out of range/shape, e.g. a temporary car with no owner).
  "23514": "constraint_violation",
};

const MESSAGE_TO_CODE: Record<string, ErrorCode> = {
  stale_input: "stale_input",
  not_authorized: "not_authorized",
  invalid_range: "invalid_range",
  last_admin_required: "last_admin_required",
  week_not_open: "week_not_open",
  reservation_out_of_range: "reservation_out_of_range",
  reservation_week_open: "reservation_week_open",
  reservation_self_only: "reservation_self_only",
  one_way_car_mode_required: "one_way_car_mode_required",
  non_driver_cannot_drive: "non_driver_cannot_drive",
  non_driver_needs_drop_off: "non_driver_needs_drop_off",
  origin_equals_destination: "origin_equals_destination",
  invalid_fallback: "invalid_fallback",
  fallback_not_allowed: "fallback_not_allowed",
  alternative_required: "alternative_required",
  invalid_alternative: "invalid_alternative",
  invalid_alternative_time: "invalid_alternative_time",
  join_own_ride: "join_own_ride",
  trip_type_needs_return: "trip_type_needs_return",
  invalid_duration_lock: "invalid_duration_lock",
  merge_window_locked: "merge_window_locked",
  merge_fixed_hour: "merge_fixed_hour",
  merge_boards_at_end: "merge_boards_at_end",
  merge_detour_too_long: "merge_detour_too_long",
  merge_luggage_needs_large_trunk: "merge_luggage_needs_large_trunk",
  merge_turnaround_conflict: "merge_turnaround_conflict",
  merge_already_on_ride: "merge_already_on_ride",
  merge_leg_missing: "merge_leg_missing",
  merge_series_day_leg: "merge_series_day_leg",
  series_span_invalid: "series_span_invalid",
  series_span_requires_series_head: "series_span_requires_series_head",
  series_span_shared_ride: "series_span_shared_ride",
  origin_change_unavailable: "origin_change_unavailable",
  alternative_not_applicable: "alternative_not_applicable",
  alternative_payload_invalid: "alternative_payload_invalid",
  alternative_car_required: "alternative_car_required",
  alternative_changed: "alternative_changed",
  request_served_by_alternative: "request_served_by_alternative",
  alternative_unavailable: "alternative_unavailable",
  plan_a_no_car: "plan_a_no_car",
  alternative_not_applied: "alternative_not_applied",
  car_not_at_leg_origin: "car_not_at_leg_origin",
  car_move_invalid: "car_move_invalid",
  car_move_same_place: "car_move_same_place",
  leg_location_mismatch: "leg_location_mismatch",
  driver_busy: "driver_unavailable",
  relay_requires_destination_id: "relay_requires_destination_id",
  car_next_ride_elsewhere: "car_next_ride_elsewhere",
  car_stays_away: "car_stays_away",
  host_edit_guests: "host_edit_guests",
  riders_off_route: "riders_off_route",
  undo_stale: "undo_stale",
  undo_not_possible: "undo_not_possible",
  undo_already_notified: "undo_already_notified",
  undo_not_found: "undo_not_found",
  car_not_at_leg_place: "car_not_at_leg_place",
  shift_car_invalid: "shift_car_invalid",
  no_eligible_driver: "no_eligible_driver",
  invalid_stops: "invalid_stops",
  stop_times_conflict: "stop_times_conflict",
  invalid_anchor: "invalid_anchor",
  anchor_time_mismatch: "invalid_anchor",
  invalid_anchor_time: "invalid_anchor_time",
  invalid_place: "invalid_place",
  unmerge_base_request: "unmerge_base_request",
  join_legs_not_drop_off: "join_legs_not_drop_off",
  join_legs_not_two_rides: "join_legs_not_two_rides",
  join_legs_shared_ride: "join_legs_shared_ride",
  join_legs_two_drivers: "join_legs_two_drivers",
  join_legs_order: "join_legs_order",
  join_legs_car_busy: "join_legs_car_busy",
  request_not_on_ride: "request_not_on_ride",
  manual_boost_requires_reason: "manual_boost_requires_reason",
  request_not_found: "request_not_found",
  request_has_ride: "request_has_ride",
  ride_not_found: "ride_not_found",
  proposal_not_found: "proposal_not_found",
  proposal_day_public: "proposal_day_public",
  proposal_day_published: "proposal_day_published",
  private_car_owner_only: "private_car_owner_only",
  own_car_not_free: "own_car_not_free",
  own_car_round_trip_only: "own_car_round_trip_only",
  own_car_one_way_place: "own_car_one_way_place",
  proposal_already_sent: "proposal_already_sent",
  proposal_not_draft: "proposal_not_draft",
  proposal_replacement_answered: "proposal_replacement_answered",
  request_outside_week: "request_outside_week",
  proposal_expired: "proposal_expired",
  proposal_not_answerable: "proposal_not_answerable",
  invalid_token: "invalid_token",
  offer_not_found: "offer_not_found",
  offer_not_pending: "offer_not_pending",
  car_unavailable: "car_not_available",
  ride_conflicts_with_maintenance: "ride_maintenance",
  ride_over_reservation: "ride_over_reservation",
  reservation_over_rides: "reservation_over_rides",
  maintenance_over_rides: "maintenance_over_rides",
  // REQ §13.114 scheduled maintenance (create/update/delete_car_maintenance).
  invalid_maintenance_period: "maintenance_period_invalid",
  maintenance_in_past: "maintenance_in_past",
  maintenance_overlap: "maintenance_overlap",
  maintenance_finished: "maintenance_finished",
  maintenance_not_found: "maintenance_finished",
  ride_seats_do_not_fit: "ride_seats",
  ride_request_day_mismatch: "ride_wrong_day",
  ride_outside_week: "ride_wrong_day",
  ride_must_end_same_day: "ride_same_day",
  ride_change_already_pending: "ride_change_pending",
  shared_ride_requires_sadran: "ride_needs_coordinator",
  ride_change_not_found: "ride_change_closed",
  ride_change_not_pending: "ride_change_closed",
  no_conflicting_ride: "ride_no_conflict",
  week_archived: "week_archived",
  invalid_publication_scores: "publication_scores_invalid",
  invalid_publication_days: "publication_days_invalid",
  publication_conflicts: "publication_conflicts",
  publication_unanswered: "publication_unanswered",
  publication_driverless: "publication_driverless",
  publication_drafts: "publication_drafts",
  publication_proposals_pending: "publication_proposals_pending",
  publication_held_notices: "publication_held_notices",
  publication_alternatives_pending: "publication_alternatives_pending",
  pending_ride_changes: "pending_ride_changes",
  request_window_closed: "request_window_closed",
  request_not_editable: "request_window_closed",
  seat_config_violation: "ride_seats",
  temporary_car_owner_only: "ride_private_car",
  driver_already_busy: "driver_unavailable",
  own_dropoff_driver: "own_dropoff_driver",
  own_dropoff_driver_choice: "own_dropoff_driver_choice",
  ride_driver_not_assignable: "ride_driver_not_assignable",
  driver_not_member: "driver_not_member",
  luggage_capacity_violation: "luggage_capacity_violation",
  needs_large_trunk: "needs_large_trunk",
  // REQ §13.186 (2026-11-08): the swap changed under the dialog and now brings two rides closer than the turnaround
  swap_short_turnaround: "ride_turnaround",
  person_busy: "person_busy",
  merge_refused: "merge_refused",
  ride_move_needs_agreement: "ride_move_needs_agreement",
  car_fields_locked: "car_fields_locked",
  car_has_upcoming_rides: "car_has_upcoming_rides",
  ride_driver_already_assigned: "driver_assigned",
  ride_in_past: "ride_past",
  invalid_preferred_car: "preferred_car_invalid",
  proposal_consent_required: "consent_required",
  ride_time_overlap: "ride_overlap",
  ride_turnaround_conflict: "ride_turnaround",
  invalid_ride_description: "ride_description_invalid",
  invalid_passenger_names: "passenger_names_invalid",
  invalid_companions: "companions_invalid",
  // R25B1 e: the person the ride is for, named again among the people with them
  companion_cannot_be_requester: "companions_invalid",
  passenger_names_exceed_seats: "passenger_count_mismatch",
  invalid_quick_reservation: "quick_ride_unavailable",
  ride_seats_exceeded: "ride_seats_exceeded",
  ride_stop_on_route: "ride_stop_on_route",
  ride_stop_limit: "ride_stop_limit",
  ride_stop_no_trip: "ride_stop_no_trip",
  ride_stop_chain: "ride_stop_no_trip",
  ride_stop_leg_missing: "ride_stop_leg_missing",
  invalid_ride_stop: "invalid_ride_stop",
  ride_stop_detour: "ride_stop_detour",
  invalid_ride_passenger: "invalid_ride_passenger",
  ride_person_not_editable: "ride_person_not_editable",
  ride_driver_not_removable: "ride_driver_not_removable",
  ride_week_not_public: "ride_week_not_public",
  no_car_free: "no_car_free",
  waitlist_group_closed: "waitlist_group_closed",
  waitlist_selection_invalid: "waitlist_selection_invalid",
  // Car swap (REQ §13.92, owner batch 2026-09-24 S1): `swap_day_cars()` re-checks everything
  // `preview_day_car_swap()` already showed and can still lose the race (someone else edited a
  // ride in between) — DETAIL carries the same blocker code/ride detail the preview surfaced.
  day_car_swap_blocked: "day_car_swap_blocked",
  week_close_not_editable: "week_close_not_editable",
  week_close_out_of_range: "week_close_out_of_range",
  series_week_not_open: "series_week_not_open",
  // REQ §13.100 (QB16): "car now" outside a live/published week (submit_request).
  car_now_week_not_live: "car_now_week_not_live",
  day_not_published: "day_not_published",
  waitlist_group_unavailable: "waitlist_group_unavailable",
  series_edit_not_supported: "series_edit_not_supported",
  series_car_unavailable: "series_car_unavailable",
  handover_not_possible: "handover_not_possible",
  handover_driver_invalid: "handover_driver_invalid",
  tires_none_checked: "tires_none_checked",
  car_not_diesel: "car_not_diesel",
  car_last_owner: "car_last_owner",
  series_split_invalid: "series_split_invalid",
  kilometrage_lower_than_last: "kilometrage_lower_than_last",
  invalid_kilometrage: "invalid_kilometrage",
  checklist_incomplete: "checklist_incomplete",
  checklist_empty: "checklist_empty",
  invalid_answer: "invalid_answer",
  task_note_required: "task_note_required",
  task_not_open: "task_not_open",
  task_not_found: "task_not_found",
  push_unsupported: "push_unsupported",
  push_permission_denied: "push_permission_denied",
  push_vapid_key_invalid: "push_vapid_key_invalid",
  push_service_worker_timeout: "push_service_worker_timeout",
  push_subscription_incomplete: "push_subscription_incomplete",
  push_subscription_failed: "push_subscription_failed",
};

const CODE_TO_MESSAGE: Record<ErrorCode, string> = {
  stale_version: he.errors.staleVersion,
  stale_input: he.errors.staleInput,
  car_chain_broken: he.errors.carChainBroken,
  car_away_at_day_end: he.errors.carAwayAtDayEnd,
  no_home_location: he.errors.noHomeLocation,
  not_authorized: he.errors.notAuthorized,
  invalid_range: he.errors.invalidRange,
  last_admin_required: he.errors.lastAdminRequired,
  week_not_open: he.errors.weekNotOpen,
  reservation_out_of_range: he.errors.reservationOutOfRange,
  reservation_week_open: he.errors.reservationWeekOpen,
  reservation_self_only: he.errors.reservationSelfOnly,
  one_way_car_mode_required: he.errors.oneWayCarModeRequired,
  non_driver_cannot_drive: he.errors.nonDriverCannotDrive,
  non_driver_needs_drop_off: he.errors.nonDriverNeedsDropOff,
  origin_equals_destination: he.errors.originEqualsDestination,
  invalid_fallback: he.errors.invalidFallback,
  fallback_not_allowed: he.errors.fallbackNotAllowed,
  alternative_required: he.errors.alternativeRequired,
  invalid_alternative: he.errors.invalidAlternative,
  invalid_alternative_time: he.errors.invalidAlternativeTime,
  join_own_ride: he.errors.joinOwnRide,
  trip_type_needs_return: he.errors.tripTypeNeedsReturn,
  invalid_duration_lock: he.errors.invalidDurationLock,
  merge_window_locked: he.mergedRide.invalid.window_locked,
  merge_fixed_hour: he.mergedRide.invalid.fixed_hour,
  merge_boards_at_end: he.mergedRide.invalid.boards_at_end,
  merge_detour_too_long: he.mergedRide.invalid.detour_too_long,
  merge_luggage_needs_large_trunk: he.mergedRide.invalid.luggage_needs_large_trunk,
  merge_turnaround_conflict: he.mergedRide.invalid.turnaround_conflict,
  merge_already_on_ride: he.mergedRide.invalid.already_on_ride,
  merge_leg_missing: he.mergedRide.invalid.leg_missing,
  merge_series_day_leg: he.mergedRide.invalid.series_day_leg,
  series_span_invalid: he.mergedRide.invalid.series_span_invalid,
  series_span_requires_series_head: he.mergedRide.invalid.series_span_head,
  series_span_shared_ride: he.mergedRide.invalid.series_span_shared,
  origin_change_unavailable: he.errors.originChangeUnavailable,
  car_not_at_leg_origin: he.errors.carNotAtLegOrigin,
  car_move_invalid: he.errors.carMoveInvalid,
  car_move_same_place: he.errors.carMoveSamePlace,
  leg_location_mismatch: he.errors.legLocationMismatch,
  relay_requires_destination_id: he.errors.legLocationMismatch,
  car_next_ride_elsewhere: he.errors.carNextRideElsewhere,
  car_stays_away: he.errors.carNextRideElsewhere,
  host_edit_guests: he.request.hostGuestTitle,
  riders_off_route: he.request.ridersOffRouteTitle,
  undo_stale: he.errors.undoStale,
  undo_not_possible: he.errors.undoNotPossible,
  undo_already_notified: he.errors.undoAlreadyNotified,
  undo_not_found: he.errors.undoNotPossible,
  car_not_at_leg_place: he.errors.carNotAtLegPlace,
  shift_car_invalid: he.errors.shiftCarInvalid,
  no_eligible_driver: he.errors.noEligibleDriver,
  invalid_stops: he.errors.invalidStops,
  stop_times_conflict: he.errors.stopTimesConflict,
  invalid_anchor: he.errors.invalidAnchor,
  invalid_anchor_time: he.errors.invalidAnchorTime,
  invalid_place: he.errors.invalidPlace,
  unmerge_base_request: he.errors.unmergeBaseRequest,
  join_legs_not_drop_off: he.errors.joinLegsNotDropOff,
  join_legs_not_two_rides: he.errors.joinLegsNotTwoRides,
  join_legs_shared_ride: he.errors.joinLegsSharedRide,
  join_legs_two_drivers: he.errors.joinLegsTwoDrivers,
  join_legs_order: he.errors.joinLegsOrder,
  join_legs_car_busy: he.errors.joinLegsCarBusy,
  request_not_on_ride: he.errors.requestNotOnRide,
  manual_boost_requires_reason: he.errors.manualBoostRequiresReason,
  request_not_found: he.errors.requestNotFound,
  request_has_ride: he.errors.requestHasRide,
  ride_not_found: he.errors.rideNotFound,
  proposal_not_found: he.errors.proposalNotFound,
  proposal_day_public: he.errors.proposalDayPublic,
  proposal_day_published: he.errors.proposalDayPublished,
  private_car_owner_only: he.errors.privateCarOwnerOnly,
  own_car_not_free: he.errors.ownCarNotFree,
  own_car_round_trip_only: he.errors.ownCarRoundTripOnly,
  own_car_one_way_place: he.errors.ownCarOneWayPlace,
  proposal_already_sent: he.sadranProposal.alreadySent,
  proposal_not_draft: he.sadranProposal.noLongerDraft,
  proposal_replacement_answered: he.sadranProposal.replacementAnswered,
  request_outside_week: he.memberErrors.requestOutsideWeek,
  proposal_expired: he.memberErrors.proposalExpired,
  proposal_not_answerable: he.memberErrors.proposalNotAnswerable,
  invalid_token: he.memberErrors.invalidToken,
  offer_not_found: he.memberErrors.offerNotFound,
  offer_not_pending: he.sadranClaims.offerNotPending,
  ride_unavailable: he.rideEditing.unavailable,
  ride_overlap: he.rideEditing.overlap,
  ride_turnaround: he.rideEditing.turnaround,
  ride_maintenance: he.rideEditing.maintenance,
  ride_over_reservation: he.reservationQuestion.refused,
  reservation_over_rides: he.reservationQuestion.refused,
  maintenance_over_rides: he.overlapConfirm.ridesTitle,
  ride_seats: he.rideEditing.seats,
  ride_private_car: he.rideEditing.privateCar,
  car_not_available: he.rideEditing.carNotAvailable,
  ride_wrong_day: he.rideEditing.wrongDay,
  ride_same_day: he.boardCoordination.sameDayOnly,
  ride_change_pending: he.rideEditing.alreadyPending,
  ride_needs_coordinator: he.rideEditing.needsCoordinator,
  ride_change_closed: he.rideEditing.noLongerPending,
  ride_no_conflict: he.rideEditing.noConflict,
  week_archived: he.rideEditing.archived,
  publication_scores_invalid: he.publishScores.invalid,
  publication_days_invalid: he.publicationFlow.noSelection,
  publication_conflicts: he.sadranPublish.blockedByConflicts,
  publication_unanswered: he.publicationFlow.unresolvedHelp,
  publication_driverless: he.publicationFlow.driverlessTitle,
  publication_drafts: he.errors.publicationDrafts,
  publication_proposals_pending: he.errors.publicationProposalsPending,
  publication_held_notices: he.errors.publicationHeldNotices,
  publication_alternatives_pending: he.errors.publicationAlternativesPending,
  alternative_not_applicable: he.errors.alternativeNotApplicable,
  alternative_payload_invalid: he.errors.alternativePayloadInvalid,
  alternative_car_required: he.errors.alternativeCarRequired,
  alternative_changed: he.errors.alternativeChanged,
  request_served_by_alternative: he.errors.requestServedByAlternative,
  alternative_unavailable: he.errors.alternativeUnavailable,
  plan_a_no_car: he.errors.planANoCar,
  alternative_not_applied: he.errors.planSwitchNotApplicable,
  pending_ride_changes: he.rideEditing.pendingPublish,
  request_window_closed: he.request.editWindowClosed,
  driver_unavailable: he.rideCoordination.driverBusy,
  own_dropoff_driver: he.rideCoordination.ownDropoffDriver,
  own_dropoff_driver_choice: he.rideCoordination.ownDropoffDriver,
  ride_driver_not_assignable: he.errors.rideDriverNotAssignable,
  driver_not_member: he.errors.driverNotMember,
  luggage_capacity_violation: he.errors.luggageCapacityViolation,
  needs_large_trunk: he.errors.needsLargeTrunk,
  person_busy: he.errors.personBusy,
  merge_refused: he.mergedRide.invalid.unknown,
  ride_move_needs_agreement: he.errors.rideMoveNeedsAgreement,
  car_fields_locked: he.errors.carFieldsLocked,
  car_has_upcoming_rides: he.errors.carHasUpcomingRides,
  driver_assigned: he.rideCoordination.noLongerMissing,
  ride_past: he.rideCoordination.past,
  preferred_car_invalid: he.rideCoordination.invalidPreferredCar,
  consent_required: he.rideCoordination.awaitingConsent,
  ride_description_invalid: he.ridePublicDetails.invalidDescription,
  passenger_names_invalid: he.ridePublicDetails.invalidGuestNames,
  companions_invalid: he.ridePublicDetails.invalidCompanions,
  passenger_count_mismatch: he.ridePublicDetails.namesExceedSeats,
  quick_ride_unavailable: he.ridePublicDetails.invalidQuickReservation,
  no_car_free: he.errors.noCarFree,
  waitlist_group_closed: he.errors.waitlistGroupClosed,
  waitlist_selection_invalid: he.errors.waitlistSelectionInvalid,
  day_car_swap_blocked: he.errors.dayCarSwapBlocked,
  week_close_not_editable: he.weekClose.notEditable,
  week_close_out_of_range: he.weekClose.outOfRange,
  series_week_not_open: he.errors.seriesWeekNotOpen,
  car_now_week_not_live: he.errors.carNowWeekNotLive,
  day_not_published: he.errors.dayNotPublished,
  waitlist_group_unavailable: he.errors.waitlistGroupUnavailable,
  series_edit_not_supported: he.errors.seriesEditNotSupported,
  series_car_unavailable: he.errors.seriesCarUnavailable,
  handover_not_possible: he.errors.handoverNotPossible,
  handover_driver_invalid: he.errors.handoverDriverInvalid,
  tires_none_checked: he.errors.tiresNoneChecked,
  car_not_diesel: he.errors.carNotDiesel,
  car_last_owner: he.errors.carLastOwner,
  series_split_invalid: he.errors.seriesSplitInvalid,
  kilometrage_lower_than_last: he.errors.kilometrageLowerThanLast,
  invalid_kilometrage: he.errors.invalidKilometrage,
  checklist_incomplete: he.carChecklist.errors.incomplete,
  checklist_empty: he.carChecklist.errors.empty,
  invalid_answer: he.carChecklist.errors.invalidAnswer,
  task_note_required: he.carTasks.errors.noteRequired,
  task_not_open: he.carTasks.errors.notOpen,
  task_not_found: he.carTasks.errors.notFound,
  maintenance_period_invalid: he.maintenancePeriod.errors.invalid,
  maintenance_in_past: he.maintenancePeriod.errors.inPast,
  maintenance_overlap: he.maintenancePeriod.errors.overlap,
  maintenance_finished: he.maintenancePeriod.errors.finished,
  push_unsupported: he.errors.pushUnsupported,
  push_permission_denied: he.errors.pushPermissionDenied,
  push_vapid_key_invalid: he.errors.pushVapidKeyInvalid,
  push_service_worker_timeout: he.errors.pushServiceWorkerTimeout,
  push_subscription_incomplete: he.errors.pushSubscriptionIncomplete,
  push_subscription_failed: he.errors.pushSubscriptionFailed,
  ride_seats_exceeded: he.errors.rideSeatsExceeded,
  ride_stop_on_route: he.errors.rideStopOnRoute,
  ride_stop_limit: he.errors.rideStopLimit,
  ride_stop_no_trip: he.errors.rideStopNoTrip,
  ride_stop_leg_missing: he.errors.rideStopLegMissing,
  invalid_ride_stop: he.errors.invalidRideStop,
  ride_stop_detour: he.errors.rideStopDetour,
  invalid_ride_passenger: he.errors.invalidRidePassenger,
  ride_person_not_editable: he.errors.ridePersonNotEditable,
  ride_driver_not_removable: he.errors.rideDriverNotRemovable,
  ride_week_not_public: he.errors.rideWeekNotPublic,
  constraint_violation: he.errors.constraintViolation,
  duplicate_value: he.errors.duplicateValue,
  network: he.errors.network,
  server_busy: he.errors.serverBusy,
  unknown: he.errors.unknown,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  /**
   * Extra detail to show as the toast's description line (sonner's second
   * `toast.error(message, { description })` argument) — currently populated
   * only for the `unknown` fallback, from the Postgres error's `details`/
   * `hint` (owner decision 2026-09-10: surface unmapped DB errors instead of
   * a bare "אירעה שגיאה").
   */
  readonly description?: string;
  /**
   * The server's raw `details` text, kept for the few codes whose caller needs its content
   * (`needs_large_trunk`: JSON naming the requests and the car, `lib/smallTrunk.ts`; `person_busy`: the person and
   * their overlapping rides, `lib/personBusy.ts`).
   */
  readonly detail?: string;
  /** The person answered "no" to the confirmation this refusal led to (`withSmallTrunkRetry`): nothing to report, no toast. */
  declined = false;
  /** The database's own SQLSTATE, when the error came from it (R14B6: a real refusal vs a transient state). */
  sqlstate?: string;

  constructor(code: ErrorCode, message: string, description?: string, detail?: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.description = description;
    this.detail = detail;
  }
}

interface PostgrestLikeError {
  code?: string | null;
  message?: string | null;
  /**
   * Postgrest's `error.details` — set from a PL/pgSQL `raise ... using
   * detail = ...` (e.g. `assert_car_chain`'s bug-fix pass update,
   * `supabase/migrations/20260907093300_apply_solver_result_atomic_summary.sql`,
   * which now puts the car's name and the offending ride's time window
   * there). Appended to the toast message below for the few codes where a
   * generic sentence alone would not identify *which* ride broke — the
   * MAJOR BUG investigation's "never silently partial, never anonymous"
   * requirement for apply_solver_result/edit_ride failures.
   */
  details?: string | null;
  /** Postgrest's `error.hint` — a PL/pgSQL `raise ... using hint = ...`, or Postgres's own hint on some constraint errors. */
  hint?: string | null;
}

/** Codes whose Hebrew message is generic on its own; `error.details` (when present) names the specific ride/car. */
const CODES_NAMING_THE_RIDE = new Set<ErrorCode>(["car_chain_broken", "car_away_at_day_end"]);

/**
 * Sends an unexpected failure to `client_errors` (E1, docs/ARCHITECTURE.md §12). Called only
 * where an `AppError` is first created, so a passed-through `AppError` is never reported twice;
 * expected business refusals (any code but `unknown`/`network`) are not reported at all.
 */
function reportUnexpected(code: ErrorCode, error: unknown): void {
  if (!isUnexpectedErrorCode(code)) return;
  if (error instanceof Error) {
    reportClientError(errorToReport(error, `rpc:${code}`));
    return;
  }
  const pg = error as PostgrestLikeError | null | undefined;
  reportClientError({
    message: pg?.message || `unmapped error (${pg?.code ?? "no code"})`,
    stack: [
      pg?.code ? `code=${pg.code}` : null,
      pg?.details ? `details=${pg.details}` : null,
      pg?.hint ? `hint=${pg.hint}` : null,
    ]
      .filter(Boolean)
      .join("\n") || undefined,
    context: `rpc:${code}`,
  });
}

/** Maps a Postgrest/Supabase error (or unknown thrown value) to a Hebrew `AppError`. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const appError = toAppErrorOf(error);
  const sqlstate = (error as PostgrestLikeError | null | undefined)?.code;
  if (typeof sqlstate === "string" && /^[0-9A-Z]{5}$/.test(sqlstate)) appError.sqlstate = sqlstate;
  return appError;
}

function toAppErrorOf(error: unknown): AppError {
  if (error instanceof TypeError) {
    // fetch() throws a bare TypeError ("Failed to fetch") when offline.
    reportUnexpected("network", error);
    return new AppError("network", CODE_TO_MESSAGE.network);
  }
  const pgError = error as PostgrestLikeError | null | undefined;
  // A response cut off mid-download (production 2026-11-12, a week's rides read while leaving the page):
  // postgrest-js fails to parse the body and hands it back as the error's `message`. That is a network
  // failure, and the body is member data - report its length, never its text.
  if (!pgError?.code && typeof pgError?.message === "string" && /^\s*[[{]/.test(pgError.message)) {
    reportClientError({ message: `response body cut off (${pgError.message.length} chars)`, context: "rpc:network" });
    return new AppError("network", CODE_TO_MESSAGE.network);
  }
  // Message first, SQLSTATE second: `stale_input` and `stale_version` share SQLSTATE
  // P0409 (see the `ErrorCode` doc comment above), so the message-keyed table — which
  // both `P0001`-style errors and this one already rely on — must win the tie.
  const byMessage = pgError?.message ? MESSAGE_TO_CODE[pgError.message] : undefined;
  // Recognize this specific constraint for older servers and concurrency races;
  // other uniqueness errors fall back to the generic `duplicate_value` below,
  // not `unknown` — check first that 23505 isn't already mapped to something
  // more specific before adding another special case here.
  const bySqlstate =
    pgError?.code === "23505"
      ? pgError.message?.includes('"proposals_one_sent_per_request_idx"')
        ? "proposal_already_sent"
        : "duplicate_value"
      : pgError?.code
        ? SQLSTATE_TO_CODE[pgError.code]
        : undefined;
  const code = byMessage ?? bySqlstate ?? "unknown";
  reportUnexpected(code, error);
  const baseMessage = CODE_TO_MESSAGE[code];
  const message =
    (code === "series_car_unavailable" ? seriesBlockedText(pgError?.details) : null) ??
    (CODES_NAMING_THE_RIDE.has(code) && pgError?.details ? `${baseMessage} (${pgError.details})` : baseMessage);
  if (code === "ride_driver_not_assignable") {
    const why = driverNotAssignableText(pgError?.details);
    if (why) return new AppError(code, why.message, why.todo);
  }
  if (code === "unknown") {
    // Never let a real Postgres error disappear behind "אירעה שגיאה" without
    // a trace: log it for dev tools and, when the server left a `details`/
    // `hint`, forward it as the toast's description line.
    console.error("Unmapped database error", {
      code: pgError?.code, message: pgError?.message, details: pgError?.details, hint: pgError?.hint,
    });
    // R14B6: a bare machine code ("some_refusal") from a raise exception is the real reason - show it, not nothing.
    const bareCode = pgError?.message && /^[a-z][a-z0-9_]{2,60}$/.test(pgError.message) ? pgError.message : undefined;
    const description = pgError?.details || pgError?.hint || bareCode || undefined;
    return new AppError(code, message, description ?? undefined);
  }
  return new AppError(code, message, undefined, code === "needs_large_trunk" || code === "person_busy" || code === "own_dropoff_driver_choice" || code === "merge_refused" || code === "ride_move_needs_agreement" || code === "car_stays_away" || code === "host_edit_guests" || code === "riders_off_route" || code === "series_car_unavailable" || code === "ride_maintenance" || code === "ride_over_reservation" || code === "reservation_over_rides" || code === "maintenance_over_rides" ? (pgError?.details ?? undefined) : undefined);
}

/**
 * The Hebrew text of a refusal reason the server returned as data, not as an error (e.g. the `reason` of a
 * `withdrawn_stale` "כבר סיכמנו" result, which is the raised code: `car_next_ride_elsewhere`). The same table as
 * `toAppError`; an unknown reason reads as the generic error, never as the machine code (owner 2026-11-19).
 */
export function refusalReasonText(reason: string | null | undefined): string {
  const code = reason ? MESSAGE_TO_CODE[reason.trim()] : undefined;
  return CODE_TO_MESSAGE[code ?? "unknown"];
}

/** Maps the error and shows a Hebrew toast (mutations' `onError`, CLAUDE.md "Data"). */
export function showErrorToast(error: unknown): AppError {
  const appError = toAppError(error);
  if (appError.declined) return appError;
  if (appError.description) {
    toast.error(appError.message, { description: appError.description });
  } else {
    toast.error(appError.message);
  }
  return appError;
}

/** Use for setup flows where a stable failure code helps support diagnose a device/browser issue. */
export function showDiagnosticErrorToast(error: unknown): AppError {
  const appError = toAppError(error);
  toast.error(`${appError.message} · ${he.errors.errorCode}: ${appError.code}`);
  return appError;
}

type Functions = Database["public"]["Functions"];

/**
 * The single call site for every Postgres RPC (submit_request,
 * withdraw_request, register_push_subscription, answer_proposal, …).
 * Throws a Hebrew `AppError` on failure so callers/mutations can rely on
 * `error.message` already being toast-ready (CLAUDE.md "Data": "surface
 * `stale_version` conflicts via `lib/errors.ts`" — this is that module,
 * named `rpc.ts` because it wraps `supabase.rpc()` directly).
 */
/**
 * A refusal that is really a question (REQ §13.176 `person_busy`): asks the person and returns the arguments to call
 * again with, or `null` (not a question it knows, no way to confirm it, or a "no" - then it marks the error `declined`).
 * Registered by `lib/personBusy.ts`, so a call that no `api.ts` wrapper confirms still asks instead of only toasting.
 */
export type RpcRefusalAsker = (name: string, args: unknown, error: AppError) => Promise<unknown | null>;

let refusalAsker: RpcRefusalAsker | null = null;

export function registerRpcRefusalAsker(asker: RpcRefusalAsker | null): void {
  refusalAsker = asker;
}

export async function rpc<Name extends keyof Functions & string>(
  name: Name,
  args: Functions[Name]["Args"],
  /** DB3: this call was confirmed over the car's maintenance - only it carries the header, never a call beside it. */
  confirmOverlap = false,
  /** DB3-R: what the person answered about each שמירת זמן in the way (sent with this call only). */
  reservationAnswers: ReservationAnswers = {},
): Promise<Functions[Name]["Returns"]> {
  let call = supabase.rpc(name, args as never);
  if (confirmOverlap) call = call.setHeader(CONFIRM_OVERLAP_HEADER, "1");
  if (Object.keys(reservationAnswers).length > 0) call = call.setHeader(RESERVATION_ANSWERS_HEADER, JSON.stringify(reservationAnswers));
  const { data, error } = await call;
  if (error) {
    const appError = toAppError(error);
    const retryArgs = refusalAsker ? await refusalAsker(name, args, appError) : null;
    if (retryArgs) return rpc(name, retryArgs as Functions[Name]["Args"], confirmOverlap, reservationAnswers);
    // DB3: a car in maintenance is a question, not a refusal - a yes calls again, confirmed.
    if (!appError.declined && !confirmOverlap && isMaintenanceRefusal(appError)) {
      if (await askMaintenanceOverlap(appError)) return rpc(name, args, true, reservationAnswers);
      appError.declined = true;
    }
    // DB3-R: a שמירת זמן in the way is a question too - the answer is applied by the server with the same call.
    if (!appError.declined && isReservationQuestion(appError) && !(reservationPrompt(appError)!.key in reservationAnswers)) {
      const answer = await askReservation(appError);
      if (answer) return rpc(name, args, confirmOverlap, { ...reservationAnswers, ...answer });
      appError.declined = true;
    }
    throw appError;
  }
  return data as Functions[Name]["Returns"];
}
