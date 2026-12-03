import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { paths } from "@/app/routes";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState } from "@/components/ErrorState";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { he, tv } from "@/i18n/he";
import { dateKey } from "@/lib/time";
import { fetchPublishFingerprint, unpublishDays } from "../../api";
import { useReopenWeekMutation, useUnpublishDaysMutation, useWeekRow } from "../../hooks";
import { sadranKeys } from "../../keys";
import { dayListLabel, publishedDaysAhead } from "../weekDays";

/** The board's primary publish button — always visible in the header, at every width (publishing an open week closes its requests too). */
export function PublishButton({ departmentId, weekStart }: { departmentId: string; weekStart: string }) {
  const navigate = useNavigate();
  const weekQuery = useWeekRow(departmentId, weekStart);
  const archived = weekQuery.data?.phase === "archived";
  return (
    <Button disabled={archived || weekQuery.isLoading} onClick={() => navigate(paths.sadran.publish(departmentId, weekStart))}>
      {he.action.publish}
    </Button>
  );
}

interface CancelPublicationActionProps {
  departmentId: string;
  weekStart: string;
  /**
   * Custom trigger rendering (the board's kebab "actions" menu, UX_FLOWS.md §4.2): defaults to an inline outline
   * `Button`. The label depends on the phase: "ביטול פרסום ימים" on a published/live week with a published day ahead,
   * "פתיחה מחדש לבקשות" on a closed, never-published week (`solving`); `null` otherwise.
   */
  renderTrigger?: (props: { onClick: () => void; label: string }) => ReactNode;
}

/**
 * UP1 (owner 2026-12-01): opening for requests never unpublishes. A published/live week takes chosen published days
 * back to draft ("ביטול פרסום ימים", `unpublish_days`; the people on their rides are told); a closed week that was never
 * published only reopens for requests (`reopen_week`).
 */
export function CancelPublicationAction({ departmentId, weekStart, renderTrigger }: CancelPublicationActionProps) {
  const weekQuery = useWeekRow(departmentId, weekStart);
  const [now] = useState(() => Date.now());
  const week = weekQuery.data;
  const closedOnly = week?.phase === "solving";
  const publishedAhead = publishedDaysAhead(week, dateKey(now));
  if (!week || (!closedOnly && publishedAhead.length === 0)) return null;
  return closedOnly
    ? <ReopenClosedWeek departmentId={departmentId} weekStart={weekStart} renderTrigger={renderTrigger} />
    : <UnpublishDaysAction departmentId={departmentId} weekStart={weekStart} days={publishedAhead} renderTrigger={renderTrigger} />;
}

function useFingerprint(departmentId: string, weekStart: string, enabled: boolean) {
  return useQuery({
    queryKey: sadranKeys.reopenFingerprint(departmentId, weekStart),
    queryFn: () => fetchPublishFingerprint(departmentId, weekStart),
    enabled, staleTime: 0, refetchOnWindowFocus: false,
  });
}

function ReopenClosedWeek({ departmentId, weekStart, renderTrigger }: CancelPublicationActionProps) {
  const reopenMutation = useReopenWeekMutation();
  const [open, setOpen] = useState(false);
  const fingerprint = useFingerprint(departmentId, weekStart, open);
  const label = he.publicationFlow.reopen;
  return <>
    {renderTrigger ? renderTrigger({ onClick: () => setOpen(true), label })
      : <Button variant="outline" onClick={() => setOpen(true)}>{label}</Button>}
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title={label}
      description={he.publicationFlow.reopenClosedHelp}
      confirmLabel={label}
      destructive
      loading={reopenMutation.isPending}
      confirmDisabled={!fingerprint.data || fingerprint.isFetching || fingerprint.isError}
      onConfirm={() => {
        if (!fingerprint.data) return;
        reopenMutation.mutate({ departmentId, weekStart, phase: "open", expectedFingerprint: fingerprint.data }, {
          onSuccess: () => { setOpen(false); toast.success(he.publicationFlow.reopened); },
        });
      }}
    >
      {fingerprint.isError ? <ErrorState onRetry={() => void fingerprint.refetch()} /> : null}
    </ConfirmDialog>
  </>;
}

function UnpublishDaysAction({ departmentId, weekStart, days, renderTrigger }: CancelPublicationActionProps & { days: string[] }) {
  const mutation = useUnpublishDaysMutation();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const fingerprint = useFingerprint(departmentId, weekStart, open);
  const people = useQuery({
    queryKey: [...sadranKeys.reopenFingerprint(departmentId, weekStart), "unpublish-people", chosen],
    queryFn: () => unpublishDays(departmentId, weekStart, chosen, null, true),
    enabled: open && chosen.length > 0, staleTime: 0, refetchOnWindowFocus: false,
  });
  const label = he.publicationFlow.unpublishDays;
  const toggle = (day: string, on: boolean) => setChosen((prev) => on ? [...new Set([...prev, day])].sort() : prev.filter((d) => d !== day));
  return <>
    {renderTrigger ? renderTrigger({ onClick: () => { setChosen([]); setOpen(true); }, label })
      : <Button variant="outline" onClick={() => { setChosen([]); setOpen(true); }}>{label}</Button>}
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title={label}
      description={tv("publicationFlow.unpublishDaysHelp", { count: String(chosen.length && people.data ? people.data.people : 0) })}
      confirmLabel={he.publicationFlow.unpublishDaysConfirm}
      destructive
      loading={mutation.isPending}
      confirmDisabled={chosen.length === 0 || !fingerprint.data || fingerprint.isFetching || fingerprint.isError || people.isFetching}
      onConfirm={() => {
        if (!fingerprint.data || chosen.length === 0) return;
        mutation.mutate({ departmentId, weekStart, days: chosen, expectedFingerprint: fingerprint.data }, {
          onSuccess: () => { setOpen(false); toast.success(he.publicationFlow.cancelled); },
        });
      }}
    >
      <div className="flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label={label} data-testid="unpublish-days">
        {days.map((day) => (
          <label key={day} className="flex items-center gap-2 text-sm">
            <Checkbox checked={chosen.includes(day)} onCheckedChange={(value) => toggle(day, value === true)} data-testid={`unpublish-day-${day}`} />
            {dayListLabel([day])}
          </label>
        ))}
      </div>
      {fingerprint.isError ? <ErrorState onRetry={() => void fingerprint.refetch()} /> : null}
    </ConfirmDialog>
  </>;
}
