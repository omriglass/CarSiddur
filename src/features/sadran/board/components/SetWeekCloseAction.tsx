import { useState, type ReactNode } from "react";
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DateField } from "@/components/DateField";
import { FormDialog } from "@/components/FormDialog";
import { TimeField15 } from "@/components/TimeField15";
import { he, tv } from "@/i18n/he";
import { dateKey, formatTime, TZ } from "@/lib/time";

import { useDepartmentSettings, useSetWeekCloseAtMutation, useWeekRow } from "../../hooks";
import { dayListLabel, unpublishedDaysAhead } from "../../publish/weekDays";
import { useRecordBoardUndo } from "../boardUndo";

interface SetWeekCloseActionProps {
  departmentId: string;
  weekStart: string;
  /** The board's kebab "actions" menu passes its own `DropdownMenuItem`; defaults to a plain outline button. */
  renderTrigger?: (props: { onClick: () => void }) => ReactNode;
}

/**
 * F2 (docs/TODO.md 2026-09-14): Sadran-only "change this week's request-closing time"
 * (`set_week_close_at` RPC) — a day picker from `open_at`'s day to the Saturday before the week (REQ §13.141,
 * owner 2026-10-22: the planned publish time no longer limits it — the server moves it along) plus a
 * `TimeField15`, prefilled with the current `close_at` (both rendered in Asia/Jerusalem via
 * `src/lib/time.ts`, never raw `Date` methods per CLAUDE.md hard rule 6). Rarely used, so it
 * lives behind the board's kebab menu rather than on the main screen — hidden entirely once
 * the week is no longer `open`/`solving` (nothing left to reschedule).
 */
export function SetWeekCloseAction({ departmentId, weekStart, renderTrigger }: SetWeekCloseActionProps) {
  const weekQuery = useWeekRow(departmentId, weekStart);
  const settingsQuery = useDepartmentSettings(departmentId);
  const mutation = useSetWeekCloseAtMutation();
  const recordUndo = useRecordBoardUndo();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);

  const [now] = useState(() => Date.now());
  const week = weekQuery.data;
  const today = dateKey(now);
  // UP1 (owner 2026-12-01): a published/live week opens only its days not published yet; never unpublishes one
  const unpublishedDays = unpublishedDaysAhead(week, weekStart, today);
  const published = !!week && (week.phase === "published" || week.phase === "live");
  const editable = !!week && (week.phase === "open" || week.phase === "solving" || (published && unpublishedDays.length > 0));
  if (!editable) return null;

  function openDialog() {
    if (!week) return;
    // UP1: a published week whose window already closed opens on the next 18:00 (its old closing time is behind it)
    const fresh = published && Date.parse(week.close_at) <= now;
    const todayAt18 = Date.parse(fromZonedTime(`${today}T18:00:00`, TZ).toISOString());
    setDay(fresh ? (todayAt18 > now ? today : format(addDays(parseISO(today), 1), "yyyy-MM-dd")) : dateKey(week.close_at));
    setTime(fresh ? "18:00" : formatTime(new Date(week.close_at)));
    setDialogOpen(true);
  }

  function handleSubmit() {
    if (!day || !time) return;
    const closeAt = fromZonedTime(`${day}T${time}:00`, TZ).toISOString();
    void recordUndo(he.sadranBoard.undoLabel.closeTime, () => mutation.mutateAsync(
      { departmentId, weekStart, closeAt },
      { onSuccess: () => { setDialogOpen(false); toast.success(he.weekClose.saved); } },
    )).catch(() => undefined);
  }

  // an unpublished week closes by its start; a published week's window by the week's last day
  const openDay = published ? today : dateKey(week.open_at);
  const dayCount = Math.max(1, differenceInCalendarDays(addDays(parseISO(weekStart), published ? 7 : 0), parseISO(openDay)));
  const settings = settingsQuery.data;

  return <>
    {renderTrigger ? renderTrigger({ onClick: openDialog }) : (
      <Button type="button" variant="outline" onClick={openDialog}>{he.weekClose.menuItem}</Button>
    )}
    <FormDialog
      open={dialogOpen}
      onOpenChange={setDialogOpen}
      title={he.weekClose.dialogTitle}
      description={published ? tv("weekClose.publishedLine", { days: dayListLabel(unpublishedDays) }) : he.weekClose.dialogDescription}
      onSubmit={handleSubmit}
      submitLabel={he.weekClose.confirm}
      loading={mutation.isPending}
      submitDisabled={!day || !time}
    >
      <div className="space-y-3">
        <div className="space-y-1">
          <p className="text-sm font-medium">{he.weekClose.dayLabel}</p>
          <DateField weekStart={openDay} dayCount={dayCount} value={day ?? ""} onChange={setDay} ariaLabel={he.weekClose.dayLabel} />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-medium">{he.weekClose.timeLabel}</p>
          <TimeField15 value={time ?? "12:00"} onChange={setTime} aria-label={he.weekClose.timeLabel} />
        </div>
        {settings ? (
          <p className="text-xs text-muted-foreground">
            {tv("weekClose.defaultHint", { day: he.days.long[settings.close_dow] ?? "", time: settings.close_time.slice(0, 5) })}
          </p>
        ) : null}
      </div>
    </FormDialog>
  </>;
}
