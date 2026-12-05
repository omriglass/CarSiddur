// REQ item 258 (c), UX_FLOWS §3.4b: the draft card's rows and the app's question, built by the app from the checked
// draft (never the model's prose). Pure; Hebrew from `he.ask.*`.
import { flexAmountLabel, flexBriefText } from "@/features/requests/flexText";
import { flexBrief } from "@/features/requests/components/requestForm/sentence/sentenceModel";
import { windowHoursLabel } from "@/features/requests/timeWindow";
import { TRIP_TYPE_LABEL } from "@/features/waitlist/waitingLabels";
import type { FlexValue } from "@/components/flexibilityValues";
import { he, tv } from "@/i18n/he";
import { formatDayDate } from "@/lib/dayLabels";

import type { AskDraft, AskQuestion, AskRide } from "./types";

export type CardQuestion = AskQuestion;

export interface CardRow {
  key: "ride" | "when" | "where" | "time" | "back" | "who" | "stops" | "needs" | "flex";
  label: string;
  /** null = a required detail still missing ("? חסר"). */
  value: string | null;
  /** The value before this change (edit card: the ride as it is). */
  old?: string;
  /** Changed by the last turn (highlighted). */
  changed: boolean;
}

const dayLabel = (date: string) => formatDayDate(`${date}T12:00:00+02:00`);
const placeName = (p: { text: string; list_name: string | null } | null | undefined) => (p ? p.list_name ?? p.text : null);
const join = (names: readonly string[]) => names.join(", ");

function whoValue(draft: AskDraft): string | null {
  const names = [...(draft.people ?? [])];
  if (draft.extra_adults && draft.extra_adults > 0) names.push(`+${draft.extra_adults}`);
  return names.length ? join([he.requestSentence.me, ...names]) : null;
}
function stopsValue(stops: AskDraft["stops"]): string | null {
  if (!stops?.length) return null;
  return join(stops.map((s) => (s.list_name ? s.list_name : `${s.text} ${he.ask.unlistedStop}`)));
}
function needsValue(needs: AskDraft["needs"]): string | null {
  if (!needs?.length) return null;
  return join(needs.map((n) => (n === "large_trunk" ? he.request.luggageChip : he.request.towChip)));
}
function timeValue(draft: AskDraft): string | null {
  if (!draft.time) return null;
  return draft.time_mode === "arrive_by" ? tv("ask.arriveBy", { time: draft.time }) : tv("ask.depart", { time: draft.time });
}
/** "4 שעות בין 09:00 ל־13:00" (the form's own words); without hours "בין 09:00 ל־13:00". */
function windowValue(window: NonNullable<AskDraft["window"]>): string {
  const span = `${he.requestSentence.window.between} ${window.start} ${he.requestSentence.window.forPrefix}${window.end}`;
  return window.hours ? `${windowHoursLabel(window.hours)} ${span}` : span;
}
/** The "גמישות" row: "±שעה", "½ ש׳ מוקדם / שעה מאוחר", "כל היום", "בלי גמישות"; one leg: "ביציאה ±½ ש׳". */
export function flexValue(flex: AskDraft["flex"]): string | null {
  if (!flex) return null;
  const snap = (m: number | null): FlexValue => ([0, 15, 30, 60, 120].includes(m ?? 0) ? (m ?? 0) : 120) as FlexValue;
  const text = flex.all_day ? flexAmountLabel("any") : flexBriefText(flexBrief(snap(flex.early_minutes), snap(flex.late_minutes))) || he.ask.flexNone;
  if (flex.leg === "out") return tv("ask.flexOut", { flex: text });
  if (flex.leg === "return") return tv("ask.flexReturn", { flex: text });
  return text;
}
function hasReturnLeg(draft: AskDraft): boolean {
  return !draft.trip_type || draft.trip_type === "round_trip";
}

function newRows(draft: AskDraft, assumedBack: boolean): Omit<CardRow, "changed">[] {
  const where = placeName(draft.destination);
  const origin = placeName(draft.origin);
  const rows: Omit<CardRow, "changed">[] = [
    { key: "when", label: he.ask.row.when, value: draft.date ? dayLabel(draft.date) : null },
    {
      key: "where", label: he.ask.row.where,
      value: where ? [origin ? `${origin} → ${where}` : where, draft.trip_type ? TRIP_TYPE_LABEL[draft.trip_type] : null].filter(Boolean).join(" · ") : null,
    },
    { key: "time", label: he.ask.row.time, value: draft.window ? windowValue(draft.window) : timeValue(draft) },
  ];
  if (!draft.window && (hasReturnLeg(draft) || draft.return_time)) {
    const back = draft.return_time && assumedBack ? tv("ask.backAssumed", { time: draft.return_time }) : draft.return_time ?? null;
    rows.push({ key: "back", label: he.ask.row.back, value: back });
  }
  const who = whoValue(draft);
  if (who) rows.push({ key: "who", label: he.ask.row.who, value: who });
  const stops = stopsValue(draft.stops);
  if (stops) rows.push({ key: "stops", label: he.ask.row.stops, value: stops });
  const needs = needsValue(draft.needs);
  if (needs) rows.push({ key: "needs", label: he.ask.row.needs, value: needs });
  const flex = flexValue(draft.flex);
  if (flex) rows.push({ key: "flex", label: he.ask.row.flex, value: flex });
  return rows;
}

