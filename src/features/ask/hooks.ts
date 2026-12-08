import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession } from "@/features/auth/useSession";
import { useCars, useDestinations, useRideTypes } from "@/features/fleet/hooks";

import { ackAskDisclaimer, adminSetAskAccess, fetchAskAccess, fetchAskReviewTurns, probeAsk, setAskEvalCase, setMyAskHidden } from "./api";
import { askKeys } from "./keys";

/** The member's opt-in row (null = not opted in). */
export function useAskAccess(profileId?: string) {
  const { session } = useSession();
  const id = profileId ?? session?.user.id;
  return useQuery({ queryKey: askKeys.access(id), queryFn: () => fetchAskAccess(id as string), enabled: !!id, staleTime: 5 * 60_000 });
}

/** "+" offers the chat: opted in by an admin and not hidden in the profile. */
export function useAskOffered(): boolean {
  const access = useAskAccess();
  return !!access.data && !access.data.hidden;
}

/** Owner 2026-11-20: is the service usable (asked when the "+" sheet opens; kept for the session's next opens). */
export function useAskProbe(enabled: boolean) {
  return useQuery({ queryKey: askKeys.probe(), queryFn: probeAsk, enabled, staleTime: 5 * 60_000, retry: false });
}

export function useSetMyAskHiddenMutation() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: setMyAskHidden, onSettled: () => queryClient.invalidateQueries({ queryKey: askKeys.all }) });
}

export function useAckAskDisclaimerMutation() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ackAskDisclaimer, onSettled: () => queryClient.invalidateQueries({ queryKey: askKeys.all }) });
}

export function useAdminSetAskAccessMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ profileId, enabled }: { profileId: string; enabled: boolean }) => adminSetAskAccess(profileId, enabled),
    onSettled: () => queryClient.invalidateQueries({ queryKey: askKeys.all }),
  });
}

/** The lists the chat's names are matched against when its draft fills the form: places, ride types, cars. */
export function useAskFormCatalog(departmentId: string | undefined) {
  const destinations = useDestinations(departmentId);
  const rideTypes = useRideTypes(departmentId);
  const cars = useCars(departmentId);
  const data = destinations.data && rideTypes.data && cars.data
    ? {
      destinations: destinations.data,
      rideTypes: rideTypes.data.map((t) => ({ id: t.id, name: t.name_he })),
      cars: cars.data.map((c) => ({ id: c.id, name: c.name })),
    }
    : undefined;
  return { data, isError: destinations.isError || rideTypes.isError || cars.isError };
}

/** REQ item 258 (f): the admin review screen's turns (the last month - what the database keeps). */
export function useAskReviewQuery() {
  return useQuery({
    queryKey: askKeys.review(),
    queryFn: () => fetchAskReviewTurns(new Date(Date.now() - 31 * 24 * 60 * 60_000)),
    staleTime: 30_000,
  });
}

export function useSetAskEvalCaseMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ turnId, expect }: { turnId: string; expect: Record<string, unknown> | null }) => setAskEvalCase(turnId, expect),
    onSettled: () => queryClient.invalidateQueries({ queryKey: askKeys.review() }),
  });
}
