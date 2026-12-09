// TS1 (production 9.12, owner 2026-12-09): the two hours of one way never block each other — a typed hour stays and the
// other one moves by the drive; the "+" link starts from the hour already set. A short drive is never refused.
import { fireEvent, render, screen } from "@testing-library/react";
import { useForm, useWatch } from "react-hook-form";
import { describe, expect, it } from "vitest";

import { he } from "@/i18n/he";

import type { RequestFormValues } from "../../../schema";
import { TimeAnchorSheet } from "./TimeAnchorSheet";

const FIELDS = ["departAnchor", "departTime", "arriveByTime", "returnAnchor", "leaveDestTime", "returnTime"] as const;

function Harness({ end, values }: { end: "out" | "return"; values: Partial<RequestFormValues> }) {
  const form = useForm<RequestFormValues>({ defaultValues: { day: "2026-12-13", ...values } as never });
  const watched = useWatch({ control: form.control, name: [...FIELDS] });
  return (
    <>
      <TimeAnchorSheet form={form} end={end} isPickup={false} routeMinutes={20} rush={[]} anchorsEnabled flexEnabled={false} />
      <output data-testid="state">{watched.map((v) => v ?? "-").join(" ")}</output>
    </>
  );
}

function type(label: string, time: string) {
  const input = screen.getByRole("textbox", { name: label });
  fireEvent.change(input, { target: { value: time } });
  fireEvent.blur(input);
}

const state = () => screen.getByTestId("state").textContent;

describe("TimeAnchorSheet TS1: the way's two hours", () => {
  it("a leave-there hour typed after home-by stays; home-by moves to it plus the drive", () => {
    render(<Harness end="return" values={{ returnAnchor: "arrive", returnTime: "08:30", leaveDestTime: "08:15" }} />);
    type(he.requestSentence.anchor.returnLeave, "17:00");
    expect(state()).toBe("- - - arrive 17:00 17:30");
  });

  it("a home-by hour typed before leave-there stays; leave-there moves back by the drive", () => {
    render(<Harness end="return" values={{ returnAnchor: "arrive", returnTime: "18:00", leaveDestTime: "17:00" }} />);
    type(he.field.return, "09:00");
    expect(state()).toBe("- - - arrive 08:30 09:00");
  });

  it("a short drive is the member's call: nothing moves", () => {
    render(<Harness end="return" values={{ returnAnchor: "arrive", returnTime: "09:00", leaveDestTime: "08:15" }} />);
    type(he.field.return, "08:30");
    expect(state()).toBe("- - - arrive 08:15 08:30");
  });

  it("'+ home-by' after a leave-there hour starts from it plus the drive, not an old stored hour", () => {
    render(<Harness end="return" values={{ returnAnchor: "leave", leaveDestTime: "17:00", returnTime: "08:30" }} />);
    fireEvent.click(screen.getByTestId("second-hour-add-return"));
    expect(state()).toBe("- - - arrive 17:00 17:30");
  });

  it("'+ leave at' after an arrive-by hour starts from it minus the drive; an arrival typed before the departure moves it", () => {
    render(<Harness end="out" values={{ departAnchor: "arrive", arriveByTime: "09:00", departTime: "06:00" }} />);
    fireEvent.click(screen.getByTestId("second-hour-add-out"));
    expect(state()).toBe("leave 08:30 09:00 - - -");
    type(he.requestSentence.anchor.outArrive, "07:00");
    expect(state()).toBe("leave 06:30 07:00 - - -");
  });
});
