// REQ item 258 (AI1, owner 2026-11-20 / 2026-12-05): one chat for the whole app shell, so it outlives the page it was
// opened from. A ride opened from an answer moves the siddur (or /my) to it and the chat shrinks to a pill at the bottom
// (`AskChatSheet` `minimized`); tapping the pill brings it back, its ✕ ends the conversation. "+" → "לכתוב במילים" or the
// chat button while a conversation is kept brings that conversation back instead of starting another.
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { useRequestLinkProps } from "@/app/overlayState";
import { useActiveDepartment } from "@/features/auth/useActiveDepartment";

import { AskChatContext, type AskChatOpenOptions } from "../askChatContext";
import { AskChatSheet } from "./AskChatSheet";

interface AskChatState {
  session: number;
  options: AskChatOpenOptions;
  minimized: boolean;
}

export function AskChatProvider({ children }: { children: ReactNode }) {
  const active = useActiveDepartment();
  const navigate = useNavigate();
  const linkProps = useRequestLinkProps();
  const [state, setState] = useState<AskChatState | null>(null);

  const open = useCallback((options: AskChatOpenOptions) => {
    setState((current) => (current ? { ...current, minimized: false } : { session: Date.now(), options, minimized: false }));
  }, []);
  const value = useMemo(() => ({ open }), [open]);

  return (
    <AskChatContext.Provider value={value}>
      {children}
      {state && active.departmentId ? (
        <AskChatSheet key={state.session} open departmentId={active.departmentId}
          fallbackWeekStart={state.options.fallbackWeekStart} minimized={state.minimized}
          onMinimize={() => setState((current) => (current ? { ...current, minimized: true } : current))}
          onRestore={() => setState((current) => (current ? { ...current, minimized: false } : current))}
          onOpenChange={(next) => { if (!next) setState(null); }}
          onForm={() => navigate(state.options.formTo, linkProps)} />
      ) : null}
    </AskChatContext.Provider>
  );
}
