import type { FieldErrors } from "react-hook-form";

import type { RequestFormValues } from "../../schema";

/** First message among an array field's per-item errors (and its own). */
function firstMessage(errors: unknown): string | undefined {
  if (!errors || typeof errors !== "object") return undefined;
  const list: unknown[] = Array.isArray(errors) ? errors : [errors];
  for (const item of list) {
    const message = (item as { message?: unknown } | undefined)?.message;
    if (typeof message === "string") return message;
  }
  return undefined;
}

/** The message of the first refused stop, either leg (errors sit on the list's items, not on the list). */
export function stopsError(errors: FieldErrors<RequestFormValues>): string | undefined {
  return firstMessage(errors.outStops) ?? firstMessage(errors.returnStops);
}
