// SB3 (b) (owner 2026-11-28): an hour box of the stops list sets its own hour and no other — no "יציאה / הגעה" toggle
// and no "+ וגם שעה" link (the sentence's time sheet keeps those). "לא משנה" hands this hour back to the app's estimate,
// offered only while the way keeps its other hour.
import { useWatch, type UseFormReturn } from "react-hook-form";

import { TimeField15 } from "@/components/TimeField15";
import { Button } from "@/components/ui/button";
import { he } from "@/i18n/he";

import { timeToMinutes } from "../../duration";
import type { RequestFormValues } from "../../schema";
import { clampedTime } from "../../timeAnchors";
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

  // Never on the wrong side of the way's other hour.
  const other = atHome ? atDestination : homeStated ? (out ? values.departTime : values.returnTime) : undefined;
  const earlier = box === "start" || box === "back";
  const min = other && !earlier ? clampedTime(timeToMinutes(other) + 15) : "06:00";
  const max = other && earlier ? clampedTime(timeToMinutes(other) - 15) : out ? undefined : "23:59";
  const shown = stated ?? (suggested < min ? min : max && suggested > max ? max : suggested);

  function change(next: string) {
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
