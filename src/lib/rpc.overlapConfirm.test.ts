import { afterEach, describe, expect, it, vi } from "vitest";

// DB3 (owner 2026-11-28): a car's טיפול is a question - rpc() asks, a yes calls again carrying x-confirm-overlap on that
// call only (review 2026-11-29: a counter made every call sent meanwhile skip the check too).
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), headers: [] as (string | null)[] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));

import { CONFIRM_OVERLAP_HEADER } from "./appSurface";
import { registerMaintenanceOverlapAsker } from "./overlapConfirm";
import { AppError, rpc } from "./rpc";

const refusal = { data: null, error: { code: "P0001", message: "ride_conflicts_with_maintenance", details: null as string | null, hint: null } };

/** A postgrest-like call: awaitable, with `setHeader`; records the confirm header each call was sent with. */
function call(result: unknown) {
  let header: string | null = null;
  const builder = {
    setHeader: (name: string, value: string) => { if (name === CONFIRM_OVERLAP_HEADER) header = value; return builder; },
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
      mocks.headers.push(header);
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return builder;
}

afterEach(() => {
  registerMaintenanceOverlapAsker(null);
  mocks.rpc.mockReset();
  mocks.headers.length = 0;
});

describe("rpc() and a car in maintenance (DB3)", () => {
  it("asks once; a yes calls again with the confirmation header on that call", async () => {
    const ask = vi.fn(async (_body: string | null) => true);
    registerMaintenanceOverlapAsker(ask);
    mocks.rpc.mockImplementationOnce(() => call(refusal)).mockImplementationOnce(() => call({ data: "ride-1", error: null }));
    await expect(rpc("edit_ride" as never, { p_ride: {} } as never)).resolves.toBe("ride-1");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith(null);
    expect(mocks.headers).toEqual([null, "1"]);
  });

  it("a call sent while the confirmed one is on its way carries no header", async () => {
    registerMaintenanceOverlapAsker(async () => true);
    let other: Promise<unknown> | null = null;
    mocks.rpc
      .mockImplementationOnce(() => call(refusal))
      .mockImplementationOnce(() => {
        other = rpc("edit_ride" as never, { p_ride: { id: "other" } } as never).catch(() => null);
        return call({ data: "ride-1", error: null });
      })
      .mockImplementationOnce(() => call({ data: "other", error: null }));
    await rpc("edit_ride" as never, { p_ride: {} } as never);
    await other;
    expect(mocks.headers).toEqual([null, null, "1"]);
  });

  it("R23U1: the question gets the period the server named", async () => {
    const ask = vi.fn(async (_body: string | null) => false);
    registerMaintenanceOverlapAsker(ask);
    mocks.rpc.mockImplementation(() => call({ data: null, error: { ...refusal.error,
      details: JSON.stringify({ kind: "maintenance", starts_at: "2026-11-30T07:00:00Z", ends_at: "2026-11-30T11:00:00Z", note: "טיפול 30,000" }) } }));
    await rpc("edit_ride" as never, { p_ride: {} } as never).catch(() => null);
    expect(ask.mock.calls[0]?.[0]).toContain("(טיפול 30,000)");
  });

  it("a no ends quietly: one call, the refusal marked declined (no toast)", async () => {
    registerMaintenanceOverlapAsker(async () => false);
    mocks.rpc.mockImplementation(() => call(refusal));
    const error = await rpc("edit_ride" as never, { p_ride: {} } as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).declined).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("without the dialog mounted it never goes ahead", async () => {
    mocks.rpc.mockImplementation(() => call(refusal));
    await expect(rpc("edit_ride" as never, { p_ride: {} } as never)).rejects.toBeInstanceOf(AppError);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("a confirmed call refused again is not asked twice", async () => {
    const ask = vi.fn(async () => true);
    registerMaintenanceOverlapAsker(ask);
    mocks.rpc.mockImplementation(() => call(refusal));
    await expect(rpc("edit_ride" as never, { p_ride: {} } as never)).rejects.toBeInstanceOf(AppError);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });
});

describe("a טיפול over booked rides (DB3-R)", () => {
  it("asks naming the rides, with its own title and button", async () => {
    const ask = vi.fn(async (_body: string | null, _labels?: { title: string; confirm: string }) => false);
    registerMaintenanceOverlapAsker(ask);
    mocks.rpc.mockImplementation(() => call({ data: null, error: { code: "P0001", message: "maintenance_over_rides", hint: null,
      details: JSON.stringify({ kind: "rides", rides: [{ ride_id: "r1", name: "דנה", starts_at: "2026-11-30T07:00:00Z", ends_at: "2026-11-30T09:00:00Z" }] }) } }));
    await rpc("create_car_maintenance" as never, {} as never).catch(() => null);
    expect(ask.mock.calls[0]?.[0]).toContain("דנה");
    expect(ask.mock.calls[0]?.[0]).toContain("הם יקבלו הודעה");
    expect(ask.mock.calls[0]?.[1]?.confirm).toBe("להוסיף טיפול בכל זאת");
  });
});
