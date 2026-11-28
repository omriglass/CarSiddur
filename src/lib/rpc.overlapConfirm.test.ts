import { afterEach, describe, expect, it, vi } from "vitest";

// DB3 (owner 2026-11-28): a car's טיפול is a question - rpc() asks, a yes calls again carrying x-confirm-overlap.
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));

import { CONFIRM_OVERLAP_HEADER, isOverlapConfirmed, withAppSurface } from "./appSurface";
import { registerMaintenanceOverlapAsker } from "./overlapConfirm";
import { AppError, rpc } from "./rpc";

const refusal = { data: null, error: { code: "P0001", message: "ride_conflicts_with_maintenance", details: null, hint: null } };

afterEach(() => {
  registerMaintenanceOverlapAsker(null);
  mocks.rpc.mockReset();
});

describe("rpc() and a car in maintenance (DB3)", () => {
  it("asks once; a yes calls again with the confirmation header on, and only for that call", async () => {
    const ask = vi.fn(async () => true);
    registerMaintenanceOverlapAsker(ask);
    const confirmedDuringCall: boolean[] = [];
    mocks.rpc.mockImplementation(async () => {
      confirmedDuringCall.push(isOverlapConfirmed());
      return confirmedDuringCall.length === 1 ? refusal : { data: "ride-1", error: null };
    });
    await expect(rpc("edit_ride" as never, { p_ride: {} } as never)).resolves.toBe("ride-1");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(confirmedDuringCall).toEqual([false, true]);
    expect(isOverlapConfirmed()).toBe(false);
  });

  it("a no ends quietly: one call, the refusal marked declined (no toast)", async () => {
    registerMaintenanceOverlapAsker(async () => false);
    mocks.rpc.mockResolvedValue(refusal);
    const error = await rpc("edit_ride" as never, { p_ride: {} } as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).declined).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("without the dialog mounted it never goes ahead", async () => {
    mocks.rpc.mockResolvedValue(refusal);
    await expect(rpc("edit_ride" as never, { p_ride: {} } as never)).rejects.toBeInstanceOf(AppError);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("a confirmed call carries the header on database calls only", async () => {
    registerMaintenanceOverlapAsker(async () => true);
    let headers: Headers | undefined;
    let fnHeaders: RequestInit | undefined;
    mocks.rpc.mockImplementationOnce(async () => refusal).mockImplementationOnce(async () => {
      headers = new Headers(withAppSurface("http://x/rest/v1/rpc/edit_ride", {})?.headers);
      fnHeaders = withAppSurface("http://x/functions/v1/ask", {});
      return { data: null, error: null };
    });
    await rpc("edit_ride" as never, { p_ride: {} } as never);
    expect(headers?.get(CONFIRM_OVERLAP_HEADER)).toBe("1");
    expect(new Headers(fnHeaders?.headers).get(CONFIRM_OVERLAP_HEADER)).toBeNull();
  });
});
