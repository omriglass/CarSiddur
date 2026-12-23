import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { he, tv } from "@/i18n/he";

import { RequestForm } from "./RequestForm";

const mocks = vi.hoisted(() => ({
  submit: vi.fn(),
  mine: { current: [] as unknown[] },
  layout: { current: "sentence" as "sentence" | "classic" },
  routeMinutes: { current: 45 as number | undefined },
  members: { current: [{ id: "dana", name: "Dana" }] as { id: string; name: string }[] },
}));

vi.mock("../hooks", () => ({
  useSubmitRequestMutation: () => ({ mutateAsync: mocks.submit, isPending: false }),
  useSubmitSeriesRequestMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useMyRequests: () => ({ data: mocks.mine.current }),
  useRequestFormLayout: () => mocks.layout.current,
  useRouteMinutesFetcher: () => () => Promise.resolve(45),
  useRouteMinutesQuery: (_dept: string | undefined, _points: unknown, enabled: boolean) => ({
    data: enabled ? mocks.routeMinutes.current : undefined,
    isError: false,
  }),
  useRequestCompanionsQuery: () => ({ data: [], isSuccess: true }),
  useRequestChildrenQuery: () => ({ data: [], isSuccess: true }),
  useRecentCompanionsQuery: () => ({ data: [] }),
  useSetRequestCompanionsMutation: () => ({ mutateAsync: vi.fn() }),
  useSetRequestChildrenMutation: () => ({ mutateAsync: vi.fn() }),
  useSaveRequestTemplateMutation: () => ({ mutateAsync: vi.fn() }),
  useStopTemplateMutation: () => ({ mutateAsync: vi.fn() }),
  useJoinableRidesMutation: () => ({ mutateAsync: vi.fn().mockResolvedValue([]) }),
  useWithdrawRequestMutation: () => ({ mutateAsync: vi.fn() }),
  useCancelRideMutation: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/features/auth/useDepartmentMembers", () => ({ useDepartmentMembers: () => ({ data: mocks.members.current }) }));
vi.mock("@/features/auth/useSession", () => ({ useSession: () => ({ session: { user: { id: "me" } } }) }));
vi.mock("@/features/auth/useProfile", () => ({ useProfile: () => ({ data: { id: "me", full_name: "Me" }, isLoading: false }) }));
vi.mock("@/features/fleet/hooks", () => ({
  useDestinations: () => ({ data: [
    { id: "destination", name: "Destination", aliases: [], zone: "", travel_minutes: 30, is_drop_point: false },
    { id: "harish", name: "Harish", aliases: [], zone: "", travel_minutes: 20, is_drop_point: true },
  ] }),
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
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn() }) }));
// The classic layout's combobox is its own tested component; a one-button stand-in picks the
// destination there (the sentence layout's sheets use the inline `PlacePicker`).
vi.mock("@/components/DestinationCombobox", () => ({
  DestinationCombobox: ({ onChange }: { onChange: (value: { presetId: string; name: string }) => void }) => (
    <button type="button" onClick={() => onChange({ presetId: "destination", name: "Destination" })}>pick-destination</button>
  ),
}));
vi.mock("@/components/CompanionPicker", () => ({ CompanionPicker: () => null }));

function show() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <RequestForm mode="new" departmentId="department" weekStart="2044-01-03" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function pickSentenceDestination() {
  fireEvent.click(screen.getByTestId("chip-destination"));
  fireEvent.click(screen.getByText("Destination"));
}

beforeEach(() => {
  mocks.submit.mockReset();
  mocks.submit.mockResolvedValue({ request_id: "request", status: "submitted" });
  mocks.layout.current = "sentence";
  mocks.routeMinutes.current = 45;
  window.localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});

async function submitFromStageOne() {
  fireEvent.click(screen.getByTestId("stage-next"));
  await waitFor(() => expect(screen.getByTestId("stage-two")).toBeVisible());
  fireEvent.click(screen.getByRole("button", { name: he.action.submitRequest }));
}

// REQ item 297: filing for hours in which someone else's request already names me asks first, whatever ties us.
describe("RequestForm: I am already named on someone's request at these hours", () => {
  const theirs = {
    id: "theirs", requesterId: "omri", filedById: "omri", companionIds: ["me"], companionOf: "Omri", editorOf: null, departmentId: "department",
    status: "submitted", destination: "Tel Aviv", departAt: "2044-01-02T22:00:00Z", returnAt: "2044-01-09T22:00:00Z", ride: null, version: 1,
  };
  const dialog = () => screen.findByRole("dialog", { name: he.request.overlapNamedTitle });

  it.each([["no tie", {}], ["their ride editor", { editorOf: "Omri", editorVia: { named: true, coParent: false } }]])("asks and names the filer and trip (%s)", async (_label, tie) => {
    mocks.mine.current = [{ ...theirs, ...tie }];
    show();
    pickSentenceDestination();
    await submitFromStageOne();
    const box = await dialog();
    expect(box).toHaveTextContent(tv("request.overlapNamedBody", { name: "Omri" }));
    expect(screen.getByTestId("overlap-other")).toHaveTextContent("Tel Aviv");
    expect(box).toHaveTextContent(he.request.overlapNamedAsk);
    expect(screen.queryByRole("button", { name: he.request.overlapCancelOther })).toBeNull();
    expect(mocks.submit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: he.request.overlapKeepBoth }));
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(1));
  });

  it("back sends nothing", async () => {
    mocks.mine.current = [theirs];
    show();
    pickSentenceDestination();
    await submitFromStageOne();
    await dialog();
    fireEvent.click(screen.getByRole("button", { name: he.request.overlapBack }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: he.request.overlapNamedTitle })).toBeNull());
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("a request I may only edit, without being on it, asks nothing", async () => {
    mocks.mine.current = [{ ...theirs, companionIds: [], companionOf: null, editorOf: "Omri" }];
    show();
    pickSentenceDestination();
    await submitFromStageOne();
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(1));
  });

  it("my own overlapping request still offers to cancel it", async () => {
    mocks.mine.current = [theirs, { ...theirs, id: "own", requesterId: "me", filedById: "me", companionIds: [], companionOf: null }];
    show();
    pickSentenceDestination();
    await submitFromStageOne();
    expect(await screen.findByRole("button", { name: he.request.overlapCancelOther })).toBeVisible();
  });
});
