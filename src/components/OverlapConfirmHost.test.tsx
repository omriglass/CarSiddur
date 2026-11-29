import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { askMaintenanceOverlap } from "@/lib/overlapConfirm";
import { AppError } from "@/lib/rpc";

import { OverlapConfirmHost } from "./OverlapConfirmHost";

describe("OverlapConfirmHost", () => {
  it("a second question while one is open answers the first one \"no\" instead of leaving it hanging", async () => {
    render(<OverlapConfirmHost />);
    let first: Promise<boolean> | null = null;
    await act(async () => { first = askMaintenanceOverlap(new AppError("ride_maintenance", "x")); });
    await act(async () => { void askMaintenanceOverlap(new AppError("ride_maintenance", "x")); });
    await expect(first).resolves.toBe(false);
  });
});
