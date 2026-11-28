import { describe, expect, it } from "vitest";

import { limitedFetch } from "./callLimit";

const DB = "http://x/rest/v1/rpc/week_parts";

function harness(limit = 2) {
  let open = 0;
  let peak = 0;
  const started: string[] = [];
  const finishers: Array<() => void> = [];
  const inner = ((input: RequestInfo | URL) => {
    open += 1;
    peak = Math.max(peak, open);
    started.push(String(input));
    return new Promise<Response>((resolve) => finishers.push(() => { open -= 1; resolve(new Response("{}")); }));
  }) as typeof fetch;
  const finishFirst = async () => { finishers.shift()?.(); await new Promise((r) => setTimeout(r, 0)); };
  return { fetch: limitedFetch(inner, limit), started, peak: () => peak, finishFirst };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("limitedFetch (SW1)", () => {
  it("keeps at most `limit` database calls open and starts the rest in arrival order", async () => {
    const h = harness(2);
    const calls = ["a", "b", "c", "d"].map((n) => h.fetch(`${DB}?${n}`));
    await tick();
    expect(h.started).toEqual([`${DB}?a`, `${DB}?b`]);
    await h.finishFirst();
    // a newcomer arriving now waits behind c and d
    const late = h.fetch(`${DB}?e`);
    await tick();
    expect(h.started).toEqual([`${DB}?a`, `${DB}?b`, `${DB}?c`]);
    for (let i = 0; i < 4; i += 1) await h.finishFirst();
    await Promise.all([...calls, late]);
    expect(h.started.map((u) => u.slice(-1))).toEqual(["a", "b", "c", "d", "e"]);
    expect(h.peak()).toBe(2);
  });

  it("never holds sign-in or edge-function calls", async () => {
    const h = harness(1);
    void h.fetch(DB);
    void h.fetch("http://x/auth/v1/token?grant_type=refresh_token");
    void h.fetch("http://x/functions/v1/ask");
    await tick();
    expect(h.started).toHaveLength(3);
  });

  it("drops a waiting call whose signal aborts, without sending it", async () => {
    const h = harness(1);
    void h.fetch(`${DB}?a`);
    const controller = new AbortController();
    const waiting = h.fetch(`${DB}?b`, { signal: controller.signal });
    controller.abort();
    await expect(waiting).rejects.toBeDefined();
    await h.finishFirst();
    expect(h.started).toEqual([`${DB}?a`]);
    const next = h.fetch(`${DB}?c`);
    await tick();
    expect(h.started).toEqual([`${DB}?a`, `${DB}?c`]);
    await h.finishFirst();
    await next;
  });
});
