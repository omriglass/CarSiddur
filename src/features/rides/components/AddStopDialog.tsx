import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DestinationCombobox, type DestinationValue } from "@/components/DestinationCombobox";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { useDestinations } from "@/features/fleet/hooks";
import { he, tv } from "@/i18n/he";
import { parseRideRoute } from "@/lib/rideRoute";

import type { RidePassengerInput, RideStopTiming } from "../api";
import { useAddRideStopMutation, useRideStopOptionsQuery } from "../hooks";
import { rideLegs } from "../rideStretches";
import { gapLabel, gapRefusal, stopPassengers, stopPlaceOf, stopSummaryLines } from "../rideStop";

function Chip({ on, children, onClick, testId, disabled }: { on: boolean; children: React.ReactNode; onClick: () => void; testId?: string; disabled?: boolean }) {
  return (
    <Button type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} onClick={onClick} data-testid={testId} disabled={disabled}
      className="min-h-10 rounded-full">
      {children}
    </Button>
  );
}

interface AddStopProps {
  rideId: string;
  expectedVersion: number;
  departmentId: string;
  weekStart: string;
  route?: unknown;
  /** People getting off (on the way back: on) at the new stop; their names title the sheet. */
  passengers?: readonly RidePassengerInput[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onAdded?: () => void;
  disabled?: boolean;
}

/**
 * REQ item 289 (owner 2026-12-08, mock option 1): a new stop along the way. A new place, the direction, then the gaps
 * the server tried - each with its extra minutes, the shortest picked - and the stop's time and who is told. The
 * ride's hours never move (owner) and a stop that does not fit them is still added. A long detour asks first.
 * The stop becomes a stop of the ride's main trip (`add_ride_stop`). Opened from its own "+ עצירה" button, or from
 * "+ נוסע/ת" -> "+ מקום חדש" with the people getting off (on) there (`passengers`, controlled `open`). The sheet (and
 * its reads) mounts only while open.
 */
export function AddStopDialog(props: AddStopProps) {
  const { open: openProp, onOpenChange, disabled, route } = props;
  const controlled = openProp !== undefined;
  const [openSelf, setOpenSelf] = useState(false);
  const open = controlled ? openProp : openSelf;
  const setOpen = (next: boolean) => { if (controlled) onOpenChange?.(next); else setOpenSelf(next); };
  const legs = rideLegs(parseRideRoute(route));
  return (
    <>
      {controlled ? null : (
        <Button type="button" variant="outline" className="w-full" disabled={disabled || !legs.length} onClick={() => setOpen(true)} data-testid="ride-stop-add">
          {he.rideStop.button}
        </Button>
      )}
      {open ? <AddStopSheet {...props} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function AddStopSheet({ rideId, expectedVersion, departmentId, weekStart, route, passengers, onAdded, onClose }: AddStopProps & { onClose: () => void }) {
  const points = parseRideRoute(route);
  const legs = rideLegs(points);
  const [place, setPlace] = useState<DestinationValue | null>(null);
  const [leg, setLeg] = useState<"out" | "return" | null>(legs[0] ?? null);
  // owner 2026-12-08: a stop never moves the ride's hours - no timing choice
  const timing: RideStopTiming = "earlier";
  // the gap picked by hand, for the list it was picked in (a new list starts from its shortest gap)
  const [pick, setPick] = useState<{ list: unknown; index: number } | null>(null);
  const [askDetour, setAskDetour] = useState(false);

  const destinations = useDestinations(departmentId);
  const stopPlace = stopPlaceOf(place);
  const options = useRideStopOptionsQuery(rideId, expectedVersion, leg, stopPlace, timing);
  const mutation = useAddRideStopMutation();
  const list = options.data?.options ?? [];
  const picked = pick && pick.list === options.data ? pick.index : (options.data?.shortest ?? null);
  const chosen = picked != null ? list[picked] : undefined;

  async function save(acceptLongDetour: boolean) {
    if (!chosen || !leg || !stopPlace) return;
    if (chosen.detour_problem && !acceptLongDetour) { setAskDetour(true); return; }
    setAskDetour(false);
    await mutation.mutateAsync({
      rideId, expectedVersion, leg, after: chosen.after, place: stopPlace, timing, acceptLongDetour,
      passengers: passengers?.length ? stopPassengers(passengers, leg, stopPlace) : undefined,
      departmentId, weekStart,
    }).then(() => {
      toast.success(he.rideStop.added);
      onClose();
      onAdded?.();
    }).catch(() => undefined);   // the mutation already said what went wrong
  }

  const names = (passengers ?? []).map((p) => p.display_name).filter(Boolean);
  const title = names.length ? tv("rideStop.titleForPeople", { names: names.join(", ") }) : he.rideStop.title;

  return (
    <>
      <FormDialog
        open
        onOpenChange={(next) => { if (!mutation.isPending && !next) onClose(); }}
        title={title}
        onSubmit={() => { void save(false); }}
        submitLabel={he.rideStop.submit}
        loading={mutation.isPending}
        submitDisabled={!chosen?.ok}
      >
        <div className="space-y-4" data-testid="ride-stop-sheet">
          <div className="space-y-1">
            <p className="text-sm font-medium">{he.rideStop.place}</p>
            <DestinationCombobox destinations={destinations.data ?? []} value={place} onChange={setPlace} placeholder={he.rideStop.place} />
          </div>

          {legs.length === 2 ? (
            <div className="space-y-1" role="group" aria-label={he.rideStop.leg}>
              <p className="text-sm font-medium">{he.rideStop.leg}</p>
              <div className="flex flex-wrap gap-2">
                {legs.map((l) => (
                  <Chip key={l} on={leg === l} onClick={() => setLeg(l)} testId={`ride-stop-leg-${l}`}>{he.addPassengers.legTitle[l]}</Chip>
                ))}
              </div>
            </div>
          ) : null}

          {stopPlace ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">{he.rideStop.gaps}</p>
              {options.isLoading ? <p className="text-sm text-muted-foreground">{he.rideStop.loading}</p> : null}
              {options.isError ? (
                <p className="rounded-md bg-destructive/10 px-2.5 py-1.5 text-sm text-destructive" data-testid="ride-stop-error">
                  {options.error instanceof Error ? options.error.message : he.errors.invalidRideStop}
                </p>
              ) : null}
              {list.map((option, i) => {
                const refusal = gapRefusal(option);
                return (
                  <button
                    key={option.after}
                    type="button"
                    disabled={!option.ok}
                    aria-pressed={picked === i}
                    onClick={() => setPick({ list: options.data, index: i })}
                    data-testid={`ride-stop-gap-${i}`}
                    className={`flex min-h-12 w-full flex-col items-stretch rounded-lg border px-3 py-2 text-start text-sm disabled:opacity-60 ${picked === i ? "border-2 border-primary bg-muted font-semibold" : ""}`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span>{option.from_name ? gapLabel(option) : he.rideStop.gaps}</span>
                      <span className="flex items-center gap-1.5">
                        {options.data?.shortest === i ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">{he.rideStop.shortest}</span>
                        ) : null}
                        {option.added_minutes != null ? (
                          <span className={option.detour_problem ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>
                            <span dir="ltr" className="tabular-nums">+{option.added_minutes}</span> {he.rideStop.minutesUnit}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    {option.ok && option.detour_problem ? (
                      <span className="text-xs font-normal text-amber-700 dark:text-amber-400" data-testid={`ride-stop-gap-${i}-long`}>{he.rideStop.longDetour}</span>
                    ) : null}
                    {refusal ? <span className="text-xs font-normal text-destructive">{refusal}</span> : null}
                  </button>
                );
              })}
              {chosen?.ok ? (
                <div className="space-y-0.5 rounded-md bg-muted px-3 py-2 text-sm" data-testid="ride-stop-summary">
                  {stopSummaryLines(chosen, names.length ? (options.data?.everyone ?? []) : []).map((line) => <p key={line}>{line}</p>)}
                  {names.length ? <p>{tv(leg === "out" ? "rideStop.peopleOff" : "rideStop.peopleOn", { names: names.join(", ") })}</p> : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </FormDialog>
      <ConfirmDialog
        open={askDetour}
        onOpenChange={(next) => { if (!next) setAskDetour(false); }}
        title={he.rideStop.detourTitle}
        description={tv("rideStop.detourBody", { minutes: String(chosen?.added_minutes ?? 0), limit: String(chosen?.detour_limit_minutes ?? 0) })}
        confirmLabel={he.rideStop.detourConfirm}
        loading={mutation.isPending}
        onConfirm={() => { void save(true); }}
      />
    </>
  );
}
