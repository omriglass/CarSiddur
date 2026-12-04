import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { he, tv } from "@/i18n/he";

import { CarGlance } from "./CarGlance";

const mocks = vi.hoisted(() => ({
  car: null as Record<string, unknown> | null,
  profiles: undefined as { id: string; full_name: string }[] | undefined,
  replacedDays: undefined as Map<string, string | null> | undefined,
}));

vi.mock("../hooks", () => ({
  useCarQuery: () => ({ data: mocks.car }),
  useCarCareHistoryQuery: () => ({ data: [] }),
}));
vi.mock("@/features/fleet/hooks", async () => {
  const { carOnDay } = await import("@/lib/siddurCarName");
  return { useCarsOnDay: () => <C extends { id: string; name?: string }>(car: C, day: string | null | undefined) => carOnDay({ name: "", ...car }, mocks.replacedDays, day, "2026-12-04") };
});
vi.mock("@/features/admin/members/hooks", () => ({
  useAllProfiles: () => ({ data: mocks.profiles }),
}));

describe("CarGlance", () => {
  beforeEach(() => {
    mocks.car = { id: "c1", type: "temporary", owner_id: "p1", owner_ids: ["p1"], responsible_id: null, license_plate: "12-345-67", fuel_type: null };
    mocks.profiles = undefined;
    mocks.replacedDays = undefined;
  });

  it("R20B11: an owned private car says loading, not 'no owner', until the names are in", () => {
    const { rerender } = render(<CarGlance carId="c1" />);
    expect(screen.getByText(he.carPage.glanceLoading)).toBeInTheDocument();
    expect(screen.queryByText(he.carPage.glanceNoOwner)).toBeNull();
    mocks.profiles = [{ id: "p1", full_name: "דנה" }];
    rerender(<CarGlance carId="c1" />);
    expect(screen.getByText(tv("carPage.glanceOwner", { name: "דנה" }))).toBeInTheDocument();
  });

  it("an ownerless private car says so without waiting for names", () => {
    mocks.car = { ...mocks.car, owner_id: null, owner_ids: [] };
    render(<CarGlance carId="c1" />);
    expect(screen.getByText(he.carPage.glanceNoOwner)).toBeInTheDocument();
  });

  it("a replaced car marks the plate and fuel as the replacement's", () => {
    mocks.car = { ...mocks.car, owner_id: null, owner_ids: [], fuel_type: "gasoline", is_replaced: true, replacement_plate: "7654321", replacement_fuel_type: "diesel" };
    render(<CarGlance carId="c1" />);
    const box = screen.getByTestId("car-glance-replacement");
    expect(box).toHaveTextContent(he.adminCars.replacedBadge);
    expect(box).toHaveTextContent("76-543-21");
    expect(box).toHaveTextContent(he.car.fuel.diesel);
    expect(box).not.toHaveTextContent(he.car.fuel.gasoline);
  });

  it("a regular car has no replacement mark", () => {
    mocks.car = { ...mocks.car, owner_id: null, owner_ids: [] };
    render(<CarGlance carId="c1" />);
    expect(screen.queryByTestId("car-glance-replacement")).toBeNull();
    expect(screen.queryByText(he.adminCars.replacedBadge)).toBeNull();
  });

  // RC2: the menu reads the car as it was on the day shown
  it("a day before the replacement shows the regular car; a replaced day its plate", () => {
    mocks.car = { ...mocks.car, owner_id: null, owner_ids: [], license_plate: "1111111", is_replaced: true, replacement_plate: "7654321" };
    mocks.replacedDays = new Map([["c1|2026-12-04", "7654321"]]);
    const { rerender } = render(<CarGlance carId="c1" day="2026-12-01" />);
    expect(screen.queryByTestId("car-glance-replacement")).toBeNull();
    expect(screen.getByText("11-111-11")).toBeInTheDocument();
    rerender(<CarGlance carId="c1" day="2026-12-04" />);
    expect(screen.getByTestId("car-glance-replacement")).toHaveTextContent("76-543-21");
  });
});
