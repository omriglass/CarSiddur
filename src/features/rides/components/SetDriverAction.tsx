// WH1 (REQ item 282, owner 2026-12-02/03): "הגדרה כנהג/ת" in the אנשים tab. Same look for every kind of rider (merged,
// companion, "+ נוסעים"); greyed with the server's short reason when they cannot drive this ride; a confirmation that
// says the old driver stays and who is told; a הקפצה rider is asked first (it becomes a round trip they drive).
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { he, tv } from "@/i18n/he";
import { AppError } from "@/lib/rpc";

import type { RideDriverChoices } from "../api";
import { useSetRideDriverFromPeopleMutation } from "../hooks";
import { driverChoiceReason, toldNames } from "../driverChoice";
import type { RidePerson } from "../ridePeople";

export interface SetDriverActionProps {
  rideId: string;
  expectedVersion: number;
  person: RidePerson;
  people: readonly RidePerson[];
  choices: RideDriverChoices;
  viewerId: string | null | undefined;
  departmentId: string;
  weekStart: string;
  /** Called once the driver changed (the person dialog closes). */
  onDone?: () => void;
}

export function SetDriverAction({ rideId, expectedVersion, person, people, choices, viewerId, departmentId, weekStart, onDone }: SetDriverActionProps) {
  const mutation = useSetRideDriverFromPeopleMutation();
  const [confirming, setConfirming] = useState(false);
  const [askRoundTrip, setAskRoundTrip] = useState(false);
  if (!choices.available) return null;
  const reason = driverChoiceReason(person, choices);
  const oldDriver = people.find((entry) => entry.source === "driver");
  const names = choices.told ? toldNames(people, viewerId) : [];
  const toldLine = names.length
    ? tv("addPassengers.setDriver.told", {
      names: names.map((name, index) => (index === 0 ? name : `${index === names.length - 1 ? he.addPassengers.setDriver.toldLast : he.addPassengers.setDriver.toldJoin}${name}`)).join(""),
    })
    : null;

  function run(roundTrip: boolean) {
    mutation.mutate(
      { rideId, personKey: person.key, expectedVersion, roundTrip, departmentId, weekStart },
      {
        onSuccess: () => {
          setConfirming(false); setAskRoundTrip(false);
          toast.success(tv("addPassengers.setDriver.done", { name: person.display_name }));
          onDone?.();
        },
        onError: (error) => {
          setConfirming(false);
          if (error instanceof AppError && error.code === "own_dropoff_driver_choice") setAskRoundTrip(true);
        },
      },
    );
  }

  return (
    <div className="space-y-1">
      <Button type="button" variant="outline" className="w-full" disabled={!!reason || mutation.isPending}
        data-testid="ride-person-set-driver" onClick={() => setConfirming(true)}>
        {he.addPassengers.setDriver.action}
      </Button>
      {reason ? (
        <p className="text-xs text-muted-foreground" data-testid="ride-person-set-driver-why">{he.addPassengers.setDriver.why[reason]}</p>
      ) : null}
      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => { if (!open && !mutation.isPending) setConfirming(false); }}
        title={tv("addPassengers.setDriver.confirmTitle", { name: person.display_name })}
        description={(
          <span className="block space-y-1">
            {oldDriver ? <span className="block">{tv("addPassengers.setDriver.oldStays", { name: oldDriver.display_name })}</span> : null}
            {toldLine ? <span className="block">{toldLine}</span> : null}
          </span>
        )}
        confirmLabel={he.addPassengers.setDriver.confirm}
        cancelLabel={he.addPassengers.setDriver.cancel}
        loading={mutation.isPending}
        onConfirm={() => run(false)}
      />
      <ConfirmDialog
        open={askRoundTrip}
        onOpenChange={(open) => { if (!open && !mutation.isPending) setAskRoundTrip(false); }}
        title={tv("rideDriver.ownDropTitle", { name: person.display_name })}
        description={he.rideDriver.ownDropBody}
        confirmLabel={he.rideDriver.ownDropRoundTrip}
        cancelLabel={he.common.back}
        loading={mutation.isPending}
        onConfirm={() => run(true)}
      />
    </div>
  );
}
