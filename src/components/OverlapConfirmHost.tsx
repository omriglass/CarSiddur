import { useCallback, useEffect, useState } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { he } from "@/i18n/he";
import { registerMaintenanceOverlapAsker } from "@/lib/overlapConfirm";

/** DB3: the one "the car is in maintenance - place anyway?" dialog of the app. Mounted once in `main.tsx`. */
export function OverlapConfirmHost() {
  const [resolve, setResolve] = useState<((accepted: boolean) => void) | null>(null);
  const ask = useCallback(() => new Promise<boolean>((done) => { setResolve(() => done); }), []);
  useEffect(() => {
    registerMaintenanceOverlapAsker(ask);
    return () => registerMaintenanceOverlapAsker(null);
  }, [ask]);
  const settle = (accepted: boolean) => {
    resolve?.(accepted);
    setResolve(null);
  };
  return resolve ? (
    <ConfirmDialog
      open
      onOpenChange={(open) => { if (!open) settle(false); }}
      title={he.overlapConfirm.title}
      description={he.overlapConfirm.body}
      confirmLabel={he.overlapConfirm.confirm}
      onConfirm={() => settle(true)}
    />
  ) : null;
}
