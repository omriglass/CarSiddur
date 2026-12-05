// REQ item 258 (AI1): the app shell's one chat (`components/AskChatHost.tsx`) — opened from "+" → "לכתוב במילים" and the
// chat button; a conversation kept (shrunk to the pill) is brought back instead of starting another.
import { createContext, useContext } from "react";

export interface AskChatOpenOptions {
  /** The week "+" would open the form on, for a draft with no day yet. */
  fallbackWeekStart: string | undefined;
  /** "מילוי טופס" after a failure: the regular form, as "+" would open it. */
  formTo: string;
}

export const AskChatContext = createContext<{ open: (options: AskChatOpenOptions) => void } | null>(null);

/** Opens the chat (or brings back the one kept). Inside `AskChatProvider` only (the app shell). */
export function useAskChat() {
  const context = useContext(AskChatContext);
  if (!context) throw new Error("useAskChat outside AskChatProvider");
  return context;
}
