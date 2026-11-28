import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/rpc")>();
  return { ...actual, rpc: mocks.rpc };
});

import { editRideOverReservation, type EditRideInput } from "./api";

describe("editRideOverReservation (SB5)", () => {
  it("sends p_expected_version as null for a new ride (a drop from the unplaced list) - PostgREST needs every argument", async () => {
    mocks.rpc.mockResolvedValue("ride-1");
    await editRideOverReservation({ car_id: "car" } as EditRideInput, undefined, { id: "res", version: 2, trimmed: null });
    const [name, args] = mocks.rpc.mock.calls[0]!;
    expect(name).toBe("edit_ride_over_reservation");
    expect(args).toHaveProperty("p_expected_version", null);
    expect(JSON.parse(JSON.stringify(args))).toHaveProperty("p_expected_version", null);
  });
});
