import { useCallback, useEffect, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { he } from "@/i18n/he";
import {
  registerReservationAsker,
  type ReservationAnswer,
  type ReservationPrompt,
} from "@/lib/reservationQuestion";

/**
 * DB3-R (REQ item 285): the one "the car is reserved at this time" question of the app - keep it under the ride,
 * shorten it, remove it, or (when people are on it) take them along. Mounted once in `main.tsx`; `rpc()` asks it.
 */
export function ReservationQuestionHost() {
  const [prompt, setPrompt] = useState<ReservationPrompt | null>(null);
  const open = useRef<((answer: ReservationAnswer | null) => void) | null>(null);
  const ask = useCallback((next: ReservationPrompt) => new Promise<ReservationAnswer | null>((done) => {
    // a second question while one is open: the first one is answered "back" (never left hanging)
    open.current?.(null);
    open.current = done;
    setPrompt(next);
  }), []);
  useEffect(() => {
    registerReservationAsker(ask);
    return () => registerReservationAsker(null);
  }, [ask]);
  const settle = (answer: ReservationAnswer | null) => {
    const done = open.current;
    open.current = null;
    setPrompt(null);
    done?.(answer);
  };
  if (!prompt) return null;
  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => { if (!next) settle(null); }}
      title={prompt.title}
      description={prompt.told ? <>{prompt.body}<br />{prompt.told}</> : prompt.body}
      hideConfirm
      cancelLabel={he.reservationQuestion.back}
      onConfirm={() => undefined}
    >
      <div className="flex flex-col gap-2 pt-2" data-testid="reservation-question-choices">
        {prompt.choices.map((choice) => (
          <Button
            key={choice.answer}
            type="button"
            variant={choice.destructive ? "destructive" : choice === prompt.choices[0] ? "default" : "outline"}
            className="h-auto w-full whitespace-normal py-2 text-start"
            onClick={() => settle(choice.answer)}
          >
            {choice.label}
          </Button>
        ))}
      </div>
    </ConfirmDialog>
  );
}
