import { CarFront } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { paths } from "@/app/routes";
import { StatusBadge } from "@/components/StatusBadge";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Car } from "@/features/fleet/api";
import { RequestLink } from "@/features/requests/components/RequestLink";
import { he, tv } from "@/i18n/he";
import type { CarFuelType } from "@/lib/enums";

import { CarGuidesDialog } from "../guides/components/CarGuidesBody";
import { activeCarCode } from "../lib/relevantCars";
import { CarFuelChip } from "./CarFuelChip";
import { activeCarFuel, activeCarPlate, formatPlate } from "@/lib/plate";

/**
 * One car on "my rides" (/my): a car I am responsible for, my own private car, or (MC1) the car of a ride I am on now. Tapping it offers
 * "add a ride on this car" (the request form with the car chosen: my private car takes a round trip
 * directly, a shared car is a preferred car under the normal rules) and the car's own page
 * (owner 2026-11-03, REQ §13.182).
 */
export function HomeCarCard({ car, addRideTo, checklistPrompt, hasGuides, missingGuides }: {
  /** MC1 (REQ item 218): name, licence plate, fuel type and the code to type, when the viewer may read them. */
  car: Pick<Car, "id" | "name" | "license_plate" | "status"> & {
    fuel_type?: CarFuelType | null;
    access_code?: string | null;
    is_replaced?: boolean;
    replacement_code?: string | null;
    replacement_plate?: string | null;
    replacement_fuel_type?: CarFuelType | null;
  };
  /** `paths.requests.new(...)` with the car; omitted when the member cannot file requests. */
  addRideTo?: string;
  checklistPrompt?: boolean;
  /** REQ item 259: the car has "איך עושים…" guides — one more menu entry. */
  hasGuides?: boolean;
  /** REQ item 259: the required guide topics not written for this car (the responsible person's prompt). */
  missingGuides?: readonly string[];
}) {
  const code = activeCarCode(car);
  const [guidesOpen, setGuidesOpen] = useState(false);
  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="block w-full text-start" aria-label={tv("carPage.homeCarMenuLabel", { name: car.name })} data-testid={`home-car-${car.id}`}>
          <Card className="bg-gradient-card shadow-card transition-smooth hover:shadow-elegant">
            <CardContent className="flex items-center justify-between gap-2 p-3 text-sm">
              <div className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <CarFront className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-medium">{car.name}</p>
                  {/* RC2 (owner 2026-12-04): while replaced, the plate, fuel and code sit in the yellow "רכב חלופי" box (the car menu's look). */}
                  <p className={car.is_replaced
                    ? "mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-amber-500 bg-amber-100 p-1 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100"
                    : "flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"}
                    data-testid={car.is_replaced ? "home-car-replacement" : undefined}
                  >
                    {car.is_replaced ? <span className="rounded bg-amber-500 px-1.5 py-0.5 font-semibold text-black">{he.adminCars.replacedBadge}</span> : null}
                    <span dir="ltr">{formatPlate(activeCarPlate(car))}</span>
                    <CarFuelChip fuel={activeCarFuel(car)} />
                    {code ? (
                      <span className={car.is_replaced ? "font-medium" : "font-medium text-foreground"} data-testid="home-car-code">
                        {he.carPage.homeCarCode} <span dir="ltr">{code}</span>
                      </span>
                    ) : null}
                  </p>
                  {checklistPrompt ? (
                    <p className="text-xs font-medium text-primary" data-testid="home-checklist-prompt">{he.carChecklist.promptCard}</p>
                  ) : null}
                  {missingGuides?.length ? (
                    <p className="text-xs font-medium text-primary" data-testid="home-guides-missing">
                      {tv("carGuides.missing", { topics: missingGuides.join(", ") })}
                    </p>
                  ) : null}
                </div>
              </div>
              <StatusBadge kind="car" status={car.status} />
            </CardContent>
          </Card>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {addRideTo ? (
          <DropdownMenuItem asChild>
            <RequestLink to={addRideTo}>{he.carPage.homeCarAddRide}</RequestLink>
          </DropdownMenuItem>
        ) : null}
        {hasGuides ? (
          <DropdownMenuItem onSelect={() => setGuidesOpen(true)} data-testid="home-car-guides">
            {he.carGuides.entryTitle}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem asChild>
          <Link to={paths.car(car.id)}>{he.carPage.homeCarOpenPage}</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {hasGuides ? <CarGuidesDialog carId={car.id} open={guidesOpen} onOpenChange={setGuidesOpen} /> : null}
    </>
  );
}
