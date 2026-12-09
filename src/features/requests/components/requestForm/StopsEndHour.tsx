// SB3 (b) (owner 2026-11-28): an hour box of the stops list sets its own hour and no other — no "יציאה / הגעה" toggle
// and no "+ וגם שעה" link (the sentence's time sheet keeps those). "לא משנה" hands this hour back to the app's estimate,
// offered only while the way keeps its other hour.
import { useWatch, type UseFormReturn } from "react-hook-form";

import { TimeField15 } from "@/components/TimeField15";
import { Button } from "@/components/ui/button";
import { he } from "@/i18n/he";

import { timeToMinutes } from "../../duration";
import type { RequestFormValues } from "../../schema";
import { ceilToQuarter, clampedTime, crossesOtherHour, floorToQuarter } from "../../timeAnchors";
import { FlexibilityRow } from "./sentence/FlexibilityRow";

/** The stops list's hour boxes: home at the start, the destination there and back, home at the end. */
export type EndHourKey = "start" | "dest" | "back" | "end";

interface StopsEndHourProps {
  form: UseFormReturn<RequestFormValues>;
  box: EndHourKey;
  /** `"HH:MM"` the picker opens on while the hour is not set. */
  suggested: string;
  flexEnabled: boolean;
}

export function StopsEndHour({ form, box, suggested, flexEnabled }: StopsEndHourProps) {
  const values = useWatch({ control: form.control });
  const out = box === "start" || box === "dest";
  // The way's first hour is the car's own time at home (`departTime` / `returnTime`) or the one at the destination.
  const homeStated = out ? (values.departAnchor ?? "leave") === "leave" : (values.returnAnchor ?? "arrive") === "arrive";
  const atDestination = out ? values.arriveByTime : values.leaveDestTime;
  const atHome = box === "start" || box === "end";
  const stated = atHome ? (homeStated ? (out ? values.departTime : values.returnTime) : undefined) : atDestination;
  const label = he.requestSentence.anchor[({ start: "outLeave", dest: "outArrive", back: "returnLeave", end: "returnArrive" } as const)[box]];
  const options = { shouldDirty: true, shouldValidate: true } as const;

  // TS1 (owner 2026-12-09): the whole day is offered; a typed hour on the wrong side of the way's other hour moves that
  // other hour (keeping the gap the two had, at least a quarter hour) instead of being clamped.
  const other = atHome ? atDestination : homeStated ? (out ? values.departTime : values.returnTime) : undefined;
  const earlier = box === "start" || box === "back";
  const min = "06:00";
  const max = out ? undefined : "23:59";
  // An unset box opens on the right side of the other hour.
  const lowest = other && !earlier ? clampedTime(timeToMinutes(other) + 15) : undefined;
  const highest = other && earlier ? clampedTime(timeToMinutes(other) - 15) : undefined;
  const shown = stated ?? (lowest && suggested < lowest ? lowest : highest && suggested > highest ? highest : suggested);

  function moveOther(next: string) {
    if (!other || !crossesOtherHour(next, other, earlier)) return;
    const gap = Math.max(15, stated ? Math.abs(timeToMinutes(other) - timeToMinutes(stated)) : 15);
    const moved = earlier ? clampedTime(ceilToQuarter(timeToMinutes(next) + gap)) : clampedTime(floorToQuarter(timeToMinutes(next) - gap));
    const field = atHome ? (out ? "arriveByTime" : "leaveDestTime") : out ? "departTime" : "returnTime";
    form.setValue(field, moved, options);
  }

  function change(next: string) {
    moveOther(next);
    if (box === "dest") form.setValue("arriveByTime", next, options);
    else if (box === "back") form.setValue("leaveDestTime", next, options);
    else if (box === "start") {
      form.setValue("departAnchor", "leave", { shouldDirty: true });
      form.setValue("departTime", next, options);
    } else {
      form.setValue("returnAnchor", "arrive", { shouldDirty: true });
      form.setValue("returnTime", next, options);
    }
  }

  function clear() {
    if (box === "dest") form.setValue("arriveByTime", undefined, options);
    else if (box === "back") form.setValue("leaveDestTime", undefined, options);
    else if (box === "start") form.setValue("departAnchor", "arrive", { shouldDirty: true, shouldValidate: true });
    else form.setValue("returnAnchor", "leave", { shouldDirty: true, shouldValidate: true });
  }

  // Flexibility belongs to the way's first hour, so it shows on that hour's box.
  const flexHere = flexEnabled && !!stated && (atHome || !homeStated);
  const early = (out ? values.flexDepartEarly : values.flexReturnEarly) ?? 0;
  const late = (out ? values.flexDepartLate : values.flexReturnLate) ?? 0;

  return (
    <div className="space-y-3" data-testid={`stops-end-hour-${box}`}>
      <p className="text-center text-sm font-medium">{label}</p>
      <div className="flex justify-center">
        <TimeField15 min={min} max={max} value={shown} onChange={change} aria-label={label} />
      </div>
      {homeStated && atDestination ? (
        <div className="text-center">
          <Button type="button" variant="outline" className="min-h-11" onClick={clear} data-testid="stops-end-hour-clear">
            {he.request.stopHourWhenever}
          </Button>
        </div>
      ) : null}
      {flexHere ? (
        <FlexibilityRow
          early={early}
          late={late}
          dataField={out ? "flexDepartEarly" : "flexReturnEarly"}
          onChange={(nextEarly, nextLate) => {
            form.setValue(out ? "flexDepartEarly" : "flexReturnEarly", nextEarly, { shouldDirty: true });
            form.setValue(out ? "flexDepartLate" : "flexReturnLate", nextLate, { shouldDirty: true });
          }}
        />
      ) : null}
    </div>
  );
}
