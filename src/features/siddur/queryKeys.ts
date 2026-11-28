export const siddurKeys = {
  /** Root key — invalidate every `siddur`-feature query at once (REFACTOR_BACKLOG.md 1.4). */
  all: ["siddur"] as const,
  departments: () => ["siddur", "departments"] as const,
  currentWeekStart: () => ["siddur", "currentWeekStart"] as const,
  weeks: (departmentId: string | undefined) => ["siddur", "weeks", departmentId] as const,
  boardRides: (departmentId: string, weekStart: string) =>
    ["siddur", "boardRides", departmentId, weekStart] as const,
  boardRideById: (rideId: string | undefined) => ["siddur", "boardRideById", rideId] as const,
  carForRide: (carId: string | undefined) => ["siddur", "carForRide", carId] as const,
  carStartLocations: (departmentId: string | undefined, weekStart: string | undefined) =>
    ["siddur", "carStartLocations", departmentId, weekStart] as const,
  carLocations: (departmentId: string | undefined, weekStart: string | undefined) =>
    ["siddur", "carLocations", departmentId, weekStart] as const,
  myUpcomingRides: (profileId: string | undefined, departmentId: string | undefined) =>
    ["siddur", "myUpcomingRides", profileId, departmentId] as const,
  ridesOnCars: (carIds: readonly string[]) => ["siddur", "ridesOnCars", ...carIds] as const,
  myChildren: (profileId: string | undefined) => ["siddur", "myChildren", profileId] as const,
  myChildrenRides: (departmentId: string | undefined, childIds: readonly string[], guardianIds: readonly string[] = []) =>
    ["siddur", "myChildrenRides", departmentId, ...childIds, "g", ...guardianIds] as const,
  myCoGuardians: (departmentId: string | undefined) => ["siddur", "myCoGuardians", departmentId] as const,
  // `rideChanges` moved to `src/features/rides/keys.ts` (R8: the query moved to `rides/hooks.ts`).
  weekExport: (departmentId: string, weekStart: string) =>
    ["siddur", "weekExport", departmentId, weekStart] as const,
};
