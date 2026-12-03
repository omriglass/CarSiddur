import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { he } from "@/i18n/he";

import { RequestForm } from "./RequestForm";

// R25B1 (production 3.12): a multi-day ride filed for someone else was saved, then the companions call named the
// requester as their own companion, failed, and the form said the request could not be sent - she filed it twice more.
const mocks = vi.hoisted(() => ({
  submitSeries: vi.fn(),
  setCompanions: vi.fn(),
  setChildren: vi.fn(),
  members: [{ id: "dana", name: "Dana", doesNotDrive: false }, { id: "gil", name: "Gil", doesNotDrive: false }],
}));

vi.mock("../hooks", () => ({
  useSubmitRequestMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSubmitSeriesRequestMutation: () => ({ mutateAsync: mocks.submitSeries, isPending: false }),
  useMyRequests: () => ({ data: [] }),
  useRequestFormLayout: () => "sentence",
  useRouteMinutesFetcher: () => () => Promise.resolve(45),
  useRouteMinutesQuery: (_dept: string | undefined, _points: unknown, enabled: boolean) => ({ data: enabled ? 45 : undefined, isError: false }),
  useRequestCompanionsQuery: () => ({ data: [], isSuccess: true }),
  useRequestChildrenQuery: () => ({ data: [], isSuccess: true }),
  useRecentCompanionsQuery: () => ({ data: [] }),
  useSetRequestCompanionsMutation: () => ({ mutateAsync: mocks.setCompanions }),
  useSetRequestChildrenMutation: () => ({ mutateAsync: mocks.setChildren }),
  useSaveRequestTemplateMutation: () => ({ mutateAsync: vi.fn() }),
  useStopTemplateMutation: () => ({ mutateAsync: vi.fn() }),
  useJoinableRidesMutation: () => ({ mutateAsync: vi.fn().mockResolvedValue([]) }),
  useWithdrawRequestMutation: () => ({ mutateAsync: vi.fn() }),
  useCancelRideMutation: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/features/auth/useDepartmentMembers", () => ({ useDepartmentMembers: () => ({ data: mocks.members }) }));
vi.mock("@/features/auth/useSession", () => ({ useSession: () => ({ session: null }) }));
vi.mock("@/features/fleet/hooks", () => ({
  useDestinations: () => ({ data: [{ id: "destination", name: "Destination", aliases: [], zone: "", travel_minutes: 30 }] }),
  useRideTypes: () => ({ data: [{ id: "type", code: "other", name_he: "other-type" }] }),
  useCars: () => ({ data: [] }),
  useCarSeatConfigs: () => ({ data: [] }),
  useMyTemporaryCars: () => ({ data: [] }),
  useSuggestDestinationMutation: () => ({ mutate: vi.fn() }),
}));
vi.mock("@/features/sadran/hooks", () => ({
  useDepartmentSettings: () => ({ data: { chauffeur_dwell_minutes: 10 } }),
  useWeekRow: () => ({ data: { settings_overrides: {} } }),
}));
vi.mock("@/features/diagnostics/reportClientError", () => ({ reportClientError: vi.fn(), errorToReport: (error: unknown) => ({ message: String(error) }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), warning: vi.fn(), error: vi.fn() }) }));
vi.mock("@/components/CompanionPicker", () => ({ CompanionPicker: () => null }));

function show() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <RequestForm mode="new" departmentId="department" weekStart="2044-01-03" slotPrefill={{ day: "2044-01-05", departTime: "08:00", returnTime: "12:00" }} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Dana's Tue–Wed ride, filed by me with Gil riding along. */
async function fileMultiDayForDana() {
  show();
  if (screen.queryByRole("dialog")) fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  fireEvent.click(screen.getByTestId("chip-destination"));
  fireEvent.click(screen.getByText("Destination"));
  if (screen.queryByRole("dialog")) fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  // return another day: Wednesday
  fireEvent.click(screen.getByTestId("chip-day"));
  fireEvent.click(screen.getByRole("button", { name: he.request.returnAnotherDay }));
  const returnDays = within(screen.getByRole("radiogroup", { name: he.request.returnDay })).getAllByRole("radio");
  fireEvent.click(returnDays[0]!);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  // who: not me - Dana, and Gil with her
  fireEvent.click(screen.getByTestId("chip-who"));
  fireEvent.click(screen.getByTestId("who-me"));
  fireEvent.click(screen.getByTestId("who-add-member"));
  fireEvent.click(screen.getByText("Dana"));
  fireEvent.click(screen.getByTestId("who-add-member"));
  fireEvent.click(screen.getByText("Gil"));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  fireEvent.click(screen.getByTestId("stage-next"));
  await waitFor(() => expect(screen.getByTestId("stage-two")).toBeVisible());
  fireEvent.click(screen.getByRole("button", { name: he.action.submitRequest }));
  // "filed for Dana" confirmation
  fireEvent.click(await screen.findByRole("button", { name: he.request.onBehalfConfirm }));
  await waitFor(() => expect(mocks.submitSeries).toHaveBeenCalledOnce());
}

beforeEach(() => {
  mocks.submitSeries.mockReset().mockResolvedValue({ request_ids: ["day1", "day2"] });
  mocks.setCompanions.mockReset().mockResolvedValue(undefined);
  mocks.setChildren.mockReset().mockResolvedValue(undefined);
  window.localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});

describe("RequestForm — a multi-day ride filed for someone else (R25B1)", () => {
  it("files it in Dana's name and never names her as her own companion", async () => {
    await fileMultiDayForDana();
    expect(mocks.submitSeries.mock.calls[0]![0]).toMatchObject({ requester_id: "dana" });
    await waitFor(() => expect(mocks.setCompanions).toHaveBeenCalledTimes(2));
    for (const [args] of mocks.setCompanions.mock.calls) expect(args.profileIds).toEqual(["gil"]);
  });

  it("a failing people call after the save says the ride was saved, never that it failed", async () => {
    const { toast } = await import("sonner");
    mocks.setCompanions.mockRejectedValue(new Error("companion_cannot_be_requester"));
    await fileMultiDayForDana();
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(he.request.peopleNotSaved));
    expect(screen.queryByText(he.request.submitError)).not.toBeInTheDocument();
  });
});
