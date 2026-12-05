import { useMemo } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

import { RequestOverlay } from "@/app/RequestOverlay";
import { readOverlayFrom, useCloseRequestOverlay, weekShownOnSiddur } from "@/app/overlayState";
import { paths } from "@/app/routes";
import { formatWeekRangeLabel } from "@/components/dateFieldDates";
import { useIsSadran } from "@/features/auth/useIsSadran";
import { useProfile } from "@/features/auth/useProfile";
import { canEditRequest } from "@/features/requests/window";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { RequestForm } from "@/features/requests/components/RequestForm";
import { useCanEditRequestQuery, useRequestQuery } from "@/features/requests/hooks";
import { useWeeks } from "@/features/siddur/hooks";
import { useAskFormCatalog } from "@/features/ask/hooks";
import { editPrefill, readAskHandoff } from "@/features/ask/prefill";
import { he } from "@/i18n/he";

/** `/requests/:id/edit` (UX_FLOWS.md §3.4 "Edit mode"). */
export function EditRequestPage() {
  const { id } = useParams<{ id: string }>();
  const requestQuery = useRequestQuery(id);
  // REQ §13.127 (b): the server decides who is related to the request.
  const canEditQuery = useCanEditRequestQuery(id);

  const profileQuery = useProfile();
  const close = useCloseRequestOverlay();
  // Owner 2026-10-16: opened from the board's unplaced card -> save returns there; the Sadran (can_manage_week)
  // edits regardless of the member's closing time (the server allows it: submit_request `v_can_manage`).
  const location = useLocation();
  const cameFromPage = !!readOverlayFrom(location.state);
  // REQ item 258 (d): "אישור ← לטופס העריכה" from the chat — the change goes on the loaded request once.
  const askHandoff = readAskHandoff(location.state);
  const destinationsQuery = useAskFormCatalog(askHandoff ? requestQuery.data?.departmentId : undefined);
  const askPrefill = useMemo(
    () => (askHandoff && destinationsQuery.data ? editPrefill(askHandoff, destinationsQuery.data) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [askHandoff?.conversationId, destinationsQuery.data],
  );
  const sadran = useIsSadran(requestQuery.data?.departmentId, requestQuery.data?.weekStart).isSadran;
  const overlay = !!profileQuery.data && !profileQuery.data.classic_request_form;

  const request = requestQuery.data;
  const weeksQuery = useWeeks(request?.departmentId);
  const weekOnSiddur = weekShownOnSiddur((weeksQuery.data ?? []).find((week) => week.week_start === request?.weekStart)?.phase);
  const body = requestQuery.isLoading || canEditQuery.isLoading || (!!askHandoff && !askPrefill && !destinationsQuery.isError) ? (
    <div className="space-y-3 p-4">
      <div className="h-11 animate-pulse rounded-md bg-muted" />
      <div className="h-11 animate-pulse rounded-md bg-muted" />
    </div>
  ) : requestQuery.isError || canEditQuery.isError ? (
    <p role="alert" className="p-4">{he.request.submitError}</p>
  ) : !requestQuery.data || !canEditQuery.data ? (
    <p role="alert" className="p-4">{he.request.notFound}</p>
  ) : !(sadran && requestQuery.data.status !== "withdrawn" && requestQuery.data.status !== "cancelled") && !canEditRequest(requestQuery.data) ? (
    <div className="space-y-3 p-4">
      <p>{he.request.editWindowClosed}</p>
      <Button asChild variant="outline"><Link to={paths.my()} replace={overlay}>{he.requestsList.title}</Link></Button>
    </div>
  ) : (
    <RequestForm
      mode="edit"
      departmentId={requestQuery.data.departmentId}
      weekStart={requestQuery.data.weekStart}
      initial={requestQuery.data}
      askPrefill={askPrefill}
      onDone={(overlay || cameFromPage) && request ? (_result, day) => close({ departmentId: request.departmentId, weekStart: request.weekStart, day, weekOnSiddur }) : undefined}
    />
  );

  // Sentence layout: an overlay over the page the member came from (UX_FLOWS §3.4a).
  if (overlay) {
    return (
      <RequestOverlay
        title={he.screen.request.edit}
        subtitle={requestQuery.data ? <span dir="ltr">{formatWeekRangeLabel(requestQuery.data.weekStart)}</span> : undefined}
      >
        {body}
      </RequestOverlay>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="p-4 pb-0">
        <PageHeader title={he.screen.request.edit} />
      </div>
      {body}
    </div>
  );
}
