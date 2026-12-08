import { useMemo, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { MessageSquareText, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FormDialog } from "@/components/FormDialog";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { he, tv } from "@/i18n/he";
import { showErrorToast } from "@/lib/rpc";
import { TZ } from "@/lib/time";
import { cn } from "@/lib/utils";

import {
  draftToExpect, EXPECT_FIELDS, formatExpectValue, parseExpectValue, reviewRows,
  type ReviewFilter, type ReviewProblem, type ReviewTurn,
} from "../askReview";
import { buildDraftCard } from "../draftCard";
import { useAskReviewQuery, useSetAskEvalCaseMutation } from "../hooks";
import type { AskRide } from "../types";

const FILTERS: ReviewFilter[] = ["all", "corrected", "thumbs", "abandoned", "flagged"];
const when = (iso: string) => formatInTimeZone(new Date(iso), TZ, "dd/MM HH:mm");
const compact = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

/** REQ item 258 (f), UX_FLOWS §5: the admin's review of the chat's turns, problems first; a turn joins the evaluation set. */
export function AskReviewScreen() {
  const query = useAskReviewQuery();
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [openConversation, setOpenConversation] = useState<string | null>(null);
  const [editing, setEditing] = useState<ReviewTurn | null>(null);
  const turns = useMemo(() => query.data ?? [], [query.data]);
  const rows = useMemo(() => reviewRows(turns, filter, new Date()), [turns, filter]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4">
      <PageHeader
        title={he.adminAsk.title}
        subtitle={he.adminAsk.subtitle}
        actions={
          <Button variant="outline" size="icon" className="size-11" aria-label={he.adminErrors.refresh}
            onClick={() => void query.refetch()} disabled={query.isFetching}>
            <RefreshCw className="size-4" aria-hidden="true" />
          </Button>
        }
      />
      <div className="flex flex-wrap gap-2" role="group">
        {FILTERS.map((f) => (
          <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} className="min-h-11"
            aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {he.adminAsk.filter[f]}
          </Button>
        ))}
      </div>

      {query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <p className="text-sm text-muted-foreground">{he.adminCommon.loading}</p>
      ) : rows.length === 0 ? (
        <EmptyState icon={MessageSquareText} message={turns.length === 0 ? he.adminAsk.empty : he.adminAsk.emptyFilter} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{tv("adminAsk.count", { count: String(rows.length) })}</p>
          <ul className="flex flex-col gap-2" data-testid="ask-review-list">
            {rows.map(({ turn, problems }) => (
              <li key={turn.id}>
                <TurnCard
                  turn={turn}
                  problems={problems}
                  conversation={openConversation === turn.conversationId
                    ? turns.filter((t) => t.conversationId === turn.conversationId).sort((a, b) => a.position - b.position)
                    : null}
                  onToggleConversation={() => setOpenConversation((c) => (c === turn.conversationId ? null : turn.conversationId))}
                  onEdit={() => setEditing(turn)}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {editing ? <EvalCaseDialog turn={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function TurnCard({ turn, problems, conversation, onToggleConversation, onEdit }: {
  turn: ReviewTurn; problems: ReviewProblem[]; conversation: ReviewTurn[] | null;
  onToggleConversation: () => void; onEdit: () => void;
}) {
  const t = he.adminAsk;
  return (
    <Card data-testid="ask-review-turn">
      <CardContent className="flex flex-col gap-2 p-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span dir="ltr">{when(turn.createdAt)}</span>
          <span>{turn.memberName ?? he.adminErrors.unknownUser}</span>
          {turn.position > 1 ? <span>{tv("adminAsk.turnOf", { position: String(turn.position) })}</span> : null}
          <span>{t.outcome[turn.outcome]}</span>
          <span dir="ltr">{turn.promptVersion} · {turn.model}</span>
        </div>
        {problems.length || turn.evalExpect ? (
          <div className="flex flex-wrap gap-1">
            {problems.map((p) => (
              <span key={p} className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">{t.filter[p]}</span>
            ))}
            {turn.evalExpect ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">{t.inSet}</span> : null}
          </div>
        ) : null}
        <p className="break-words text-sm font-medium" dir="auto">{turn.userText}</p>
        <Understood turn={turn} />
        {turn.diff && Object.keys(turn.diff).length ? (
          <Section title={t.sent}>
            <ul dir="ltr" className="text-start font-mono text-xs">
              {Object.entries(turn.diff).map(([field, { from, to }]) => (
                <li key={field} className="break-words">{field}: {compact(from)} → {compact(to)}</li>
              ))}
            </ul>
          </Section>
        ) : null}
        {turn.error || turn.flags.length ? (
          <Section title={t.checks}>
            <p dir="ltr" className="break-words text-start font-mono text-xs">
              {[turn.error ? tv("adminAsk.failed", { code: turn.error }) : null, ...turn.flags].filter(Boolean).join(" · ")}
            </p>
          </Section>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="min-h-11" onClick={onToggleConversation}>
            {conversation ? t.closeConversation : t.openConversation}
          </Button>
          <Button size="sm" variant={turn.evalExpect ? "outline" : "default"} className="min-h-11" onClick={onEdit}>
            {turn.evalExpect ? t.editAnswer : t.addToSet}
          </Button>
        </div>
        {conversation ? (
          <ol className="flex flex-col gap-2 border-s-2 ps-3" data-testid="ask-review-conversation">
            {conversation.map((c) => (
              <li key={c.id} className={cn("flex flex-col gap-1", c.id === turn.id && "font-semibold")}>
                <span className="text-xs text-muted-foreground">{tv("adminAsk.turnOf", { position: String(c.position) })}</span>
                <span className="break-words text-sm" dir="auto">{c.userText}</span>
                <Understood turn={c} />
              </li>
            ))}
          </ol>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-medium text-muted-foreground">{title}</span>
      {children}
    </div>
  );
}

/** The card as the member saw it; for a question or a failed turn, the fields the model returned. */
function Understood({ turn }: { turn: ReviewTurn }) {
  if (!turn.draft) return null;
  const card = buildDraftCard(turn.draft, turn.draftIn, (turn.rides ?? []) as AskRide[]);
  return (
    <Section title={he.adminAsk.understood}>
      {card ? (
        <ul className="text-sm">
          {card.rows.filter((r) => r.value !== null).map((r) => (
            <li key={r.key} className="break-words"><span className="text-muted-foreground">{r.label}:</span> {r.value}</li>
          ))}
        </ul>
      ) : (
        <p dir="ltr" className="break-words text-start font-mono text-xs">{JSON.stringify(draftToExpect(turn.draft))}</p>
      )}
    </Section>
  );
}

interface FieldRow { field: string; text: string }

/** "הוספה לסט הבדיקה": the right answer field by field, prefilled from what the model understood (or the saved answer). */
function EvalCaseDialog({ turn, onClose }: { turn: ReviewTurn; onClose: () => void }) {
  const t = he.adminAsk;
  const mutation = useSetAskEvalCaseMutation();
  const [rows, setRows] = useState<FieldRow[]>(() =>
    Object.entries(turn.evalExpect ?? draftToExpect(turn.draft)).map(([field, value]) => ({ field, text: formatExpectValue(value) })));
  const unused = EXPECT_FIELDS.filter((f) => !rows.some((r) => r.field === f));

  function save(expect: Record<string, unknown> | null) {
    mutation.mutate({ turnId: turn.id, expect }, {
      onSuccess: () => { toast.success(expect ? t.added : t.removed); onClose(); },
      onError: (error) => showErrorToast(error),
    });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={t.dialogTitle}
      description={t.dialogHint}
      submitLabel={t.addToSet}
      loading={mutation.isPending}
      submitDisabled={rows.length === 0}
      onSubmit={() => save(Object.fromEntries(rows.map((r) => [r.field, parseExpectValue(r.text)])))}
    >
      <p className="break-words text-sm font-medium" dir="auto">{turn.userText}</p>
      <ul className="flex flex-col gap-2" data-testid="ask-eval-fields">
        {rows.map((row, i) => (
          <li key={row.field} className="flex items-center gap-2">
            <span dir="ltr" className="w-32 shrink-0 text-start font-mono text-xs">{row.field}</span>
            <Input dir="auto" aria-label={row.field} value={row.text}
              onChange={(e) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, text: e.target.value } : r)))} />
            <Button type="button" size="icon" variant="ghost" className="size-11 shrink-0" aria-label={t.removeField}
              onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
              <X className="size-4" aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {unused.length ? (
          <Select value="" onValueChange={(field) => setRows((rs) => [...rs, { field, text: "" }])}>
            <SelectTrigger className="min-h-11 w-48" aria-label={t.addField}><SelectValue placeholder={t.addField} /></SelectTrigger>
            <SelectContent>
              {unused.map((f) => <SelectItem key={f} value={f}><span dir="ltr">{f}</span></SelectItem>)}
            </SelectContent>
          </Select>
        ) : null}
        {turn.evalExpect ? (
          <Button type="button" variant="outline" className="min-h-11" disabled={mutation.isPending} onClick={() => save(null)}>
            {t.removeFromSet}
          </Button>
        ) : null}
      </div>
    </FormDialog>
  );
}
