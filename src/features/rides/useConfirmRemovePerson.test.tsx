import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { he, tv } from "@/i18n/he";
import { useConfirmRemovePerson } from "./useConfirmRemovePerson";

const told = vi.fn();
vi.mock("./api", () => ({ fetchRemoveRidePersonTold: (...args: unknown[]) => told(...args) }));

function Harness({ onResult }: { onResult: (ok: boolean) => void }) {
  const { confirmRemove, dialog } = useConfirmRemovePerson();
  return <>
    <button type="button" onClick={async () => onResult(await confirmRemove("ride", 3, "comp:r:p", "Dana"))}>go</button>
    {dialog}
  </>;
}

describe("useConfirmRemovePerson (R24U3)", () => {
  it("asks, names who will be told, and resolves on the answer", async () => {
    told.mockResolvedValue(["Noga", "Yossi"]);
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);
    fireEvent.click(screen.getByText("go"));
    expect(await screen.findByText(tv("addPassengers.removeAskTitle", { name: "Dana" }))).toBeInTheDocument();
    expect(screen.getByText(tv("addPassengers.removeAskTold", { names: "Noga, Yossi" }))).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: he.addPassengers.removeAskConfirm })); });
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
  });
  it("says nobody is told, and back means no", async () => {
    told.mockResolvedValue([]);
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);
    fireEvent.click(screen.getByText("go"));
    expect(await screen.findByText(he.addPassengers.removeAskNobody)).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: he.addPassengers.back })); });
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
  });
  it("goes straight on when the server would refuse (the real call says why)", async () => {
    told.mockResolvedValue(null);
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);
    fireEvent.click(screen.getByText("go"));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
  });
});
