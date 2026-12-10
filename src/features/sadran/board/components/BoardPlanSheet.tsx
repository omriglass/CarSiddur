// REQ items 287 (AI2 "שינויים במילים") and 288 (AI3 "סוכן חכם") on the Sadran's board — the JSON copy/paste path
// (owner 2026-12-08: a reasoning model outside the app until a free one is available). The Sadran writes what to change
// (a plan) or the problem (a fix), copies the request to a model, pastes its JSON back; every plan / alternative is
// checked by the server's dry run (`ask_plan_run`) before it is shown, and "אישור" runs it as one transaction. The whole
// plan is one entry of the board's undo.
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { invalidateWeekData } from "@/features/rides/invalidateWeek";
import { he, tv } from "@/i18n/he";
import { showErrorToast } from "@/lib/rpc";

import {
  buildPlanContext, normalizePlan, parsePlanAnswer, planPromptText, resolvePlanSteps,
  type PlanContext, type PlanRawWeek, type PlanRefs, type PlanStep,
} from "../../../../../supabase/functions/_shared/askPlan";
import { FIX_PROMPT_VERSION, fixHistory, fixPromptText, normalizeFix } from "../../../../../supabase/functions/_shared/askFix";
import { askFixAgent, askFixLog, askFixOutcome, askPlanRun, fetchAskPlanContext, type AskPlanRunResult } from "../../api";
import type { PlanScorer } from "../useBoardPolicyScores";
import { consentPeople, planNames, refsToNames, refusalText, rideViewLine, stepLine, waiverFor, type PlanNames } from "../plan/planView";

type Mode = "plan" | "fix";

// owner 2026-12-08: the app reloads often (a phone, a new version) — what the Sadran typed and pasted, and their answers
// on the cards, survive it; closed with something in it, the sheet is a chip that reopens it.
interface Saved { mode: Mode; text: string; answer: string; decisions?: { consent: Record<string, "yes" | "draft">; accept: string[] }[]; runId?: string | null }
const storageKey = (departmentId: string, weekStart: string) => `board-plan:${departmentId}:${weekStart}`;
function loadSaved(key: string): Saved | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}
function storeSaved(key: string, saved: Saved | null) {
  try {
    if (!saved || (!saved.text.trim() && !saved.answer.trim())) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(saved));
  } catch { /* private mode: nothing kept */ }
}
interface Prepared { raw: PlanRawWeek; context: PlanContext; refs: PlanRefs; names: PlanNames; prompt: string }
interface Item { title?: string; idea?: string; steps: PlanStep[]; ids: Record<string, unknown>[]; result: AskPlanRunResult | null; consent: Record<string, "yes" | "draft">; accept: string[] }

export interface BoardPlanSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  departmentId: string;
  weekStart: string;
  /** The applied plan becomes one entry of the board's undo (↶ undoes all of it); returns that entry's undo. */
  onApplied: (planId: string, label: string) => () => void;
  /** AI3 (REQ item 288 f): an alternative's policy score under the board's selected policy, before → after. */
  scorePlan?: PlanScorer;
}

/** The clipboard API needs https (or localhost); on a plain-http address (a phone on the home network) the old
 * selection copy still works. */
async function copyText(text: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.focus();
  area.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  area.remove();
  return ok;
}

