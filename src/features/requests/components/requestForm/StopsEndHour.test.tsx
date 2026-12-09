import { fireEvent, render, screen } from "@testing-library/react";
import { useForm, useWatch } from "react-hook-form";
import { describe, expect, it } from "vitest";

import { he } from "@/i18n/he";

import type { RequestFormValues } from "../../schema";
import { StopsEndHour, type EndHourKey } from "./StopsEndHour";

function Harness({ box, values }: { box: EndHourKey; values: Partial<RequestFormValues> }) {
  const form = useForm<RequestFormValues>({ defaultValues: values as never });
  const [departAnchor, departTime, arriveByTime] = useWatch({ control: form.control, name: ["departAnchor", "departTime", "arriveByTime"] });
  return (
    <>
      <StopsEndHour form={form} box={box} suggested="09:00" flexEnabled={false} />
      <output data-testid="state">{[departAnchor, departTime, arriveByTime ?? "-"].join(" ")}</output>
    </>
  );
}

function type(label: string, time: string) {
  const input = screen.getByRole("textbox", { name: label });
  fireEvent.change(input, { target: { value: time } });
  fireEvent.blur(input);
}

const state = () => screen.getByTestId("state").textContent;

describe("StopsEndHour (SB3 b): a box sets its own hour only", () => {
  it("the destination box adds the arrive-by hour and keeps the departure; 'whenever' takes it back", () => {
    render(<Harness box="dest" values={{ departAnchor: "leave", departTime: "08:00" }} />);
    expect(screen.queryByTestId("stops-end-hour-clear")).not.toBeInTheDocument();
    type(he.requestSentence.anchor.outArrive, "09:30");
    expect(state()).toBe("leave 08:00 09:30");
    fireEvent.click(screen.getByTestId("stops-end-hour-clear"));
    expect(state()).toBe("leave 08:00 -");
  });

  it("the home box adds the departure and keeps the arrive-by hour; 'whenever' takes it back", () => {
    render(<Harness box="start" values={{ departAnchor: "arrive", departTime: "08:15", arriveByTime: "09:30" }} />);
    expect(screen.queryByTestId("stops-end-hour-clear")).not.toBeInTheDocument();
    type(he.requestSentence.anchor.outLeave, "08:00");
    expect(state()).toBe("leave 08:00 09:30");
    fireEvent.click(screen.getByTestId("stops-end-hour-clear"));
    expect(state()).toBe("arrive 08:00 09:30");
  });

  it("TS1: a typed hour on the wrong side of the other hour stays, and the other hour moves (keeping their gap)", () => {
    render(<Harness box="dest" values={{ departAnchor: "leave", departTime: "08:00" }} />);
    type(he.requestSentence.anchor.outArrive, "07:00");
    expect(state()).toBe("leave 06:45 07:00");
  });

  it("TS1: moving the departure past the arrival keeps the gap they had", () => {
    render(<Harness box="start" values={{ departAnchor: "leave", departTime: "08:00", arriveByTime: "09:00" }} />);
    type(he.requestSentence.anchor.outLeave, "10:00");
    expect(state()).toBe("leave 10:00 11:00");
  });
});
