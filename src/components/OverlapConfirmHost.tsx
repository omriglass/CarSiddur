import { useCallback, useEffect, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { he } from "@/i18n/he";
import { registerMaintenanceOverlapAsker, type MaintenanceQuestionLabels } from "@/lib/overlapConfirm";

/** DB3: the one "the car is in maintenance - place anyway?" dialog of the app. Mounted once in `main.tsx`. */
export function OverlapConfirmHost() {
  const [resolve, setResolve] = useState<((accepted: boolean) => void) | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [labels, setLabels] = useState<MaintenanceQuestionLabels | null>(null);
  const open = useRef<((accepted: boolean) => void) | null>(null);
  const ask = useCallback((text: string | null, nextLabels?: MaintenanceQuestionLabels) => new Promise<boolean>((done) => {
    // a second question while one is open: the first one is answered "no" (never left hanging)
    open.current?.(false);
    open.current = done;
    setBody(text);
    setLabels(nextLabels ?? null);
    setResolve(() => done);
  }), []);
  useEffect(() => {
    registerMaintenanceOverlapAsker(ask);
    return () => registerMaintenanceOverlapAsker(null);
  }, [ask]);
  const settle = (accepted: boolean) => {
    resolve?.(accepted);
    if (open.current === resolve) open.current = null;
    setResolve(null);
  };
  return resolve ? (
    <ConfirmDialog
      open
      onOpenChange={(open) => { if (!open) settle(false); }}
      title={labels?.title ?? he.overlapConfirm.title}
      description={body ?? he.overlapConfirm.body}
      confirmLabel={labels?.confirm ?? he.overlapConfirm.confirm}
      onConfirm={() => settle(true)}
    />
  ) : null;
}
