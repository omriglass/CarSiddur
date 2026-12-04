import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { he, tv } from "@/i18n/he";
import { QuickRequestSheet } from "./QuickRequestSheet";

const mocks = vi.hoisted(() => ({ submit: vi.fn(), setCompanions: vi.fn(), setChildren: vi.fn(), success: vi.fn() }));
vi.mock("../hooks", () => ({
  useSubmitRequestMutation: () => ({ mutateAsync: mocks.submit, isPending: false }),
  useSubmitSeriesRequestMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useMyRequests: () => ({ data: [] }),
  // These tests cover the classic field-by-field layout (REQ §13.110); the sentence layout has its own spec.
  useRequestFormLayout: () => "classic",
  useRouteMinutesFetcher: () => () => Promise.resolve(45),
  useRouteMinutesQuery: () => ({ data: undefined, isError: false }),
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
vi.mock("@/features/auth/useDepartmentMembers", () => ({ useDepartmentMembers: () => ({ data: [{ id: "member", name: "Member" }] }) }));
vi.mock("@/features/auth/useSession", () => ({ useSession: () => ({ session: null }) }));
vi.mock("@/features/fleet/hooks", () => ({
  useDestinations: () => ({ data: [{ id: "destination", travel_minutes: 30 }] }),
  useRideTypes: () => ({ data: [{ id: "type", code: "other", name_he: "אחר" }] }),
  useCars: () => ({ data: [] }),
  useCarSeatConfigs: () => ({ data: [] }),
  useMyTemporaryCars: () => ({ data: [] }),
  useSuggestDestinationMutation: () => ({ mutate: vi.fn() }),
}));
vi.mock("@/features/sadran/hooks", () => ({ useDepartmentSettings: () => ({ data: { chauffeur_dwell_minutes: 10 } }), useWeekRow: () => ({ data: { settings_overrides: {} } }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: mocks.success }) }));
// `type="button"` matters on both mocks below: RequestForm now wraps everything in a real
// `<form>` (previously QuickRequestSheet's own submit button called `handleSubmit()` manually
// from a plain `<div>`), and an un-typed `<button>` inside a form defaults to `type="submit"`
// — omitting it here would make clicking these mocked controls submit the form prematurely.
vi.mock("@/components/DestinationCombobox", () => ({ DestinationCombobox: ({ onChange }: { onChange: (value: { presetId: string; name: string }) => void }) => <button type="button" onClick={() => onChange({ presetId: "destination", name: "Destination" })}>Destination</button> }));
// Distinguishes the companions picker (no `label` prop, RequestForm.tsx) from the children
// picker (`label={t('field.children')}`) so both can render at once without an ambiguous query.
vi.mock("@/components/CompanionPicker", () => ({ CompanionPicker: ({ onChange, label }: { onChange: (value: string[]) => void; label?: string }) => <button type="button" onClick={() => onChange(["member"])}>{label ?? "Member"}</button> }));

function show(initialStartTime = "12:00", now = new Date("2044-01-03T00:00:00Z"), day = "2044-01-03") {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>
    <QuickRequestSheet open onOpenChange={vi.fn()} departmentId="department" weekStart="2044-01-03" day={day} initialStartTime={initialStartTime} initialCarId="car" cars={[{ id: "car", name: "Car", type: "shared" }]} freeWindows={[{ carId: "car", start: 0, end: Infinity }]} now={now} />
  </MemoryRouter></QueryClientProvider>);
}
beforeEach(() => { mocks.submit.mockReset(); mocks.setCompanions.mockReset(); mocks.setChildren.mockReset(); mocks.success.mockReset(); });

describe("quick request sheet (RequestForm's variant=\"quick\")", () => {
  it("caps a late round trip at 23:59 instead of creating an overnight request", async () => {
    mocks.submit.mockResolvedValue({ status: "assigned", car_id: "car" });
    show("23:45");
    fireEvent.click(screen.getByRole("button", { name: "Destination" }));
    fireEvent.click(screen.getByRole("button", { name: he.quickRequest.submit }));
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledOnce());
    expect(mocks.submit.mock.calls[0]![0]).toMatchObject({ depart_at: "2044-01-03T21:45:00.000Z", return_at: "2044-01-03T21:59:00.000Z" });
  });

  it("blocks a late one-way request whose driver could only return the following day", () => {
    show("23:45");
    fireEvent.click(screen.getByRole("button", { name: "Destination" }));
    fireEvent.click(screen.getByRole("radio", { name: he.request.tripTypeOneWay }));
    expect(screen.getByText(he.sadranProposal.sameDayOnly)).toBeVisible();
    expect(screen.getByRole("button", { name: he.quickRequest.submitOneWayTakeCar })).toBeDisabled();
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  // REQ §13.93: the quick sheet's trip-type control (`TripTypeFields`) only ever produces
  // `trip_shape: "one_way_to"` — a legacy `one_way_from` ("I'm away, pick me up") is now filed
  // as a drop-off with a non-home origin (tap-to-change `OriginField`), not a radio option here.
  it("submits a drop-off (הקפצה) as an atomic public passenger request with a missing-driver reservation", async () => {
    mocks.submit.mockResolvedValue({ request_id: "request", status: "waitlisted", needs_driver: true, ride_id: "ride", car_id: "car" });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Destination" }));
    fireEvent.click(screen.getByRole("radio", { name: he.request.tripTypeDropOff }));
    fireEvent.change(screen.getByLabelText(he.quickRequest.rideDescription), { target: { value: "Public route and pickup" } });
    fireEvent.click(screen.getByRole("button", { name: "Member" }));
    fireEvent.change(screen.getByLabelText(he.quickRequest.guestPassengers), { target: { value: " Guest \n" } });
    fireEvent.click(screen.getByRole("button", { name: he.quickRequest.submitOneWay }));
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledOnce());
    const payload = mocks.submit.mock.calls[0]![0];
    expect(payload).toMatchObject({ trip_shape: "one_way_to", trip_type: "drop_off", reserve_missing_driver: true, ride_description: "Public route and pickup", guest_passenger_names: ["Guest"], adults: 3 });
    // A quick one-way reservation books a missing-driver ride for the member, so it is a
    // `passenger` leg by definition — `submit_request` refuses `reserve_missing_driver` with any
    // other mode (REQ §13.88 leaves the mode to the server everywhere else).
    expect(payload.one_way_car_mode).toBe("passenger");
    expect(payload.notes).toBeUndefined();
    expect(payload.depart_at).toBe("2044-01-03T10:00:00.000Z");
    expect(payload.return_at).toBeUndefined();
    // Companions are set through the same follow-up RPC the weekly form uses, not inline.
    expect(mocks.setCompanions).toHaveBeenCalledWith({ requestId: "request", profileIds: ["member"] });
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith(tv("quickRequest.successNeedsDriver", { car: "Car" })));
  });

  it("submits a one-way (הלוך בלבד) without a missing-driver reservation — the car stays at the destination (REQ §13.93)", async () => {
    mocks.submit.mockResolvedValue({ request_id: "request", status: "assigned", car_id: "car" });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Destination" }));
    fireEvent.click(screen.getByRole("radio", { name: he.request.tripTypeOneWay }));
    fireEvent.click(screen.getByRole("button", { name: he.quickRequest.submitOneWayTakeCar }));
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledOnce());
    const payload = mocks.submit.mock.calls[0]![0];
    expect(payload).toMatchObject({ trip_shape: "one_way_to", trip_type: "one_way" });
    expect(payload.reserve_missing_driver).toBeUndefined();
    expect(payload.one_way_car_mode).toBeUndefined();
  });

  it("preserves the round-trip keep request and its two-hour default", async () => {
    mocks.submit.mockResolvedValue({ status: "assigned", car_id: "car" });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Destination" }));
    fireEvent.click(screen.getByRole("button", { name: he.quickRequest.submit }));
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledOnce());
    expect(mocks.submit.mock.calls[0]![0]).toMatchObject({ trip_shape: "round_trip", needs_car_at_destination: true, depart_at: "2044-01-03T10:00:00.000Z", return_at: "2044-01-03T12:00:00.000Z", adults: 1 });
    expect(mocks.submit.mock.calls[0]![0].reserve_missing_driver).toBeUndefined();
  });

  // Owner 2026-12-04: taking a car for hours already passed today is allowed; only an earlier day is refused.
  it("takes a car for an hour that already passed today", async () => {
    mocks.submit.mockResolvedValue({ status: "assigned", car_id: "car" });
    show("09:00", new Date("2044-01-03T12:00:00Z"));
    fireEvent.click(screen.getByRole("button", { name: "Destination" }));
    expect(screen.queryByText(he.quickRequest.pastSlotTooltip)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: he.quickRequest.submit }));
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledOnce());
    expect(mocks.submit.mock.calls[0]![0]).toMatchObject({ depart_at: "2044-01-03T07:00:00.000Z" });
  });

  it("refuses an earlier day", () => {
    show("09:00", new Date("2044-01-04T08:00:00Z"));
    expect(screen.getByText(he.quickRequest.pastSlotTooltip)).toBeVisible();
    expect(screen.getByRole("button", { name: he.quickRequest.submit })).toBeDisabled();
  });
});
