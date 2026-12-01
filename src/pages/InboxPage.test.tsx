import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { InboxPage } from "./InboxPage";

const markRead = vi.fn();
const rows = [{
  id: "n1", event: "proposal_received", title_he: "2 הצעות מחכות לתשובה שלך", body_he: "a\nb", read_at: null,
  created_at: "2026-12-01T08:00:00Z", department_id: "d", week_start: "2026-12-06",
  data: { variant: "many", url: "/inbox", items: [{ text: "הצעה א · ב׳ 7.12", url: "/p/aaa" }, { text: "הצעה ב · ג׳ 8.12", url: "/p/bbb" }] },
}];
vi.mock("@/features/inbox/hooks", () => ({
  useNotifications: () => ({ data: rows, isLoading: false, isError: false }),
  useMarkNotificationReadMutation: () => ({ mutate: markRead }),
  useMarkAllNotificationsReadMutation: () => ({ mutate: vi.fn() }),
}));
vi.mock("@/features/siddur/components/RideChangeAnswers", () => ({ RideChangeAnswers: () => null }));

function Where() { return <div data-testid="where">{useLocation().pathname}</div>; }

describe("InboxPage (R24M1)", () => {
  it("a combined proposals notice shows each proposal as its own answer link", () => {
    render(<MemoryRouter initialEntries={["/inbox"]}><Routes>
      <Route path="/inbox" element={<InboxPage />} />
      <Route path="/p/:token" element={<Where />} />
    </Routes></MemoryRouter>);
    expect(screen.getByTestId("inbox-linked-items")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "הצעה ב · ג׳ 8.12" }));
    expect(screen.getByTestId("where").textContent).toBe("/p/bbb");
    expect(markRead).toHaveBeenCalledWith("n1");
  });
});
