// REQ item 283 (owner 2026-12-03): taking out someone who rides on their own request (a guest request on someone else's
// ride) asks what happens to it - back to waiting with the people riding with them, back to waiting alone (those people
// stay on the ride), or only out (the request is cancelled). The told line comes from the server's own rule.
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { he, tv } from "@/i18n/he";

import { fetchRemoveRideRequesterTold, type RemoveRequesterMode } from "../api";
import { useRemoveRideRequesterMutation } from "../hooks";
import type { RidePerson } from "../ridePeople";

export interface RemoveRequesterDialogProps {
  rideId: string;
  expectedVersion: number;
  person: RidePerson;
  /** The other people on the same request (companions, children, named guests). */
  others: readonly RidePerson[];
  departmentId: string;
  weekStart: string;
  onClose: () => void;
}

/** "רותי ונועם", "רותי, נועם ודנה". */
function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")}${he.addPassengers.removeOwn.and}${names[names.length - 1]}`;
}

export function RemoveRequesterDialog({ rideId, expectedVersion, person, others, departmentId, weekStart, onClose }: RemoveRequesterDialogProps) {
  const mutation = useRemoveRideRequesterMutation();
  const [mode, setMode] = useState<RemoveRequesterMode>("wait_all");
  const [told, setTold] = useState<{ mode: RemoveRequesterMode; names: string[] | null } | null>(null);
  const name = person.display_name.trim();
  const othersText = joinNames(others.map((other) => other.display_name.trim()));
  const requestId = person.request_id as string;

  useEffect(() => {
    let live = true;
    fetchRemoveRideRequesterTold(rideId, requestId, expectedVersion, mode)
      .then((names) => { if (live) setTold({ mode, names }); })
      .catch(() => { if (live) setTold({ mode, names: null }); });
    return () => { live = false; };
  }, [rideId, requestId, expectedVersion, mode]);

  const toldNames = told?.mode === mode ? told.names : null;
  const toldLine = toldNames == null ? null
    : toldNames.length ? tv("addPassengers.removeAskTold", { names: toldNames.join(", ") }) : he.addPassengers.removeAskNobody;
  const t = he.addPassengers.removeOwn;
  const option = (value: RemoveRequesterMode, label: string, hint: string) => (
    <label className="flex min-h-11 items-start gap-2 rounded-md border p-2 text-sm">
      <RadioGroupItem value={value} className="mt-0.5" data-testid={`remove-own-${value}`} />
      <span><span className="font-medium">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
    </label>
  );

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }}
      title={tv("addPassengers.removeAskTitle", { name })}
      description={others.length ? tv("addPassengers.removeOwn.ownRequestWith", { name, others: othersText }) : tv("addPassengers.removeOwn.ownRequest", { name })}
      confirmLabel={he.addPassengers.removeAskConfirm}
      cancelLabel={he.addPassengers.back}
      destructive
      loading={mutation.isPending}
      onConfirm={() => mutation.mutate(
        { rideId, requestId, expectedVersion, mode, departmentId, weekStart },
        { onSuccess: () => { toast.success(tv("addPassengers.removeOwn.done", { name })); onClose(); } },
      )}
    >
      <div className="space-y-2" data-testid="remove-own-choices">
        <RadioGroup value={mode} onValueChange={(value) => setMode(value as RemoveRequesterMode)} className="gap-1.5">
          {others.length ? (
            <>
              {option("wait_all", tv("addPassengers.removeOwn.waitAll", { name }), tv("addPassengers.removeOwn.waitAllHint", { others: othersText }))}
              {option("wait_alone", tv("addPassengers.removeOwn.waitAlone", { name }), tv("addPassengers.removeOwn.waitAloneHint", { others: othersText }))}
            </>
          ) : option("wait_all", tv("addPassengers.removeOwn.waitOnly", { name }), t.waitOnlyHint)}
          {option("remove", tv("addPassengers.removeOwn.remove", { name }),
            others.length ? tv("addPassengers.removeOwn.removeHintWith", { name, others: othersText }) : tv("addPassengers.removeOwn.removeHint", { name }))}
        </RadioGroup>
        {toldLine ? <p className="text-sm text-muted-foreground" data-testid="remove-own-told">{toldLine}</p> : null}
      </div>
    </ConfirmDialog>
  );
}
