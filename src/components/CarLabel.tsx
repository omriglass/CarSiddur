import type { ReactNode } from "react";

import { he } from "@/i18n/he";
import { formatPlate } from "@/lib/plate";
import type { CarLabelParts } from "@/lib/siddurCarName";
import { cn } from "@/lib/utils";

/**
 * RC2 (owner 2026-12-04): a car's name as it reads on one day. Not replaced: "name · code". Replaced with a code or a
 * plate to show: the name, then the yellow "חלופי" box (the car menu's look) holding them, so nobody reads them as the
 * regular car's. Replaced with nothing to show: "name (חלופי)" - the plain form of every name-only place.
 */
export function CarLabel({ parts, showPlate = false, stacked = false, className, nameClassName }: {
  parts: CarLabelParts;
  /** Also show the replacement's plate in the box (the ride sheet); otherwise the code, or the plate when there is no code. */
  showPlate?: boolean;
  /** Narrow grid header: the code / box on its own line under the name. */
  stacked?: boolean;
  className?: string;
  nameClassName?: string;
}) {
  const plate = parts.replaced && (showPlate || !parts.code) ? parts.plate : null;
  const name = <span className={nameClassName}>{parts.name}</span>;
  let extra: ReactNode = null;
  if (!parts.replaced) {
    extra = parts.code ? <span className="whitespace-nowrap font-semibold" dir="ltr" data-testid="car-label-code">{parts.code}</span> : null;
  } else if (!parts.code && !plate) {
    extra = <span className="whitespace-nowrap" data-testid="car-label-replaced">{he.siddurCar.replacementTag}</span>;
  } else {
    extra = (
      <span
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-amber-500 bg-amber-100 px-1 py-px text-xs font-normal text-amber-950 dark:bg-amber-950 dark:text-amber-100"
        data-testid="car-label-replaced"
      >
        <span className="rounded bg-amber-500 px-1 font-semibold text-black">{he.siddurCar.replacementChip}</span>
        {parts.code ? <span className="font-semibold" dir="ltr" data-testid="car-label-code">{parts.code}</span> : null}
        {plate ? <span dir="ltr" data-testid="car-label-plate">{formatPlate(plate)}</span> : null}
      </span>
    );
  }
  if (stacked) {
    return (
      <span className={cn("flex min-w-0 flex-col items-center gap-0.5", className)}>
        {name}
        {extra ? <span className="text-xs">{extra}</span> : null}
      </span>
    );
  }
  if (!extra) return <span className={className}>{name}</span>;
  // the plain forms read as one phrase ("name · code", "name (חלופי)"); the box sits beside the name
  const boxed = parts.replaced && (parts.code || plate);
  return (
    <span className={cn(boxed ? "inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5" : "inline", className)}>
      {name}{boxed ? null : parts.replaced ? " " : " · "}{extra}
    </span>
  );
}
