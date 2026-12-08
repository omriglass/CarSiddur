// REQ item 258 (c, d), UX_FLOWS §3.4b: the chat. The member's messages are bubbles; every answer is built by the app
// from the checked draft (a card, a question with chips, ride chips, "לא הבנתי") — never the model's own prose. Nothing
// changes in the siddur here: a new request / an edit opens the regular form filled in, a cancel opens the existing
// cancel confirmation. Opening a ride from an answer moves the page to it and shrinks the chat to a pill showing the
// last message (`minimized`, owner 2026-12-05); tapping it brings the chat back. Closing ends the conversation.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MessageCircle, SendHorizontal, X } from "lucide-react";

import { useRequestLinkProps } from "@/app/overlayState";
import { paths } from "@/app/routes";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PortalSheetContent } from "@/components/PortalSheetContent";
import { Button } from "@/components/ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { he, tv } from "@/i18n/he";
import { useDepartmentMembers } from "@/features/auth/useDepartmentMembers";
import { useDestinations } from "@/features/fleet/hooks";
import { useGuardedChildrenQuery } from "@/features/member/hooks";
import { useWeeks } from "@/features/siddur/hooks";
import { useDepartmentSettings } from "@/features/sadran/hooks";
import { cn } from "@/lib/utils";

import { withAssumedReturn, type TravelLookup } from "../assumedReturn";
import { AskTurnError, finishAskConversation, markAskTurn, sendAskTurn, type AskOutcome } from "../api";
import { buildDraftCard, rideChoices, rideLabel, type CardQuestion } from "../draftCard";
import { weekStartOfDay } from "../draftToForm";
import { useAckAskDisclaimerMutation, useAskAccess } from "../hooks";
import { matchDraftPeople, personQuestion, renamePerson, type AskDirectoryPerson } from "../personMatch";
import { dayPublished } from "../siddurQuestion";
import type { AskDraft, AskFormHandoff, AskPersonRef, AskTurnResult } from "../types";

/** The flexibility question's chips → the draft's flexibility (both legs). */
const FLEX_CHIPS: { key: keyof typeof he.ask.flexChips; flex: NonNullable<AskDraft["flex"]> }[] = [
  { key: "none", flex: { leg: "both", early_minutes: 0, late_minutes: 0, all_day: false } },
  { key: "half", flex: { leg: "both", early_minutes: 30, late_minutes: 30, all_day: false } },
  { key: "hour", flex: { leg: "both", early_minutes: 60, late_minutes: 60, all_day: false } },
  { key: "twoHours", flex: { leg: "both", early_minutes: 120, late_minutes: 120, all_day: false } },
  { key: "allDay", flex: { leg: "both", early_minutes: null, late_minutes: null, all_day: true } },
];

/** The card an answer shows (the estimated return applied), with or without the flexibility question. */
function answerCard(entry: Extract<Entry, { kind: "answer" }>, travel: TravelLookup, askFlex: boolean) {
  const shown = withAssumedReturn(entry.result.draft, travel);
  const shownPrevious = entry.previous ? withAssumedReturn(entry.previous, travel) : null;
  const card = buildDraftCard(shown.draft, shownPrevious?.draft ?? null, entry.result.rides,
    { draft: shown.assumed, previous: shownPrevious?.assumed }, { askFlex });
  return { shown, card };
}
import { AskDraftCardView } from "./AskDraftCardView";
import { AskFindView } from "./AskFindView";
import { AskRideInfoView } from "./AskRideInfoView";
import { AskSiddurView } from "./AskSiddurView";

type Entry =
  | { kind: "user"; text: string }
  | { kind: "answer"; result: AskTurnResult; previous: AskDraft | null }
  | { kind: "failed" };

