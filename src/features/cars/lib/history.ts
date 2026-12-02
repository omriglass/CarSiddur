import { dateKey } from "@/lib/time";

import type { CarTaskRow } from "@/features/carTasks/api";
import type { CarCareEventWithReporter, CarIssueWithReporter, CarOdometerReadingWithReporter, CarReplacementEventWithActor } from "../api";

import type { CarIssueCategory, CarIssueStatus, CarOdometerKind, CarTaskKind, CarTaskStatus, TireState } from "@/lib/enums";

export interface TireStates {
  front_left: TireState;
  front_right: TireState;
  rear_left: TireState;
  rear_right: TireState;
  spare: TireState;
}

const TIRE_KEYS: readonly (keyof TireStates)[] = ["front_left", "front_right", "rear_left", "rear_right", "spare"];

/** `car_care_events.tires` is untyped `jsonb` — validate its shape before trusting it (defensive, matches the SQL-side validation in `log_car_care()`). */
export function parseTireStates(value: unknown): TireStates | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const result = {} as TireStates;
  for (const key of TIRE_KEYS) {
    const state = record[key];
    if (state !== "unchecked" && state !== "ok" && state !== "low" && state !== "very_low") return null;
    result[key] = state;
  }
  return result;
}

/** One row of the merged, date-descending car history list (`CarManageScreen`'s History section). */
export type CarHistoryKind = "issue" | "tire_fill" | "wash" | "urea_fill" | "kilometrage" | "task" | "replacement_started" | "replacement_ended";

export interface CarHistoryEntry {
  id: string;
  kind: CarHistoryKind;
  createdAt: string;
  reporterId: string;
  reporterName: string | null;
  category?: CarIssueCategory | null;
  description?: string;
  status?: CarIssueStatus;
  isUnsafe?: boolean;
  tires?: TireStates | null;
  /** `tire_fill` entries (REQ item 280): the car's recommended PSI when the fill was logged. */
  psi?: { front: number | null; rear: number | null };
  note?: string | null;
  /** `kilometrage` entries: the odometer value and whether it is a member's reading or a manager's correction. */
  km?: number;
  odometerKind?: CarOdometerKind;
  /** `task` entries (REQ item 150 b): what was asked, how it ended and by whom; `closedAt`/`closedByName` also for a
   * resolved `issue` (CR2: when it was marked handled and by whom). */
  taskKind?: CarTaskKind;
  taskStatus?: CarTaskStatus;
  closedAt?: string | null;
  closedByName?: string | null;
  /** `replacement_started`: the replacement car's plate (REQ item 266). */
  plate?: string | null;
}

/** Merges issues, care events and kilometrage readings into one date-descending list, `id` tie-break for determinism. */
export function mergeCarHistory(
  issues: readonly CarIssueWithReporter[],
  careEvents: readonly CarCareEventWithReporter[],
  odometer: readonly CarOdometerReadingWithReporter[] = [],
  tasks: readonly CarTaskRow[] = [],
  replacements: readonly CarReplacementEventWithActor[] = [],
): CarHistoryEntry[] {
  const entries: CarHistoryEntry[] = [
    ...issues.map((issue) => ({
      id: issue.id,
      kind: "issue" as const,
      createdAt: issue.created_at,
      reporterId: issue.reported_by,
      reporterName: issue.reported_by_profile?.full_name ?? null,
      category: issue.category,
      description: issue.description,
      status: issue.status,
      isUnsafe: issue.is_unsafe,
      closedAt: issue.resolved_at ?? null,
      closedByName: issue.resolved_by_profile?.full_name ?? null,
    })),
    ...careEvents.map((event) => ({
      id: event.id,
      kind: event.kind,
      createdAt: event.created_at,
      reporterId: event.reported_by,
      reporterName: event.reported_by_profile?.full_name ?? null,
      tires: parseTireStates(event.tires),
      ...(event.kind === "tire_fill" ? { psi: { front: event.tire_pressure_front_psi, rear: event.tire_pressure_rear_psi } } : {}),
      note: event.note,
    })),
    ...odometer.map((reading) => ({
      id: reading.id,
      kind: "kilometrage" as const,
      createdAt: reading.recorded_at,
      reporterId: reading.recorded_by,
      reporterName: reading.reported_by_profile?.full_name ?? null,
      km: reading.km,
      odometerKind: reading.kind,
      note: reading.note,
    })),
    ...tasks.map((task) => ({
      id: task.id,
      kind: "task" as const,
      createdAt: task.requested_at,
      reporterId: task.requested_by,
      reporterName: task.requested_by_profile?.full_name ?? null,
      taskKind: task.kind,
      taskStatus: task.status,
      note: task.note,
      closedAt: task.status === "done" ? task.done_at : task.withdrawn_at,
      closedByName: task.done_by_profile?.full_name ?? null,
    })),
    ...replacements.map((event) => ({
      id: event.id,
      kind: event.kind === "started" ? "replacement_started" as const : "replacement_ended" as const,
      createdAt: event.created_at,
      reporterId: event.actor_id ?? "",
      reporterName: event.actor_profile?.full_name ?? null,
      plate: event.plate,
    })),
  ];
  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

export type CarHistoryFilter = "all" | "replacement" | Exclude<CarHistoryKind, "replacement_started" | "replacement_ended">;

export interface CarHistoryDateRange {
  /** Inclusive, local calendar-day comparison against `dateKey(entry.createdAt)` (`src/lib/time.ts`). */
  from?: string;
  to?: string;
}

/** Applies the kind-chip and date-range filters (both optional, both AND-combined). `range` bounds are `dateKey`-shaped (`yyyy-MM-dd`, Asia/Jerusalem local day, `src/lib/time.ts`). */
export function filterCarHistory(
  entries: readonly CarHistoryEntry[],
  filter: CarHistoryFilter,
  range: CarHistoryDateRange = {},
): CarHistoryEntry[] {
  return entries.filter((entry) => {
    const group = entry.kind === "replacement_started" || entry.kind === "replacement_ended" ? "replacement" : entry.kind;
    if (filter !== "all" && group !== filter) return false;
    const day = dateKey(entry.createdAt);
    if (range.from && day < range.from) return false;
    if (range.to && day > range.to) return false;
    return true;
  });
}
