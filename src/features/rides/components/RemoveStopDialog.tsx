// REQ item 289 (owner 2026-12-09): removing a stop. Opened by tapping a stop of the ride's own trip in the stops view
// ("פרטים"). Whoever gets on / off there is asked about, one row each: keep them for that way (they ride from its start /
// to its end - chosen by default) or take them off that way. The hours never move; "נודיע ל: …" before saving.
import { useState } from "react";
import { toast } from "sonner";

import { FormDialog } from "@/components/FormDialog";
import { he, t, tv } from "@/i18n/he";
import { cn } from "@/lib/utils";

import type { RideStopPlace } from "../api";
import { useRemoveRideStopMutation, useRideStopRemovePreviewQuery } from "../hooks";
import { namesList } from "../rideSummary";

export interface RemoveStopTarget {
  leg: "out" | "return";
  place: RideStopPlace;
  name: string;
}

export interface RemoveStopDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rideId: string;
  expectedVersion: number;
  departmentId: string;
  weekStart: string;
  target: RemoveStopTarget;
}

function Chip({ active, onClick, children, testId }: { active: boolean; onClick: () => void; children: string; testId: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      data-testid={testId}
      className={cn(
        "rounded-full border px-3 py-1 text-sm",
        active ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background",
      )}
    >
      {children}
    </button>
  );
}

export function RemoveStopDialog({ open, onOpenChange, rideId, expectedVersion, departmentId, weekStart, target }: RemoveStopDialogProps) {
  const preview = useRideStopRemovePreviewQuery(rideId, expectedVersion, target.leg, target.place, open);
  const mutation = useRemoveRideStopMutation();
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const riders = preview.data?.riders ?? [];
  const toggle = (id: string, drop: boolean) => setRemoved((prev) => {
    const next = new Set(prev);
    if (drop) next.add(id); else next.delete(id);
    return next;
  });
  const told = [...new Set([...(preview.data?.notify ?? []), ...riders.filter((r) => removed.has(r.id)).map((r) => r.name ?? "")])]
    .filter(Boolean);

  function submit() {
    mutation.mutate(
      { rideId, expectedVersion, leg: target.leg, place: target.place, remove: [...removed], departmentId, weekStart },
      {
        onSuccess: () => {
          toast.success(he.rideStop.removed);
          onOpenChange(false);
        },
      },
    );
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={tv("rideStop.removeTitle", { place: target.name })}
      onSubmit={submit}
      submitLabel={he.rideStop.removeSubmit}
      cancelLabel={he.rideStop.removeBack}
      loading={mutation.isPending}
      submitDisabled={!preview.data}
    >
      <div className="space-y-3" data-testid="remove-stop-dialog">
        {preview.isLoading ? <p className="text-sm text-muted-foreground">{he.rideStop.loading}</p> : null}
        {riders.map((rider) => {
          const name = rider.name ?? "";
          const drop = removed.has(rider.id);
          return (
            <div key={rider.id} className="space-y-1.5" data-testid="remove-stop-rider">
              <p className="text-sm font-medium">
                {tv(rider.side === "on" ? "rideStop.riderOn" : "rideStop.riderOff", { name, place: target.name })}
              </p>
              <div className="flex flex-wrap gap-2">
                <Chip active={!drop} onClick={() => toggle(rider.id, false)} testId="remove-stop-keep">
                  {tv(rider.side === "on" ? "rideStop.keepOn" : "rideStop.keepOff", { place: rider.keep_place ?? "" })}
                </Chip>
                <Chip active={drop} onClick={() => toggle(rider.id, true)} testId="remove-stop-drop">
                  {rider.leg === "out" ? he.rideStop.dropOut : he.rideStop.dropReturn}
                </Chip>
              </div>
            </div>
          );
        })}
        {preview.data ? (
          <p className="text-sm text-muted-foreground" data-testid="remove-stop-told">
            {told.length ? tv("rideStop.told", { names: namesList(told) }) : t("rideStop.nobody")}
          </p>
        ) : null}
      </div>
    </FormDialog>
  );
}
