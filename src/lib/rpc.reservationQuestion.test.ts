import { afterEach, describe, expect, it, vi } from "vitest";

// DB3-R (REQ item 285): a שמירת זמן in the way is a question - rpc() asks, and calls again with the answer in
// x-reservation-answers on that call only.
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), headers: [] as (string | null)[] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));

import { RESERVATION_ANSWERS_HEADER } from "./appSurface";
import { registerReservationAsker } from "./reservationQuestion";
import { AppError, rpc } from "./rpc";

const detail = (id: string) => JSON.stringify({ reservation_id: id, starts_at: "2026-12-07T07:00:00Z", ends_at: "2026-12-07T11:00:00Z", can_keep: true, names: [] });
const refusal = (id: string) => ({ data: null, error: { code: "P0001", message: "ride_over_reservation", details: detail(id), hint: null } });

function call(result: unknown) {
  let header: string | null = null;
  const builder = {
    setHeader: (name: string, value: string) => { if (name === RESERVATION_ANSWERS_HEADER) header = value; return builder; },
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
      mocks.headers.push(header);
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return builder;
}

afterEach(() => {
  registerReservationAsker(null);
  mocks.rpc.mockReset();
  mocks.headers.length = 0;
});

describe("rpc() and a שמירת זמן in the way (DB3-R)", () => {
  it("asks, then calls again with the answer", async () => {
    const ask = vi.fn(async () => "shorten" as const);
    registerReservationAsker(ask);
    mocks.rpc.mockImplementationOnce(() => call(refusal("res-1"))).mockImplementationOnce(() => call({ data: "ride-1", error: null }));
    await expect(rpc("edit_ride" as never, { p_ride: {} } as never)).resolves.toBe("ride-1");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(mocks.headers).toEqual([null, JSON.stringify({ "res-1": "shorten" })]);
  });

  it("a second reservation in the way is asked too, both answers sent", async () => {
    registerReservationAsker(async () => "keep");
    mocks.rpc
      .mockImplementationOnce(() => call(refusal("res-1")))
      .mockImplementationOnce(() => call(refusal("res-2")))
      .mockImplementationOnce(() => call({ data: "ok", error: null }));
    await rpc("edit_ride" as never, { p_ride: {} } as never);
    expect(JSON.parse(mocks.headers[2]!)).toEqual({ "res-1": "keep", "res-2": "keep" });
  });

  it("the same reservation asked again after an answer is not asked twice", async () => {
    const ask = vi.fn(async () => "keep" as const);
    registerReservationAsker(ask);
    mocks.rpc.mockImplementation(() => call(refusal("res-1")));
    await expect(rpc("edit_ride" as never, { p_ride: {} } as never)).rejects.toBeInstanceOf(AppError);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });

  it("\"חזרה\" ends quietly: one call, the refusal marked declined", async () => {
    registerReservationAsker(async () => null);
    mocks.rpc.mockImplementation(() => call(refusal("res-1")));
    const error = await rpc("edit_ride" as never, { p_ride: {} } as never).catch((e: unknown) => e);
    expect((error as AppError).declined).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
});