export function AskChatSheet({ open, minimized = false, onMinimize, onRestore, onOpenChange, departmentId, fallbackWeekStart, onForm }: {
  open: boolean;
  /** Shrunk to the pill after a ride was opened from an answer; the conversation is kept. */
  minimized?: boolean;
  onMinimize: () => void;
  onRestore: () => void;
  onOpenChange: (open: boolean) => void;
  departmentId: string;
  /** The week "+" would open the form on, for a draft with no day yet. */
  fallbackWeekStart: string | undefined;
  /** "מילוי טופס" after a failure: the regular form, as "+" would open it. */
  onForm: () => void;
}) {
  const navigate = useNavigate();
  const linkProps = useRequestLinkProps();
  const access = useAskAccess();
  const ack = useAckAskDisclaimerMutation();
  const destinations = useDestinations(departmentId);
  const settings = useDepartmentSettings(departmentId);
  const weeks = useWeeks(departmentId);
  const members = useDepartmentMembers(departmentId);
  const children = useGuardedChildrenQuery();
  // "איזה/איזו דנה?" (owner 2026-12-05): names are matched here against the whole department, never sent to the model
  const directory: AskDirectoryPerson[] = [
    ...(children.data ?? []).map((c) => ({ id: c.id, name: c.name, kind: "child" as const })),
    ...(members.data ?? []).map((m) => ({ id: m.id, name: m.name, kind: "member" as const })),
  ];
  const travel: TravelLookup = (name) => destinations.data?.find((d) => d.name === name)?.travel_minutes ?? null;
  const [entries, setEntries] = useState<Entry[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AskDraft | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [thumbs, setThumbs] = useState<Set<string>>(new Set());
  /** People matched or picked in this conversation (full name → person), and the names the member picked. */
  const [known, setKnown] = useState<Record<string, AskPersonRef>>({});
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const endedRef = useRef(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [entries, minimized]);

  const needsDisclaimer = open && !!access.data && !access.data.disclaimerAckAt;

  function end(outcome: AskOutcome) {
    if (conversationId && !endedRef.current) {
      endedRef.current = true;
      void finishAskConversation(conversationId, outcome).catch(() => {});
    }
  }
  function close(outcome: AskOutcome = "closed") {
    end(outcome);
    onOpenChange(false);
  }

  async function send(message: string, override?: AskDraft | null) {
    const trimmed = message.trim();
    if (!trimmed || sending) return;
    setEntries((list) => [...list, { kind: "user", text: trimmed }]);
    setText("");
    setSending(true);
    // a typed answer to the flexibility question: the model is told what was asked
    const previous = override ?? (flexAskedAt >= 0 && flexAskedAt === lastAnswerIndex && draft ? { ...draft, ask: "what_flex" as const } : draft);
    try {
      const answer = await sendAskTurn({ departmentId, message: trimmed, conversationId, draft: previous });
      const typed = [...entries.flatMap((e) => (e.kind === "user" ? [e.text] : [])), trimmed];
      const matched = matchDraftPeople({ draft: answer.draft, people: { ...answer.people, ...known }, directory, typed, chosen });
      const result: AskTurnResult = { ...answer, draft: matched.draft, people: matched.people };
      setKnown((map) => ({ ...map, ...Object.fromEntries(Object.entries(matched.people).filter((e): e is [string, AskPersonRef] => !!e[1])) }));
      setConversationId(result.conversation_id);
      setDraft(result.draft);
      setEntries((list) => [...list, { kind: "answer", result, previous }]);
      // A cancel aimed at one ride goes straight to that request's own cancel confirmation.
      if (result.draft.intent === "cancel_request" && result.draft.target_ride) openCancel(result, result.draft.target_ride);
    } catch (error) {
      if (error instanceof AskTurnError && error.conversationId) setConversationId(error.conversationId);
      setEntries((list) => [...list, { kind: "failed" }]);
    } finally {
      setSending(false);
    }
  }

  function handoff(result: AskTurnResult, current: AskDraft, summary: string): AskFormHandoff {
    return { conversationId: result.conversation_id, draft: current, people: result.people, summary };
  }
  /** `send` (REQ item 258 g, the department's `ask_direct_send`): the form opens filled in and sends at once. */
  function toForm(result: AskTurnResult, current: AskDraft, summary: string, send = false) {
    endedRef.current = true;
    void finishAskConversation(result.conversation_id, "to_form").catch(() => {});
    const state = { ...linkProps.state, ask: { ...handoff(result, current, summary), ...(send ? { send: true } : {}) } };
    if (current.intent === "edit_request" && current.target_ride) {
      const requestId = result.refs[current.target_ride];
      if (requestId) navigate(paths.requests.edit(requestId), { state, replace: linkProps.replace });
    } else {
      const week = current.date ? weekStartOfDay(current.date) : fallbackWeekStart;
      navigate(paths.requests.new({ week }), { state, replace: linkProps.replace });
    }
    onOpenChange(false);
  }
  function openCancel(result: AskTurnResult, ref: string) {
    const requestId = result.refs[ref];
    if (!requestId) return;
    endedRef.current = true;
    void finishAskConversation(result.conversation_id, "to_form").catch(() => {});
    navigate(paths.my(requestId, { cancel: true }));
    onOpenChange(false);
  }

  /** Find a ride → "+ נוסע/ת", a siddur question → "פתיחה": that ride on the siddur (its week, day, sheet open); the
   *  chat shrinks to the pill. */
  function openRide(rideId: string, week: string, day: string) {
    navigate(paths.siddur({ dept: departmentId, week, rideId, day }));
    onMinimize();
  }

  /** A question about my ride → "פתיחה": /my on that ride's week with its details open; the chat shrinks to the pill. */
  function openMyRide(requestId: string, day: string) {
    navigate(paths.my(requestId, { open: true, week: weekStartOfDay(day) }));
    onMinimize();
  }

  // "כמה גמיש/ה בשעות?" (owner 2026-11-20 / 2026-12-05): once per conversation, on the first card of a new request for
  // a day not published yet (it waits for the Sadran / the solver) that has nothing else to ask and no flexibility yet.
  const flexAskedAt = (() => {
    if (!weeks.data) return -1;
    return entries.findIndex((entry) => {
      if (entry.kind !== "answer") return false;
      const { date, intent } = entry.result.draft;
      if (intent !== "new_request" || !date || dayPublished(weeks.data, weekStartOfDay(date), date)) return false;
      return answerCard(entry, travel, true).card?.question === "what_flex";
    });
  })();
  const lastAnswerIndex = entries.map((e) => e.kind).lastIndexOf("answer");
  const latest = entries[lastAnswerIndex];
  const placeholder = entries.length === 0 || latest?.kind !== "answer" ? he.ask.placeholderEmpty
    : flexAskedAt === lastAnswerIndex ? he.ask.placeholderFlex
    : latest.result.draft.intent === "find_ride" || latest.result.draft.intent === "ride_info" || latest.result.draft.intent === "siddur_question" ? he.ask.placeholderFind : he.ask.placeholderCard;

  const lastMessage = [...entries].reverse().find((e): e is Extract<Entry, { kind: "user" }> => e.kind === "user")?.text ?? he.ask.chatTitle;

  return (
    <>
      {open && minimized ? (
        // Above the content and the "+" button (on a phone, stacked over it), below any sheet (a ride opened from the chat stays on top until closed).
        <div className="fixed bottom-[calc(8.5rem+env(safe-area-inset-bottom))] start-4 z-40 flex max-w-[55vw] items-center rounded-full border bg-background shadow-lg md:bottom-6 md:start-1/2 md:max-w-sm md:-translate-x-1/2 md:rtl:translate-x-1/2"
          data-testid="ask-chat-pill">
          <button type="button" onClick={onRestore} title={he.ask.chatTitle} aria-label={`${he.ask.chatTitle}: ${lastMessage}`}
            className="flex min-w-0 items-center gap-2 py-2 pe-1 ps-3 text-sm" data-testid="ask-chat-restore">
            <MessageCircle className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate" dir="auto">{lastMessage}</span>
          </button>
          <button type="button" onClick={() => close("closed")} aria-label={he.ask.close} title={he.ask.close}
            className="shrink-0 rounded-full p-2 text-muted-foreground hover:text-foreground" data-testid="ask-chat-pill-close">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <Sheet open={open && !minimized && !needsDisclaimer} onOpenChange={(next) => { if (!next) close("closed"); }}>
        <PortalSheetContent side="bottom" className="flex h-[92dvh] flex-col gap-0 p-0" data-testid="ask-chat-sheet">
          <SheetHeader className="border-b px-4 py-3">
            <SheetTitle>{he.ask.chatTitle}</SheetTitle>
            <SheetDescription className="sr-only">{he.ask.footer}</SheetDescription>
          </SheetHeader>
          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3" data-testid="ask-messages">
            {entries.length === 0 ? (
              <div className="flex flex-wrap gap-2">
                {he.ask.examples.map((example) => (
                  <Button key={example} type="button" size="sm" variant="outline" className="h-auto whitespace-normal py-1.5 text-start"
                    onClick={() => void send(example)}>{example}</Button>
                ))}
              </div>
            ) : null}
            {entries.map((entry, index) => {
              if (entry.kind === "user") {
                return <p key={index} className="ms-auto w-fit max-w-[85%] rounded-2xl bg-primary px-3 py-2 text-sm text-primary-foreground" data-testid="ask-user-message">{entry.text}</p>;
              }
              if (entry.kind === "failed") {
                return (
                  <div key={index} className="space-y-2 rounded-lg border p-3 text-sm" data-testid="ask-failed">
                    <p>{he.ask.failed}</p>
                    {index === entries.length - 1 ? <Button type="button" size="sm" onClick={() => { close("closed"); onForm(); }}>{he.ask.fillForm}</Button> : null}
                  </div>
                );
              }
              return (
                <AnswerView key={index} entry={entry} active={index === lastAnswerIndex && !sending} travel={travel} departmentId={departmentId}
                  askFlex={index === flexAskedAt}
                  directory={directory}
                  onChoosePerson={(asked, person) => {
                    const ref: AskPersonRef = { id: person.id, kind: person.kind };
                    setKnown((map) => ({ ...map, [person.name]: ref }));
                    setChosen((set) => new Set(set).add(person.name));
                    const next = renamePerson(entry.result.draft, asked, person.name);
                    setDraft(next);
                    setEntries((list) => list.map((e, i) => (i === index && e.kind === "answer"
                      ? { ...e, result: { ...e.result, draft: next, people: { ...e.result.people, [person.name]: ref } } } : e)));
                  }}
                  onOpenRide={openRide}
                  onOpenMyRide={openMyRide}
                  thumbsDown={!!entry.result.turn_id && thumbs.has(entry.result.turn_id)}
                  onThumbsDown={() => {
                    const turnId = entry.result.turn_id;
                    if (!turnId) return;
                    setThumbs((set) => new Set(set).add(turnId));
                    void markAskTurn(turnId, true).catch(() => {});
                  }}
                  onSend={(message, override) => void send(message, override)}
                  onLocalChange={(next) => {
                    setDraft(next);
                    setEntries((list) => list.map((e, i) => (i === index && e.kind === "answer" ? { ...e, previous: e.result.draft, result: { ...e.result, draft: next } } : e)));
                  }}
                  directSend={!!settings.data?.ask_direct_send}
                  onToForm={(summary, shown, send) => toForm(entry.result, shown, summary, send)}
                  onCancelRide={(ref) => openCancel(entry.result, ref)}
                  onDiscard={() => close("cancelled")}
                />
              );
            })}
            {sending ? <p className="w-fit animate-pulse rounded-2xl bg-muted px-3 py-2 text-sm text-muted-foreground" aria-live="polite">…</p> : null}
          </div>
          <form className="flex items-end gap-2 border-t px-4 pt-3" onSubmit={(event) => { event.preventDefault(); void send(text); }}>
            <Textarea value={text} onChange={(event) => setText(event.target.value)} placeholder={placeholder} maxLength={1000} rows={2}
              className="min-h-0 flex-1 resize-none" data-testid="ask-input"
              onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(text); } }} />
            <Button type="submit" size="icon" disabled={sending || !text.trim()} aria-label={he.ask.send} data-testid="ask-send">
              <SendHorizontal className="size-4 rtl:rotate-180" />
            </Button>
          </form>
          <p className="px-4 pb-3 pt-1 text-xs text-muted-foreground">{he.ask.footer}</p>
        </PortalSheetContent>
      </Sheet>
      <ConfirmDialog
        open={needsDisclaimer}
        onOpenChange={(next) => { if (!next) onOpenChange(false); }}
        title={he.ask.disclaimerTitle}
        confirmLabel={he.ask.disclaimerOk}
        loading={ack.isPending}
        onConfirm={() => ack.mutate()}
      >
        <ul className="space-y-2 text-sm" data-testid="ask-disclaimer">
          {he.ask.disclaimerLines.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </ConfirmDialog>
    </>
  );
}

function AnswerView({ entry, active, askFlex, directory, onChoosePerson, travel, departmentId, thumbsDown, onThumbsDown, onSend, onLocalChange, directSend, onToForm, onOpenRide, onOpenMyRide, onCancelRide, onDiscard }: {
  entry: Extract<Entry, { kind: "answer" }>;
  active: boolean;
  /** Ask "כמה גמיש/ה בשעות?" on this card (the sheet's once-per-conversation rule). */
  askFlex: boolean;
  /** The department's members and the member's children, for "איזה/איזו דנה?". */
  directory: readonly AskDirectoryPerson[];
  onChoosePerson: (asked: string, person: AskDirectoryPerson) => void;
  travel: TravelLookup;
  departmentId: string;
  onOpenRide: (rideId: string, weekStart: string, day: string) => void;
  onOpenMyRide: (requestId: string, day: string) => void;
  thumbsDown: boolean;
  onThumbsDown: () => void;
  onSend: (message: string, override?: AskDraft) => void;
  onLocalChange: (draft: AskDraft) => void;
  /** `shown`: the draft as the card shows it (with the estimated return), handed to the form. */
  /** The department sends straight from the card (`ask_direct_send`): "שליחה" first, "פתיחה בטופס" second. */
  directSend: boolean;
  onToForm: (summary: string, shown: AskDraft, send?: boolean) => void;
  onCancelRide: (ref: string) => void;
  onDiscard: () => void;
}) {
  const { draft, rides } = entry.result;
  const { shown, card } = answerCard(entry, travel, askFlex);
  const choices = rideChoices(draft, rides);
  const who = personQuestion(draft, entry.result.people, directory);
  const question: CardQuestion | null = card?.question ?? (choices.length ? "which_ride" : null);
  const thumbs = entry.result.turn_id ? (
    <button type="button" onClick={onThumbsDown} disabled={thumbsDown || !active}
      className={cn("text-xs text-muted-foreground underline-offset-2 hover:underline", thumbsDown && "font-semibold no-underline")}
      data-testid="ask-thumbs-down">{he.ask.thumbsDown}</button>
  ) : null;

  if (draft.intent === "ride_info") {
    return <AskRideInfoView draft={draft} rides={rides} refs={entry.result.refs} footer={thumbs} onOpen={onOpenMyRide} />;
  }

  if (draft.intent === "siddur_question") {
    return <AskSiddurView draft={draft} departmentId={departmentId} footer={thumbs} onOpenRide={onOpenRide} />;
  }

  if (draft.intent === "find_ride" && draft.date) {
    return (
      <AskFindView draft={draft} departmentId={departmentId} travel={travel} active={active} footer={thumbs} onOpenRide={onOpenRide}
        onRequest={(next) => {
          const filled = withAssumedReturn(next, travel);
          onToForm(buildDraftCard(filled.draft, null, rides, { draft: filled.assumed })?.summary ?? "", filled.draft);
        }} />
    );
  }

  if (!card && !choices.length) {
    return (
      <div className="space-y-2 rounded-lg border p-3 text-sm" data-testid="ask-not-understood">
        <p>{he.ask.notUnderstood}</p>
        <div className="flex flex-wrap gap-2">
          {he.ask.examples.map((example) => (
            <Button key={example} type="button" size="sm" variant="outline" disabled={!active} className="h-auto whitespace-normal py-1.5 text-start"
              onClick={() => onSend(example)}>{example}</Button>
          ))}
        </div>
        {thumbs}
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="ask-answer">
      {card ? <AskDraftCardView card={card} updated={card.rows.some((r) => r.changed)} /> : null}
      {who ? (
        <>
          <p className="text-sm font-medium" data-testid="ask-question">{tv("ask.whichPerson", { name: who.asked })}</p>
          {active ? (
            <div className="flex flex-wrap gap-2" data-testid="ask-person-chips">
              {who.candidates.map((person) => (
                <Button key={person.id} type="button" size="sm" variant="outline" onClick={() => onChoosePerson(who.asked, person)}>
                  <span dir="auto">{person.name}</span>
                </Button>
              ))}
            </div>
          ) : null}
        </>
      ) : question ? <p className="text-sm font-medium" data-testid="ask-question">{he.ask.question[question]}</p> : null}
      {active && !who && question === "which_ride" ? (
        <div className="flex flex-wrap gap-2">
          {choices.map((ride) => (
            <Button key={ride.ref} type="button" size="sm" variant="outline" data-testid="ask-ride-chip"
              onClick={() => {
                if (draft.intent === "cancel_request") onCancelRide(ride.ref);
                else onSend(rideLabel(ride), { ...draft, target_ride: ride.ref, ride_choices: [], ask: null });
              }}>
              <span dir="auto">{rideLabel(ride)}</span>
            </Button>
          ))}
        </div>
      ) : null}
      {active && !who && question === "what_flex" ? (
        <div className="flex flex-wrap gap-2" data-testid="ask-flex-chips">
          {FLEX_CHIPS.map(({ key, flex }) => (
            <Button key={key} type="button" size="sm" variant="outline" onClick={() => onLocalChange({ ...draft, flex })}>{he.ask.flexChips[key]}</Button>
          ))}
        </div>
      ) : null}
      {active && shown.assumed && (!question || question === "what_flex") ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => onLocalChange({ ...draft, trip_type: "one_way", return_time: null })}>{he.ask.oneWayOnly}</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => onLocalChange({ ...draft, trip_type: "drop_off", return_time: null })}>{he.ask.dropOffOnly}</Button>
        </div>
      ) : null}
      {active && card ? (
        <div className="flex flex-wrap items-center gap-2">
          {directSend ? (
            <>
              <Button type="button" size="sm" variant={card.complete && !who ? "default" : "outline"} onClick={() => onToForm(card.summary, shown.draft, true)} data-testid="ask-send-direct">
                {card.kind === "edit" ? he.ask.saveDirect : he.ask.sendDirect}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => onToForm(card.summary, shown.draft)} data-testid="ask-to-form">
                {he.ask.openInForm}
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" variant={card.complete && !who ? "default" : "outline"} onClick={() => onToForm(card.summary, shown.draft)} data-testid="ask-to-form">
              {card.kind === "edit" ? he.ask.toEditForm : he.ask.toForm}
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={onDiscard} data-testid="ask-discard">{he.ask.cancel}</Button>
          <span className="ms-auto">{thumbs}</span>
        </div>
      ) : thumbs}
    </div>
  );
}