/** One "which ride?" chip / the edit card's ride line: "א׳ 22.11 · 08:00–12:00 · חיפה". */
export function rideLabel(ride: AskRide): string {
  return tv("ask.rideChip", { day: dayLabel(ride.date), hours: ride.end ? `${ride.start}–${ride.end}` : ride.start, place: ride.destination });
}

function editRows(draft: AskDraft, ride: AskRide | undefined): Omit<CardRow, "changed">[] {
  const rows: Omit<CardRow, "changed">[] = [{ key: "ride", label: he.ask.row.ride, value: ride ? rideLabel(ride) : null }];
  if (draft.window) rows.push({ key: "time", label: he.ask.row.time, value: windowValue(draft.window), old: ride?.start });
  if (draft.time) rows.push({ key: "time", label: he.ask.row.time, value: timeValue(draft), old: ride?.start });
  if (draft.return_time) rows.push({ key: "back", label: he.ask.row.back, value: draft.return_time, old: ride?.end ?? undefined });
  if (draft.trip_type && draft.trip_type !== ride?.trip_type) {
    rows.push({ key: "where", label: he.ask.row.where, value: TRIP_TYPE_LABEL[draft.trip_type], old: ride ? TRIP_TYPE_LABEL[ride.trip_type as keyof typeof TRIP_TYPE_LABEL] : undefined });
  }
  const stops = stopsValue(draft.stops);
  if (stops) rows.push({ key: "stops", label: he.ask.row.stops, value: `+ ${stops}` });
  const added = draft.people ?? [];
  const removed = draft.remove_people ?? [];
  if (added.length || removed.length) {
    rows.push({ key: "who", label: he.ask.row.who, value: [added.length ? `+ ${join(added)}` : "", removed.length ? `− ${join(removed)}` : ""].filter(Boolean).join(" ") });
  }
  const needs = needsValue(draft.needs);
  if (needs) rows.push({ key: "needs", label: he.ask.row.needs, value: `+ ${needs}` });
  const flex = flexValue(draft.flex);
  if (flex) rows.push({ key: "flex", label: he.ask.row.flex, value: flex });
  return rows;
}

export interface DraftCard {
  kind: "new" | "edit";
  rows: CardRow[];
  question: CardQuestion | null;
  /** Ready for "אישור ← לטופס": nothing required is missing and no question is open. */
  complete: boolean;
  /** The one line on top of the prefilled form. */
  summary: string;
}

/** `assumed`: the return time of `draft` / `previous` is the app's estimate (`withAssumedReturn`), shown as such.
 *  `askFlex`: the app may ask "כמה גמיש/ה בשעות?" on this card (the caller's rule: once per conversation, a new request
 *  for a day not published yet); asked only when nothing else is asked or missing and no flexibility / window is set.
 *  The question does not block "אישור ← לטופס". */
export function buildDraftCard(draft: AskDraft, previous: AskDraft | null, rides: readonly AskRide[],
  assumed: { draft?: boolean; previous?: boolean } = {}, options: { askFlex?: boolean } = {}): DraftCard | null {
  const rideOf = (ref: string | null) => rides.find((r) => r.ref === ref);
  let kind: DraftCard["kind"];
  let rows: Omit<CardRow, "changed">[];
  let prevRows: Omit<CardRow, "changed">[] = [];
  if (draft.intent === "new_request") {
    kind = "new";
    rows = newRows(draft, !!assumed.draft);
    if (previous?.intent === "new_request") prevRows = newRows(previous, !!assumed.previous);
  } else if (draft.intent === "edit_request" && draft.target_ride) {
    kind = "edit";
    rows = editRows(draft, rideOf(draft.target_ride));
    if (previous?.intent === "edit_request" && previous.target_ride === draft.target_ride) prevRows = editRows(previous, rideOf(previous.target_ride));
  } else {
    return null;
  }
  const before = new Map(prevRows.map((r) => [r.key, r.value]));
  const withChanges: CardRow[] = rows.map((r) => ({ ...r, changed: !!previous && r.value !== null && before.get(r.key) !== r.value }));

  // never "when are you back?" (owner 2026-11-20): the return is estimated instead (`withAssumedReturn`)
  const asked: CardQuestion | null = draft.ask ?? null;
  const missing = withChanges.some((r) => r.value === null && r.key !== "back");
  const flexQuestion = !asked && !missing && kind === "new" && !!options.askFlex && !draft.flex && !draft.window;
  const question: CardQuestion | null = flexQuestion ? "what_flex" : asked;
  const complete = !asked && !missing;
  const summary = withChanges.filter((r) => r.value !== null && r.key !== "ride").map((r) => r.value).join(" · ");
  return { kind, rows: withChanges, question, complete, summary };
}

/** The "which ride?" chips (the model never picks between them). */
export function rideChoices(draft: AskDraft, rides: readonly AskRide[]): AskRide[] {
  if (draft.ask !== "which_ride") return [];
  return draft.ride_choices.flatMap((ref) => rides.filter((r) => r.ref === ref));
}
