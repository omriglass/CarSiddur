// REQ item 246 h (owner mock board 5): the stops view - the one drawing of who rides where. Per leg, each place
// with its time, who gets off (↓) and on (↑) there, and the free seats on the next stretch. Read on demand
// (`ride_stretches`) for any ride with a route (owner 2026-11-18: a plain there-and-back ride too shows its places and
// ~hours, not only one with stops); while it loads, `RideRoute` (with places in the middle) or the bare places.
import { Lock } from "lucide-react";

import { he, tv } from "@/i18n/he";
import { parseRideRoute, routeHasIntermediates } from "@/lib/rideRoute";
import { formatTime } from "@/lib/time";

import { useRideStretchesQuery } from "../hooks";
import { statedHours, stopRows } from "../rideStretches";
import { statedHourText, statedHourWarning } from "../statedHourLabel";
import type { RidePerson } from "../ridePeople";
import type { ServedEntry } from "../servedOf";
import { RideRoute } from "./RideRoute";

export interface RideStopsViewProps {
  rideId: string | null;
  version: number | null;
  route: unknown;
  people: readonly RidePerson[];
  served?: readonly Pick<ServedEntry, "leg">[];
}

function freeLabel(n: number): string {
  if (n > 1) return tv("rideStops.freeMany", { n: String(n) });
  return n === 1 ? he.rideStops.freeOne : he.rideStops.full;
}

/** A ride's places with their ~hours, before (or without) the stretches read. */
function PlainRoute({ points }: { points: ReturnType<typeof parseRideRoute> }) {
  if (points.length < 2) return null;
  return (
    <div className="space-y-1" data-testid="ride-stops-view">
      <span className="font-medium">{he.rideStops.title}</span>
      <ol className="space-y-1.5 text-sm">
        {points.map((point, index) => (
          <li key={`${point.leg}:${point.position}`} data-testid={`ride-stop-${point.leg}-${point.position}`}>
            {index === 0 || points[index - 1]?.leg !== point.leg ? (
              <p className={`text-xs font-semibold text-muted-foreground ${point.leg === "return" ? "mt-2 border-t pt-2" : ""}`}>
                {point.leg === "out" ? he.rideRoute.out : he.rideRoute.return}
              </p>
            ) : null}
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{point.name}</span>
              {point.eta ? <span dir="ltr" className="text-xs tabular-nums text-muted-foreground">~{formatTime(new Date(point.eta))}</span> : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function RideStopsView({ rideId, version, route, people, served }: RideStopsViewProps) {
  const points = parseRideRoute(route);
  const hasMiddle = routeHasIntermediates(points);
  const query = useRideStretchesQuery(rideId, version, points.length >= 2);
  const fallback = hasMiddle ? <RideRoute route={route} served={served} /> : <PlainRoute points={points} />;
  if (!query.data) return fallback;
  // LT1 phase 2e + owner 2026-12-09: a place with a stated hour shows that hour (a lock), not the estimate; a missed
  // one says by how much, or that the drive there is unknown (a typed place)
  const stated = statedHours(points, query.data);
  const rows = stopRows(points, people, query.data);
  if (!rows.length) return fallback;

  return (
    <div className="space-y-1" data-testid="ride-stops-view">
      <span className="font-medium">{he.rideStops.title}</span>
      <ol className="space-y-1.5 text-sm">
        {rows.map((row) => (
          <li key={`${row.leg}:${row.point.position}`} data-testid={`ride-stop-${row.leg}-${row.point.position}`}>
            {row.first ? (
              <p className={`text-xs font-semibold text-muted-foreground ${row.leg === "return" ? "mt-2 border-t pt-2" : ""}`}>
                {row.leg === "out" ? he.rideRoute.out : he.rideRoute.return}
              </p>
            ) : null}
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{row.point.name}</span>
              <span className="text-xs">
                {(() => {
                  const hour = stated.get(`${row.leg}:${row.point.position}`);
                  if (!hour) {
                    return row.point.eta ? <span dir="ltr" className="tabular-nums text-muted-foreground">~{formatTime(new Date(row.point.eta))}</span> : null;
                  }
                  const warning = statedHourWarning(hour);
                  return (
                    <>
                      <span className="inline-flex items-center gap-1 font-semibold text-primary" data-testid="ride-stop-fixed">
                        <Lock className="size-3" aria-label={he.rideStops.fixed} />
                        <span className="tabular-nums">{statedHourText(hour)}</span>
                      </span>
                      {/* Owner 2026-11-16: a stated hour the estimate misses is a warning in few words, never a refusal. */}
                      {warning ? (
                        <span className="ms-1.5 rounded bg-amber-100 px-1 font-medium text-amber-950 dark:bg-amber-900/40 dark:text-amber-100" data-testid="ride-stop-missed">
                          {warning}
                        </span>
                      ) : null}
                    </>
                  );
                })()}
              </span>
            </div>
            {/* Owner 2026-11-16: a light tint helps follow who gets off (reddish) and on (green). */}
            {row.off.length ? <p className="text-xs text-rose-800 dark:text-rose-300" data-testid="ride-stop-off">{tv("rideStops.off", { names: row.off.join(", ") })}</p> : null}
            {row.on.length ? <p className="text-xs text-emerald-800 dark:text-emerald-300" data-testid="ride-stop-on">{tv("rideStops.on", { names: row.on.join(", ") })}</p> : null}
            {row.free != null ? <p className="text-xs text-muted-foreground" data-testid="ride-stop-free">{freeLabel(row.free)}</p> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
