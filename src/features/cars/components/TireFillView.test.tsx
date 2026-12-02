import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { he } from "@/i18n/he";

import type { CarHistoryEntry } from "../lib/history";
import { TireFillDialog, TireFillMiniCar } from "./TireFillView";

const tires = { front_left: "very_low", front_right: "low", rear_left: "ok", rear_right: "unchecked", spare: "unchecked" } as const;

describe("REQ item 280 — a tire fill in the car history", () => {
  it("the history row shows a small car with each wheel in its state", () => {
    render(<TireFillMiniCar tires={tires} />);
    const car = screen.getByTestId("tire-mini-car");
    expect(car.querySelector('[data-tire="front_left"]')?.getAttribute("data-tire-state")).toBe("very_low");
    expect(car.querySelector('[data-tire="front_right"]')?.getAttribute("data-tire-state")).toBe("low");
    expect(car.querySelector('[data-tire="rear_left"]')?.getAttribute("data-tire-state")).toBe("ok");
    expect(car.querySelector('[data-tire="spare"]')?.getAttribute("data-tire-state")).toBe("unchecked");
    expect(car.getAttribute("aria-label")).toContain(`${he.carCare.tirePosition.front_left} ${he.carCare.tireLegendVeryLow}`);
  });

  it("tapping it opens the read-only drawing with the PSI of that time beside each wheel, words only in the legend", () => {
    const entry: CarHistoryEntry = {
      id: "e1", kind: "tire_fill", createdAt: "2026-11-04T07:15:00Z", reporterId: "p1", reporterName: "נגה",
      tires, psi: { front: 33, rear: 31 }, note: null,
    };
    render(<TireFillDialog entry={entry} onOpenChange={() => undefined} />);
    const dialog = screen.getByTestId("tire-fill-dialog");
    expect(screen.getByTestId("tire-psi-front_left").textContent).toBe("33PSI");
    expect(screen.getByTestId("tire-psi-rear_right").textContent).toBe("31PSI");
    // read-only: no tire is a button
    expect(dialog.querySelectorAll("button[data-tire]")).toHaveLength(0);
    expect(screen.getByTestId("tire-front_left").getAttribute("data-tire-state")).toBe("very_low");
    // each state is written once, in the legend
    expect(screen.getAllByText(he.carCare.tireLegendUnchecked)).toHaveLength(1);
  });
});
