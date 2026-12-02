import { formatInTimeZone } from "date-fns-tz";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TireDiagram, TireLegend } from "@/features/carCare/components/TireFillPanel";
import { he } from "@/i18n/he";
import type { TireState } from "@/lib/enums";
import { TZ } from "@/lib/time";
import { cn } from "@/lib/utils";

import type { CarHistoryEntry, TireStates } from "../lib/history";

/** Same colours as the fill screen's tires (`TireFillPanel`): ok green, 2–5 PSI added orange, more than 5 red. */
const WHEEL_CLASS: Record<TireState, string> = {
  unchecked: "fill-none stroke-muted-foreground/70",
  ok: "fill-available stroke-available",
  low: "fill-maintenance stroke-maintenance",
  very_low: "fill-destructive stroke-destructive",
};

/**
 * REQ item 280 (owner 2026-12-02, option "רכב קטן בלבד"): a tire fill in the car history as a small top view of the
 * car — four wheels and the spare coloured by what was done, front up, physical left/right (as the fill screen's drawing).
 */
export function TireFillMiniCar({ tires }: { tires: TireStates }) {
  const wheel = (position: keyof TireStates, x: number, y: number) => (
    <rect
      x={x} y={y} width="7" height="12" rx="2.5" strokeWidth="1.6"
      strokeDasharray={tires[position] === "unchecked" ? "2 1.6" : undefined}
      className={WHEEL_CLASS[tires[position]]}
      data-tire={position} data-tire-state={tires[position]}
    />
  );
  return (
    <svg viewBox="0 0 40 58" className="h-[64px] w-[44px] shrink-0" role="img" data-testid="tire-mini-car"
      aria-label={`${he.carPage.historyKindTireFill}: ${(Object.keys(tires) as (keyof TireStates)[]).map((p) => `${he.carCare.tirePosition[p]} ${he.carCare[`tireLegend${STATE_KEY[tires[p]]}`]}`).join(", ")}`}>
      <path d="M14 3 H26 Q31 3 31 9 V50 Q31 55 26 55 H14 Q9 55 9 50 V9 Q9 3 14 3 Z" className="fill-muted stroke-muted-foreground/60" strokeWidth="1" />
      <path d="M12 16 H28 L26 23 H14 Z" className="fill-background stroke-muted-foreground/60" strokeWidth="0.7" />
      {wheel("front_left", 1, 8)}
      {wheel("front_right", 32, 8)}
      {wheel("rear_left", 1, 37)}
      {wheel("rear_right", 32, 37)}
      <circle cx="20" cy="45" r="4.2" strokeWidth="1.4" strokeDasharray={tires.spare === "unchecked" ? "2 1.6" : undefined}
        className={WHEEL_CLASS[tires.spare]} data-tire="spare" data-tire-state={tires.spare} />
    </svg>
  );
}

const STATE_KEY = { unchecked: "Unchecked", ok: "Ok", low: "Low", very_low: "VeryLow" } as const satisfies Record<TireState, string>;

interface TireFillDialogProps {
  entry: CarHistoryEntry | null;
  onOpenChange: (open: boolean) => void;
}

/** A past tire fill, read-only: that fill's colours, the PSI the car asked for then beside each wheel, the legend. */
export function TireFillDialog({ entry, onOpenChange }: TireFillDialogProps) {
  const open = !!entry && !!entry.tires;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm" data-testid="tire-fill-dialog">
        {entry && entry.tires ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-baseline gap-x-2">
                {he.carPage.historyKindTireFill}
                <span className={cn("text-sm font-normal text-muted-foreground")} dir="ltr">
                  {formatInTimeZone(new Date(entry.createdAt), TZ, "dd/MM/yyyy HH:mm")}
                </span>
              </DialogTitle>
              <DialogDescription>
                {entry.reporterName ? `${he.carPage.historyReporter} ${entry.reporterName}` : null}
              </DialogDescription>
            </DialogHeader>
            <TireDiagram value={entry.tires} psi={entry.psi ?? null} />
            <TireLegend />
            {entry.note ? <p className="text-sm text-muted-foreground">{entry.note}</p> : null}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