export function BoardPlanSheet({ open, onOpenChange, departmentId, weekStart, onApplied, scorePlan }: BoardPlanSheetProps) {
  const queryClient = useQueryClient();
  const key = storageKey(departmentId, weekStart);
  const [saved] = useState(() => loadSaved(key));
  const [mode, setMode] = useState<Mode>(saved?.mode ?? "plan");
  const [text, setText] = useState(saved?.text ?? "");
  const [answer, setAnswer] = useState(saved?.answer ?? "");
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // AI3: the agent's run (Gemini, or the pasted answer's log line) — what was shown and picked is recorded on it
  const [runId, setRunId] = useState<string | null>(saved?.runId ?? null);
  const [agentBusy, setAgentBusy] = useState(false);
  const restored = useRef(false);

  useEffect(() => {
    storeSaved(key, { mode, text, answer, runId, decisions: items?.map(({ consent, accept }) => ({ consent, accept })) });
  }, [key, mode, text, answer, runId, items]);

  // reopened after a reload with an answer pasted: check it again (the cards are not kept, only the answers on them)
  useEffect(() => {
    if (!open || restored.current || prepared || !answer.trim() || !text.trim()) return;
    restored.current = true;
    void (async () => {
      setBusy(true);
      try {
        const next = await prepare();
        setPrepared(next);
        await check(next, saved?.decisions);
      } catch (error) {
        showErrorToast(error);
      } finally {
        setBusy(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on the first open after a reload
  }, [open]);

  function discard() {
    setItems(null); setAnswer(""); setText(""); setPrepared(null); setNote(null); setRunId(null);
    storeSaved(key, null);
  }

  async function prepare(fromAgent?: PlanRawWeek): Promise<Prepared> {
    const raw = fromAgent ?? ((await fetchAskPlanContext(departmentId, weekStart)) as PlanRawWeek);
    const { context, refs } = buildPlanContext(raw, new Date());
    // AI3 only: the department's history as a private hint (never rendered here, never a reason in a suggestion)
    const prompt = mode === "fix" ? fixPromptText(context, text.trim(), fixHistory(raw, refs, context)) : planPromptText(context, [text.trim()]);
    return { raw, context, refs, names: planNames(context, raw), prompt };
  }

  async function copyRequest() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const next = await prepare();
      setPrepared(next);
      setItems(null);
      setRunId(null);
      if (await copyText(next.prompt)) {
        toast.success(he.boardPlan.copied);
        setShowPrompt(false);
      } else {
        setShowPrompt(true);
      }
    } catch (error) {
      showErrorToast(error);
    } finally {
      setBusy(false);
    }
  }

  // AI3 (REQ item 288 f): the agent answers through Gemini — the same answer a pasted one would be, checked the same way
  async function askAgent() {
    if (!text.trim()) return;
    setBusy(true);
    setAgentBusy(true);
    setItems(null);
    setNote(null);
    try {
      const result = await askFixAgent({ departmentId, weekStart, problem: text.trim() });
      const next = await prepare(result.week as PlanRawWeek);
      const answerText = JSON.stringify(result.answer, null, 2);
      setPrepared(next);
      setShowPrompt(false);
      setAnswer(answerText);
      setRunId(result.run_id);
      setAgentBusy(false);
      await check(next, undefined, answerText, result.run_id ?? undefined);
    } catch {
      toast.error(he.boardPlan.agentFailed);
    } finally {
      setAgentBusy(false);
      setBusy(false);
    }
  }

  async function dryRun(list: Omit<Item, "result" | "consent">[]): Promise<Item[]> {
    return Promise.all(list.map(async (item) => ({
      ...item, consent: {},
      result: await askPlanRun({ departmentId, weekStart, steps: item.ids, apply: false, accept: item.accept })
        .catch((error) => { showErrorToast(error); return null; }),
    })));
  }

  // the board's own "do it anyway?" on a refused step: checked again with the waiver
  async function waive(index: number, key: string) {
    const item = items?.[index];
    if (!item) return;
    setBusy(true);
    try {
      const [next] = await dryRun([{ title: item.title, idea: item.idea, steps: item.steps, ids: item.ids, accept: [...new Set([...item.accept, key])] }]);
      setItems((list) => list?.map((it, i) => (i === index ? next! : it)) ?? null);
    } finally {
      setBusy(false);
    }
  }

  async function check(preparedNow: Prepared | null = prepared, decisions?: Saved["decisions"], answerText = answer, agentRun?: string) {
    const prepared = preparedNow;
    if (!prepared) return;
    let parsed: unknown;
    try {
      parsed = parsePlanAnswer(answerText);
    } catch {
      toast.error(he.boardPlan.unreadable);
      return;
    }
    setBusy(true);
    try {
      const { context, refs } = prepared;
      let list: Omit<Item, "result" | "consent">[] = [];
      if (mode === "fix") {
        const fix = normalizeFix(parsed, context);
        setNote(fix.note ? refsToNames(fix.note, prepared.names) : null);
        list = fix.alternatives.map((alt) => ({ title: refsToNames(alt.title, prepared.names), idea: refsToNames(alt.idea, prepared.names), steps: alt.plan.steps, ids: resolvePlanSteps(alt.plan.steps, refs, context), accept: [] }));
      } else {
        const { plan } = normalizePlan(parsed, context);
        setNote(plan.intent === "plan" ? null : refsToNames(plan.note ?? "", prepared.names));
        if (plan.intent === "plan") list = [{ steps: plan.steps, ids: resolvePlanSteps(plan.steps, refs, context), accept: [] }];
      }
      if (decisions) list = list.map((item, i) => ({ ...item, accept: decisions[i]?.accept ?? item.accept }));
      const checked = await dryRun(list);
      setItems(decisions ? checked.map((item, i) => ({ ...item, consent: decisions[i]?.consent ?? {} })) : checked);
      // AI3: log a pasted answer once, and how many alternatives were shown (not again when restored after a reload)
      if (mode === "fix" && !decisions) void logShown(parsed, checked.length, agentRun);
    } finally {
      setBusy(false);
    }
  }

  async function logShown(parsed: unknown, shown: number, agentRun?: string) {
    try {
      let run = agentRun ?? runId;
      if (!run) {
        run = await askFixLog({ departmentId, weekStart, problem: text.trim(), answer: parsed, promptVersion: FIX_PROMPT_VERSION });
        setRunId(run);
      }
      await askFixOutcome(run, { shown });
    } catch { /* the log is for us; never in the Sadran's way */ }
  }

  async function confirm(index: number) {
    const item = items?.[index];
    if (!item?.result || !prepared) return;
    setBusy(true);
    try {
      const agreed = Object.entries(item.consent).filter(([, v]) => v === "yes").map(([id]) => id);
      const result = await askPlanRun({
        departmentId, weekStart, steps: item.ids, apply: true, fingerprint: item.result.fingerprint, agreed, accept: item.accept,
        text: text.trim(), source: mode, idea: item.idea ?? null,
        summary: { steps: item.steps.map((s) => stepLine(s, prepared.context, prepared.names)), title: item.title ?? null },
      });
      if (result.status === "stale") {
        toast.message(he.boardPlan.stale);
        const fresh = await prepare();
        setPrepared(fresh);
        setItems(await dryRun(items!.map(({ title, idea, steps, ids, accept }) => ({ title, idea, steps, ids, accept }))));
        return;
      }
      if (result.status !== "applied" || !result.plan_id) {
        setItems(items!.map((it, i) => (i === index ? { ...it, result } : it)));
        return;
      }
      const planId = result.plan_id;
      if (mode === "fix" && runId) void askFixOutcome(runId, { picked: index + 1, planId }).catch(() => undefined);
      await invalidateWeekData(queryClient, departmentId, weekStart);
      const undo = onApplied(planId, he.boardPlan.undoLabel);
      toast.success(tv("boardPlan.done", { n: String(item.steps.length) }), { action: { label: he.boardPlan.cancel, onClick: undo } });
      discard();
      onOpenChange(false);
    } catch (error) {
      showErrorToast(error);
    } finally {
      setBusy(false);
    }
  }

  const setConsent = (index: number, person: string, value: "yes" | "draft") =>
    setItems((list) => list?.map((it, i) => (i === index ? { ...it, consent: { ...it.consent, [person]: value } } : it)) ?? null);

  const chipText = text.trim() || he.boardPlan.title;
  return (
    <>
    {!open && (text.trim() || answer.trim()) ? (
      <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] start-4 z-50 flex max-w-[70vw] items-center rounded-full border bg-background shadow-lg md:bottom-6 md:start-1/2 md:max-w-sm md:-translate-x-1/2 md:rtl:translate-x-1/2"
        data-testid="board-plan-chip">
        <button type="button" onClick={() => onOpenChange(true)} title={he.boardPlan.title} aria-label={`${he.boardPlan.title}: ${chipText}`}
          className="flex min-w-0 items-center gap-2 py-2 pe-1 ps-3 text-sm" data-testid="board-plan-chip-open">
          <Sparkles className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate" dir="auto">{chipText}</span>
        </button>
        <button type="button" onClick={discard} aria-label={he.boardPlan.cancel} title={he.boardPlan.cancel}
          className="shrink-0 rounded-full p-2 text-muted-foreground hover:text-foreground" data-testid="board-plan-chip-close">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
    ) : null}
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto md:max-w-6xl" data-testid="board-plan-sheet">
        <SheetHeader><SheetTitle>{he.boardPlan.title}</SheetTitle></SheetHeader>
        <div className="mx-auto w-full max-w-6xl space-y-3 pt-2">
          <Tabs value={mode} onValueChange={(v) => { setMode(v as Mode); setItems(null); setPrepared(null); setNote(null); }}>
            <TabsList>
              <TabsTrigger value="plan" data-testid="board-plan-tab-plan">{he.boardPlan.tabPlan}</TabsTrigger>
              <TabsTrigger value="fix" data-testid="board-plan-tab-fix">{he.boardPlan.tabFix}</TabsTrigger>
            </TabsList>
          </Tabs>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} data-testid="board-plan-text"
            placeholder={mode === "fix" ? he.boardPlan.fixHint : he.boardPlan.planHint} />
          <div className="flex flex-wrap gap-2">
            {mode === "fix" ? (
              <Button type="button" disabled={busy || !text.trim()} onClick={() => void askAgent()} data-testid="board-plan-agent">
                <Sparkles className="size-4" aria-hidden="true" />
                {he.boardPlan.askAgent}
              </Button>
            ) : null}
            <Button type="button" variant="outline" disabled={busy || !text.trim()} onClick={() => void copyRequest()} data-testid="board-plan-copy">
              {he.boardPlan.copyRequest}
            </Button>
          </div>
          {agentBusy ? <p className="text-sm text-muted-foreground" role="status" data-testid="board-plan-agent-busy">{he.boardPlan.agentThinking}</p> : null}
          {showPrompt && prepared ? (
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">{he.boardPlan.copyFallback}</p>
              <Textarea readOnly value={prepared.prompt} rows={4} dir="ltr" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} data-testid="board-plan-prompt" />
            </div>
          ) : null}
          {prepared ? (
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="board-plan-answer">{he.boardPlan.pasteAnswer}</label>
              <Textarea id="board-plan-answer" value={answer} onChange={(e) => { setAnswer(e.target.value); setRunId(null); }} rows={4} dir="ltr"
                className="font-mono text-xs" placeholder={he.boardPlan.pastePlaceholder} data-testid="board-plan-answer" />
              <Button type="button" disabled={busy || !answer.trim()} onClick={() => void check()} data-testid="board-plan-check">
                {busy ? he.boardPlan.checking : he.boardPlan.check}
              </Button>
            </div>
          ) : null}
          {note ? <p className="text-sm" data-testid="board-plan-note">{tv("boardPlan.unclear", { note })}</p> : null}
          {items && items.length === 0 && !note ? <p className="text-sm text-muted-foreground">{he.boardPlan.noAlternatives}</p> : null}
          {items && prepared ? (
            <div className={items.length > 1 ? "grid gap-3 lg:grid-cols-3" : "space-y-3"}>
              {items.map((item, index) => (
                <PlanCard key={index} index={index} item={item} mode={mode} prepared={prepared} busy={busy} scorePlan={scorePlan}
                  onConsent={(person, value) => setConsent(index, person, value)} onConfirm={() => void confirm(index)} onWaive={(key) => void waive(index, key)} />
              ))}
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
    </>
  );
}

function PlanCard({ index, item, mode, prepared, busy, scorePlan, onConsent, onConfirm, onWaive }: {
  index: number; item: Item; mode: Mode; prepared: Prepared; busy: boolean; scorePlan?: PlanScorer;
  onConsent: (person: string, value: "yes" | "draft") => void; onConfirm: () => void; onWaive: (key: string) => void;
}) {
  const { context, names } = prepared;
  const result = item.result;
  const refused = (result?.steps ?? []).filter((s) => !s.ok);
  const asking = consentPeople(result);
  const unanswered = asking.some((p) => !item.consent[p]);
  const score = mode === "fix" && result?.served_gained && result.served_lost && scorePlan ? scorePlan(result.served_gained, result.served_lost) : null;
  const percent = (v: number) => String(Math.round(v * 100));
  return (
    <div className="space-y-2 rounded-md border p-3" data-testid={`board-plan-card-${index}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{mode === "fix" ? tv("boardPlan.alternative", { n: String(index + 1) }) : he.boardPlan.plan}</span>
        <span className="rounded border border-dashed px-1.5 text-xs text-muted-foreground">{he.boardPlan.draftTag}</span>
        {item.title ? <span className="font-medium">{item.title}</span> : null}
      </div>
      {item.idea ? (
        <p className="rounded bg-muted p-2 text-sm"><span className="text-xs text-muted-foreground">{he.boardPlan.modelSuggestion}: </span>{item.idea}</p>
      ) : null}
      <ol className="list-decimal space-y-0.5 ps-5 text-sm">
        {item.steps.map((step, i) => <li key={i}>{stepLine(step, context, names)}</li>)}
      </ol>
      {!result ? null : (
        <>
          {refused.map((s) => {
            const waiver = waiverFor(s.error);
            return (
              <div key={s.i} className="flex flex-wrap items-center gap-2">
                <p className="text-sm text-destructive" data-testid="board-plan-refused">
                  {tv("boardPlan.refused", { n: String(s.i), reason: refusalText(s.error) })}
                </p>
                {waiver ? (
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onWaive(waiver.key)} data-testid={`board-plan-waive-${waiver.key}`}>
                    {waiver.label}
                  </Button>
                ) : null}
              </div>
            );
          })}
          {refused.length === 0 ? (
            <>
              <p className="text-sm font-medium">{he.boardPlan.whatChanges}</p>
              {(result.changes ?? []).length === 0 ? <p className="text-sm text-muted-foreground">{he.boardPlan.noChanges}</p> : (
                <ul className="space-y-1 text-sm">
                  {(result.changes ?? []).map((c) => (
                    <li key={c.ride_id} className="rounded bg-muted/50 p-1.5">
                      <div className="text-muted-foreground line-through">{c.before ? rideViewLine(c.before, names) : he.boardPlan.newRide}</div>
                      <div>{c.after ? rideViewLine(c.after, names) : he.boardPlan.rideGone}</div>
                    </li>
                  ))}
                </ul>
              )}
              {score ? (
                <p className="text-sm" data-testid="board-plan-score">
                  {tv("boardPlan.policyScore", { before: percent(score.before), after: percent(score.after) })}
                </p>
              ) : null}
              {result.waiting_before !== undefined && result.waiting_before !== result.waiting_after ? (
                <p className="text-sm" data-testid="board-plan-waiting">
                  {tv("boardPlan.waiting", { before: String(result.waiting_before), after: String(result.waiting_after) })}
                </p>
              ) : null}
              <p className="text-sm text-muted-foreground">
                {(result.told ?? []).length ? tv("boardPlan.told", { names: (result.told ?? []).map(names.personById).join(", ") }) : he.boardPlan.toldNobody}
              </p>
              {asking.map((person) => (
                <div key={person} className="flex flex-wrap items-center gap-2 text-sm">
                  <span>{tv("boardPlan.consentQuestion", { name: names.personById(person) })}</span>
                  <Button type="button" size="sm" variant={item.consent[person] === "yes" ? "default" : "outline"} onClick={() => onConsent(person, "yes")}>
                    {he.boardPlan.consentYes}
                  </Button>
                  <Button type="button" size="sm" variant={item.consent[person] === "draft" ? "default" : "outline"} onClick={() => onConsent(person, "draft")}>
                    {he.boardPlan.consentDraft}
                  </Button>
                </div>
              ))}
            </>
          ) : null}
          <Button type="button" disabled={busy || refused.length > 0 || unanswered} onClick={onConfirm} data-testid={`board-plan-confirm-${index}`}>
            {mode === "fix" ? he.boardPlan.choose : he.boardPlan.confirm}
          </Button>
        </>
      )}
    </div>
  );
}
