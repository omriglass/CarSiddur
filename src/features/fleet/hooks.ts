import { useActiveDepartment } from "@/features/auth/useActiveDepartment";
import { useMyDepartments } from "@/features/auth/useMyDepartments";
import { useProfile } from "@/features/auth/useProfile";
import { carAdminKeys } from "@/features/admin/cars/queryKeys";
import { fetchDepartmentSettings } from "@/features/sadran/api";
import { sadranKeys } from "@/features/sadran/keys";
import { siddurKeys } from "@/features/siddur/queryKeys";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { showErrorToast } from "@/lib/rpc";
import { carOnDay, carReplacedKey } from "@/lib/siddurCarName";
import { dateKey } from "@/lib/time";

import {
  createCarMaintenance,
  deleteCarMaintenance,
  markIssueUnsafeMaintenance,
  updateCarMaintenance,
  fetchCars,
  fetchCarReplacedDays,
  type CarReplacedDay,
  fetchCarSeatConfigs,
  fetchDestinations,
  fetchMaintenanceBlocks,
  fetchMyTemporaryCars,
  fetchRideTypes,
  registerTemporaryCar,
  suggestDestination,
} from "./api";
import { canEditMaintenance } from "./maintenance";
import { fleetKeys } from "./queryKeys";

export function useCars(departmentId: string | undefined) {
  return useQuery({
    queryKey: fleetKeys.cars(departmentId),
    queryFn: () => fetchCars(departmentId as string),
    enabled: !!departmentId,
  });
}

export function useDestinations(departmentOverride?: string) {
  const active = useActiveDepartment();
  const departmentId = departmentOverride ?? active.departmentId;
  return useQuery({
    queryKey: [...fleetKeys.destinations(), departmentId],
    queryFn: () => fetchDestinations(departmentId as string),
    enabled: !!departmentId,
  });
}

export function useRideTypes(departmentOverride?: string) {
  const active = useActiveDepartment();
  const departmentId = departmentOverride ?? active.departmentId;
  return useQuery({
    queryKey: [...fleetKeys.rideTypes(), departmentId],
    queryFn: () => fetchRideTypes(departmentId as string),
    enabled: !!departmentId,
  });
}

export function useCarSeatConfigs(departmentId: string | undefined) {
  return useQuery({
    queryKey: fleetKeys.seatConfigs(departmentId),
    queryFn: () => fetchCarSeatConfigs(departmentId as string),
    enabled: !!departmentId,
  });
}

/** For the quick-request sheet's client-side free-window pre-check (`features/siddur/freeWindows.ts`). */
export function useTurnaroundMinutes(departmentId: string | undefined) {
  // Same row the board reads (`useDepartmentSettings`): one cached fetch, this hook only selects the field.
  return useQuery({
    queryKey: sadranKeys.departmentSettings(departmentId ?? ""),
    queryFn: () => fetchDepartmentSettings(departmentId as string),
    select: (settings) => settings.turnaround_minutes,
    enabled: !!departmentId,
  });
}

export function useMaintenanceBlocks(departmentId: string | undefined) {
  return useQuery({
    queryKey: fleetKeys.maintenanceBlocks(departmentId),
    queryFn: () => fetchMaintenanceBlocks(departmentId as string),
    enabled: !!departmentId,
    staleTime: 60_000,
  });
}

export function useMyTemporaryCars(ownerId: string | undefined) {
  const { departmentId } = useActiveDepartment();
  return useQuery({
    // SW1: one call whatever the department (it was one per department value while the page loaded); filtered here.
    queryKey: fleetKeys.myTemporaryCars(ownerId),
    queryFn: () => fetchMyTemporaryCars(ownerId as string),
    select: (cars) => cars.filter((car) => car.department_id === departmentId),
    enabled: !!ownerId,
    staleTime: 60_000,
  });
}

export function useRegisterTemporaryCarMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: registerTemporaryCar,
    onSuccess: (car) => {
      queryClient.invalidateQueries({ queryKey: fleetKeys.myTemporaryCars(car.owner_id ?? undefined) });
      queryClient.invalidateQueries({ queryKey: fleetKeys.cars(car.department_id) });
    },
    onError: showErrorToast,
  });
}

export function useSuggestDestinationMutation(departmentOverride?: string) {
  const active = useActiveDepartment();
  const departmentId = departmentOverride ?? active.departmentId;
  return useMutation({
    mutationFn: ({ name, zone }: { name: string; zone?: string }) => { if (!departmentId) throw new Error("Missing department"); return suggestDestination(departmentId, name, zone); },
    onError: showErrorToast,
  });
}

