// DB3-R (REQ item 285, owner 2026-12-04): a שמירת זמן in the way of a ride is a question, not a refusal. The server
// refuses with `ride_over_reservation` (the reservation, its people, what would stay of it) or, for a new empty one
// over rides, `reservation_over_rides`; `rpc()` asks here and calls again with the answer in `x-reservation-answers`,
// and the server applies it together with the write. One question for the board, the siddur, member edits and
// multi-day rides alike (it extends the board's SB5 question, REQ item 269).
import { he, tv } from "@/i18n/he";
import { formatDayDate } from "@/lib/dayLabels";
import { dateKey, formatTime } from "@/lib/time";

import type { AppError } from "./rpc";

export type ReservationAnswer = "keep" | "shorten" | "remove" | "join";
/** `{"<reservation id>": answer, "rides": "keep"}` - what the server reads from the header. */
export type ReservationAnswers = Record<string, ReservationAnswer>;

export interface ReservationDetail {
  reservation_id: string;
  starts_at: string;
  ends_at: string;
  notes?: string | null;
  can_keep?: boolean;
  names?: string[];
  before?: [string, string] | null;
  after?: [string, string] | null;
}

interface OverRidesDetail {
  rides: { ride_id: string; name?: string; starts_at: string; ends_at: string }[];
}

export interface ReservationChoice {
  answer: ReservationAnswer;
  label: string;
  destructive?: boolean;
}

export interface ReservationPrompt {
  /** The header key the answer goes under: the reservation's id, or "rides". */
  key: string;
  title: string;
  body: string;
  /** "<names> יקבלו הודעה." when a choice tells someone. */
  told: string | null;
  choices: ReservationChoice[];
}

function parse<T>(error: AppError): T | null {
  if (!error.detail?.startsWith("{")) return null;
  try {
    return JSON.parse(error.detail) as T;
  } catch {
    return null;
  }
}

export function isReservationQuestion(error: AppError): boolean {
  return (error.code === "ride_over_reservation" || error.code === "reservation_over_rides") && reservationPrompt(error) !== null;
}

function andList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return tv("reservationQuestion.andList", { init: items.slice(0, -1).join(", "), last: items[items.length - 1]! });
}

/** One left-to-right piece, so RTL text keeps the order; a span over several days names its days. */
export function hoursText(from: string, to: string): string {
  const start = formatTime(new Date(from));
  const end = formatTime(new Date(to));
  return dateKey(new Date(from)) === dateKey(new Date(to))
    ? `⁦${start}–${end}⁩`
    : `⁦${formatDayDate(from)} ${start} – ${formatDayDate(to)} ${end}⁩`;
}

/** The question for a refusal, or null when it is not one (or carries no detail). */
export function reservationPrompt(error: AppError): ReservationPrompt | null {
  if (error.code === "reservation_over_rides") {
    const d = parse<OverRidesDetail>(error);
    if (!d || !Array.isArray(d.rides) || d.rides.length === 0) return null;
    const rides = andList(d.rides.map((r) => `${r.name ? `${r.name} ` : ""}${hoursText(r.starts_at, r.ends_at)}`));
    return {
      key: "rides",
      title: he.reservationQuestion.overRidesTitle,
      body: tv("reservationQuestion.overRidesBody", { rides }),
      told: null,
      choices: [{ answer: "keep", label: he.reservationQuestion.overRidesConfirm }],
    };
  }
  if (error.code !== "ride_over_reservation") return null;
  const d = parse<ReservationDetail>(error);
  return d ? reservationDetailPrompt(d) : null;
}

/** The same question from a reservation the screen already has (the board's drop outside a request's hours). */
export function reservationDetailPrompt(d: ReservationDetail): ReservationPrompt | null {
  if (!d.reservation_id || !d.starts_at || !d.ends_at) return null;
  const names = (d.names ?? []).filter((n) => n.trim() !== "");
  const named = names.length > 0;
  const who = andList(names);
  const hours = hoursText(d.starts_at, d.ends_at);
  const note = d.notes?.trim();
  const body = named
    ? tv(note ? "reservationQuestion.bodyNamedNoted" : "reservationQuestion.bodyNamedTimed", { hours, note: note ?? "" })
    : tv(note ? "reservationQuestion.bodyNoted" : "reservationQuestion.bodyTimed", { hours, note: note ?? "" });
  const left = [d.before, d.after].filter((part): part is [string, string] => Array.isArray(part)).map(([a, b]) => hoursText(a, b));
  const choices: ReservationChoice[] = [];
  if (named) choices.push({ answer: "join", label: tv("reservationQuestion.join", { names: who }) });
  else if (d.can_keep) choices.push({ answer: "keep", label: he.reservationQuestion.keep });
  if (left.length > 0) choices.push({ answer: "shorten", label: tv("reservationQuestion.shorten", { hours: andList(left) }) });
  choices.push({ answer: "remove", label: named ? he.reservationQuestion.cancelNamed : he.reservationQuestion.remove, destructive: true });
  return {
    key: d.reservation_id,
    title: named ? tv("reservationQuestion.titleNamed", { names: who }) : he.reservationQuestion.title,
    body,
    told: named ? tv("reservationQuestion.told", { names: who }) : null,
    choices,
  };
}

export type ReservationAsker = (prompt: ReservationPrompt) => Promise<ReservationAnswer | null>;
let hostAsker: ReservationAsker | null = null;

/** `ReservationQuestionHost` registers the dialog here (and clears it on unmount). */
export function registerReservationAsker(asker: ReservationAsker | null): void {
  hostAsker = asker;
}

/** The answer to send, or null ("חזרה", or no dialog mounted: never go ahead without an explicit answer). */
export async function askReservation(error: AppError): Promise<ReservationAnswers | null> {
  const prompt = reservationPrompt(error);
  if (!prompt || !hostAsker) return null;
  const answer = await hostAsker(prompt);
  return answer ? { [prompt.key]: answer } : null;
}

/** The board's drop outside a request's hours: the same question from data on screen, the answer kept for the proposal. */
export async function askReservationDetail(detail: ReservationDetail): Promise<ReservationAnswers | null> {
  const prompt = reservationDetailPrompt(detail);
  if (!prompt || !hostAsker) return null;
  const answer = await hostAsker(prompt);
  return answer ? { [prompt.key]: answer } : null;
}
