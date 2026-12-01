// R24U3 (owner 2026-12-01): taking a person off a ride asks first and names who will be told - from the server's own
// rule (a rolled-back dry run of remove_ride_person). When the dry run cannot answer, the question still comes, without
// the names line; a removal the server would refuse goes straight to the real call, which says why.
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { he, tv } from "@/i18n/he";

import { fetchRemoveRidePersonTold } from "./api";

interface Ask { name: string; told: string[] | undefined }

export function useConfirmRemovePerson() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  function settle(ok: boolean) {
    resolver.current?.(ok);
    resolver.current = null;
    setAsk(null);
  }

  /** true = remove (the person said yes, or the server would refuse anyway and the real call shows why). */
  async function confirmRemove(rideId: string, expectedVersion: number, key: string, name: string): Promise<boolean> {
    let told: string[] | null | undefined;
    try { told = await fetchRemoveRidePersonTold(rideId, expectedVersion, key); } catch { told = undefined; }
    if (told === null) return true;
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setAsk({ name, told });
    });
  }

  const description = !ask?.told ? undefined
    : ask.told.length ? tv("addPassengers.removeAskTold", { names: ask.told.join(", ") }) : he.addPassengers.removeAskNobody;
  const dialog = (
    <ConfirmDialog
      open={!!ask}
      onOpenChange={(open) => { if (!open) settle(false); }}
      title={ask ? tv("addPassengers.removeAskTitle", { name: ask.name }) : ""}
      description={description}
      confirmLabel={he.addPassengers.removeAskConfirm}
      cancelLabel={he.addPassengers.back}
      destructive
      onConfirm={() => settle(true)}
    />
  );
  return { confirmRemove, dialog };
}
