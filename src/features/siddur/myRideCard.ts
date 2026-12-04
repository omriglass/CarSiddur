import type { CarLabelParts } from "@/lib/siddurCarName";
import type { RideCardData } from "@/components/RideCard";
import type { MyRequestRow } from "@/features/requests/api";
import { chauffeurRideLabel } from "@/lib/rideLabel";
import { rideDescriptionFields } from "@/lib/ridePublicDetails";
import { tv } from "@/i18n/he";
import { carHandoverNotes, type CarNeighbours } from "@/features/rides/carHandover";
import { servedOf } from "@/features/rides/servedOf";
import { viewerSeriesDay } from "@/features/rides/viewerSeriesDay";
import { addedPeopleNames } from "@/features/rides/ridePeople";
import { rideCardLabel } from "@/features/rides/rideGridLabel";
import type { BoardRide } from "./api";

export function myRideCard(
  ride: BoardRide & { car_name: string | null; car_parts?: CarLabelParts; car_type?: "shared" | "temporary" | null; my_part?: { starts_at: string; ends_at: string } },
  requests: readonly MyRequestRow[],
  rideTypes: readonly { code: string; name_he: string }[],
  /** REQ §13.108 f: the signed-in member and this ride's neighbours on its car — enables the "be back on time" note. */
  handover?: { viewerId: string | undefined; neighbours: CarNeighbours | undefined; tight?: boolean; relatedLabel?: string },
  /** Owner 2026-11-17: with the department's home known, the card says what the siddur says - whose ride, where. */
  homeDestinationId?: string | null,
  /** RP1 (owner 2026-11-21): a complex ride's flow sentence (`useRideSummaries`) - the card's title then. */
  summary?: string,
): RideCardData | null {
  if (!ride.id || !ride.starts_at) return null;
  const served = servedOf(ride);
  const ownEntry = served.find((entry) => entry.role === "driver" && requests.some((request) => request.id === entry.request_id))
    ?? served.find((entry) => requests.some((request) => request.id === entry.request_id));
  const ownRequest = requests.find((request) => request.id === ownEntry?.request_id);
  const passengers = served.filter((entry) => entry.role === "passenger");
  const chauffeur = !!ride.is_chauffeur || !!ride.needs_driver || (!served.some((entry) => entry.role === "driver") && passengers.length > 0);
  const destination = ownEntry?.destination ?? served[0]?.destination ?? ride.destination_name ?? "";
  const purposes = [...new Set(served.flatMap((entry) => {
    const name = rideTypes.find((type) => type.code === entry.ride_type)?.name_he;
    return name ? [name] : [];
  }))];
  const seen = new Set<string>();
  const joining = passengers.filter((entry) => {
    const key = `${entry.request_id}:${entry.leg}`;
    if (entry.request_id === ownEntry?.request_id || !entry.requester || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((entry) => tv(entry.leg === "return" ? "home.joiningFrom" : "home.joiningTo", {
    name: entry.requester!, destination: entry.destination ?? "",
  }));
  // The viewer drives it or requested it (their own request is among its served entries).
  const viewerId = handover?.viewerId;
  const participates = !!viewerId && (ride.driver_id === viewerId || !!ownEntry);
  const handoverNotes = participates && !handover?.relatedLabel ? carHandoverNotes(handover?.neighbours, viewerId, [viewerId]) : undefined;
  const cardLabel = homeDestinationId ? rideCardLabel(ride, homeDestinationId, { notesAsLabel: false, summary }) : null;
  return {
    handover: handoverNotes,
    tightSchedule: handover?.tight || undefined,
    relatedLabel: handover?.relatedLabel,
    // REQ §13.176: on someone else's ride the card shows my own part of it (e.g. from my pickup on the way back)
    id: ride.id, startsAt: ride.my_part?.starts_at ?? ride.starts_at, endsAt: ride.my_part?.ends_at ?? ride.ends_at,
    originName: ride.origin_name ?? "", destinationName: destination,
    // Owner 2026-11-17: the same line as the siddur (the driver and the places, everyone on it), then the notes, then
    // the other riders; the joining lines are inside it.
    label: homeDestinationId ? cardLabel!.label : chauffeur ? chauffeurRideLabel(ride.needs_driver ? null : ride.driver_name, passengers, ride.starts_at, ride.origin_id ?? undefined,
      { from: ride.origin_name ?? "", to: ride.destination_name ?? "" })
      : tv(ownEntry?.leg === "return" ? "home.rideFrom" : "home.rideTo", { destination }),
    showDay: true,
    purpose: ownRequest?.rideTypeName || purposes.join(" / ") || rideTypes.find((type) => type.code === "other")?.name_he,
    joining: homeDestinationId ? undefined : joining,
    ...rideDescriptionFields(ride.notes, served, { addedNames: addedPeopleNames(ride, served), driverName: ride.needs_driver ? null : ride.driver_name, includeCompanions: !cardLabel?.namesEveryone }),
    driverName: ride.driver_name, carName: ride.car_name, carParts: ride.car_parts, carOnTop: true, carId: ride.car_id, carType: ride.car_type ?? undefined,
    isChauffeur: chauffeur, needsDriver: !!ride.needs_driver, isMine: !handover?.relatedLabel,
    rideTypeCode: ownRequest?.rideTypeCode ?? served[0]?.ride_type,
    ...viewerSeriesDay(ride, (id) => requests.find((request) => request.id === id), handover?.viewerId),
  };
}