/**
 * A maintenance period changed (REQ §13.114): the bands on the siddur / board, the car page, the admin screens
 * and the rides the server flagged or un-flagged all refresh. Not week-scoped — a period can span weeks.
 */
function invalidateMaintenance(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ["fleet", "maintenanceBlocks"] });
  void queryClient.invalidateQueries({ queryKey: sadranKeys.all });
  void queryClient.invalidateQueries({ queryKey: siddurKeys.all });
  void queryClient.invalidateQueries({ queryKey: carAdminKeys.all });
}

export function useCreateCarMaintenanceMutation() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: createCarMaintenance, onSuccess: () => invalidateMaintenance(queryClient), onError: showErrorToast });
}

export function useUpdateCarMaintenanceMutation() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: updateCarMaintenance, onSuccess: () => invalidateMaintenance(queryClient), onError: showErrorToast });
}

export function useDeleteCarMaintenanceMutation() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: deleteCarMaintenance, onSuccess: () => invalidateMaintenance(queryClient), onError: showErrorToast });
}

export function useMarkIssueUnsafeMaintenanceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markIssueUnsafeMaintenance,
    onSuccess: () => invalidateMaintenance(queryClient),
    onError: showErrorToast,
  });
}

/**
 * `(car) => boolean`: may I create / move / resize / remove maintenance periods of this car? Mirror of the
 * server rule; the RPCs re-check. `forceStaff` is for screens only Sadranim/admins reach (the board).
 */
export function useCanEditMaintenance(departmentId: string | undefined, forceStaff = false) {
  const profile = useProfile().data;
  const memberships = useMyDepartments().data;
  const isDepartmentSadran = forceStaff || (memberships ?? []).some((m) => m.department_id === departmentId && m.role === "sadran");
  const isCarAdmin = (memberships ?? []).some((m) => m.department_id === departmentId && m.is_car_admin);
  const isAdmin = !!profile?.is_admin;
  const profileId = profile?.id;
  return useCallback(
    (car: { responsible_id?: string | null; type?: string } | undefined) =>
      canEditMaintenance({
        isAdmin,
        isDepartmentSadran,
        profileId,
        carResponsibleId: car?.responsible_id,
        isCarAdminOfSharedCar: isCarAdmin && car?.type === "shared",
      }),
    [isAdmin, isDepartmentSadran, isCarAdmin, profileId],
  );
}

function toReplacedDaysMap(rows: readonly CarReplacedDay[]): ReadonlyMap<string, string | null> {
  return new Map(rows.map((row) => [carReplacedKey(row.car_id, row.day), row.plate] as const));
}

/**
 * RC2: which of these cars show as "(חלופי)" on which days in [from, to] (`yyyy-MM-dd`, Asia/Jerusalem). A Map keyed
 * `carReplacedKey(car, day)` → the replacement's plate (null when none was recorded). Use with `carOnDay()`.
 */
export function useCarReplacedDays(carIds: readonly string[], from: string | undefined, to: string | undefined) {
  return useQuery({
    queryKey: fleetKeys.replacedDays(carIds, from, to),
    queryFn: () => fetchCarReplacedDays(carIds, from as string, to as string),
    // The cache is saved to the browser as JSON: keep the rows there, build the Map on read.
    select: toReplacedDaysMap,
    enabled: carIds.length > 0 && !!from && !!to,
    staleTime: 60_000,
  });
}

/** RC2: a week's last day (`yyyy-MM-dd`), plain date arithmetic. */
export function weekLastDay(weekStart: string): string {
  return new Date(Date.parse(`${weekStart}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
}

/**
 * RC2: `onDay(car, day)` - the car as it reads on that day ("(חלופי)" per day, `carOnDay`), for the cars and the days
 * [from, to] a screen shows. Until the days load, the live switch decides (as before RC2).
 */
export function useCarsOnDay(carIds: readonly string[], from: string | undefined, to: string | undefined) {
  const replacedDays = useCarReplacedDays(carIds, from, to).data;
  const today = dateKey(new Date());
  return useCallback(
    <C extends Parameters<typeof carOnDay>[0]>(car: C, day: string | null | undefined): C => carOnDay(car, replacedDays, day, today),
    [replacedDays, today],
  );
}
