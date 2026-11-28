/**
 * SW1 (owner 2026-11-28): one page load fired 33–45 database calls, up to 20 at once (HTTP/2 lets the browser send
 * them all together), and every call in flight holds a database connection of ~15 MB on the free-tier box - a few
 * people opening pages together made it swap and everything stalled. This queue lets one tab have at most `limit`
 * database API calls (`/rest/v1/`) open at once; the rest wait in arrival order (owner: plain order, saves too).
 * Sign-in / token refresh (`/auth/v1/`) and edge functions (`/functions/v1/`) never wait. A call whose signal aborts
 * while it waits is dropped without being sent.
 */
export const DATABASE_CALL_LIMIT = 6;

export function limitedFetch(inner: typeof fetch, limit = DATABASE_CALL_LIMIT): typeof fetch {
  let open = 0;
  const waiting: Array<() => void> = [];

  // A finished call hands its slot straight to the next waiting one, so a newcomer can never slip in between.
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else open -= 1;
  };

  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("/rest/v1/")) return inner(input, init);
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    if (open < limit) open += 1;
    else {
      await new Promise<void>((resolve, reject) => {
        const go = () => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        };
        const onAbort = () => {
          const index = waiting.indexOf(go);
          if (index >= 0) waiting.splice(index, 1);
          reject(signal?.reason ?? new DOMException("The operation was aborted.", "AbortError"));
        };
        if (signal?.aborted) return onAbort();
        signal?.addEventListener("abort", onAbort, { once: true });
        waiting.push(go);
      });
    }
    try {
      return await inner(input, init);
    } finally {
      release();
    }
  };
}
