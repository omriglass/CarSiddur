// AI3 (REQ item 288 f): the `ask-fix` edge function with a fake Gemini — CI never calls Google. The model may dry-run
// a plan through `check_plan` (refs → ids, our checks first), must answer by the last round, and falls back to the
// second model when the first one fails. Every run is logged.
import { describe, expect, it, vi } from "vitest";

import { FixError, handleAskFix, type FixDependencies } from "../../supabase/functions/ask-fix/handler";
import type { PlanRawWeek } from "../../supabase/functions/_shared/askPlan";

const department = "00000000-0000-0000-0000-000000000001";
const week = "2026-12-13";
const NOW = new Date("2026-12-10T19:00:00Z");

const raw: PlanRawWeek = {
  home: "Home",
  days: ["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"].map((date) => ({ date, published: false })),
  cars: [
    { id: "car-a", name: "Skoda", private: false, features: [], base: null, seats: 5 },
    { id: "car-b", name: "Van", private: false, features: ["large_trunk"], base: null, seats: 7 },
  ],
  members: [{ id: "m-gal", name: "Gal", drives: true }, { id: "m-omri", name: "Omri", drives: true }],
  rides: [{
    id: "ride-1", car_id: "car-a", starts_at: "2026-12-15T06:00:00Z", ends_at: "2026-12-15T09:00:00Z", status: "draft", driver_id: "m-omri",
    needs_driver: false, is_chauffeur: false, auto_relocation: false, origin: "Home", destination: "Haifa", series_index: null, series_count: null,
    route: null, people: [{ person_id: "m-omri", name: "Omri", source: "driver", leg: "both", request_id: "req-1" }],
    requests: [{ request_id: "req-1", requester_id: "m-omri", role: "driver", trip_type: "round_trip", status: "assigned" }],
  }],
  waiting: [{
    id: "req-2", requester_id: "m-gal", status: "waitlisted", depart_at: "2026-12-15T06:30:00Z", return_at: "2026-12-15T09:00:00Z",
    trip_type: "round_trip", origin: "Home", destination: "Haifa",
  }],
  settings: { turnaround_minutes: 30, detour_limit_minutes: 20 },
};

const answer = { alternatives: [{ title: "t", idea: "i", steps: [{ op: "place_waiting", request: "q2", car: "c2" }] }], note: null };
const text = (body: unknown) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }] });
const call = (args: unknown) => Response.json({ candidates: [{ content: { parts: [{ functionCall: { name: "check_plan", args }, thoughtSignature: "sig" }] } }] });

function setup(overrides: Partial<FixDependencies> = {}) {
  return {
    authenticate: vi.fn().mockResolvedValue("sadran-1"),
    loadWeek: vi.fn().mockResolvedValue(raw),
    dryRun: vi.fn().mockResolvedValue({ status: "checked", steps: [{ i: 1, op: "place_waiting", ok: true }], waiting_before: 1, waiting_after: 0 }),
    logRun: vi.fn().mockResolvedValue("run-1"),
    apiKey: "key",
    model: "main",
    fallbackModel: "spare",
    fetch: vi.fn().mockImplementation(async () => text(answer)),
    now: () => NOW,
    ...overrides,
  } satisfies FixDependencies;
}
const request = (body: unknown = { department_id: department, week_start: week, problem: "Gal waits for a car" }) =>
  new Request("https://test/ask-fix", { method: "POST", headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("ask-fix", () => {
  it("answers with the model's JSON and the week it was asked about, and logs the run", async () => {
    const fetch = vi.fn().mockImplementation(async () => text(answer));
    const deps = setup({ fetch });
    const res = await handleAskFix(request(), deps);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ run_id: "run-1", answer, model: "main", checks: 0 });
    expect(body.week).toEqual(raw);
    const sent = JSON.parse((fetch.mock.calls[0]![1] as RequestInit).body as string);
    expect(sent.systemInstruction.parts[0].text).toContain("check_plan");
    expect(sent.contents[0].parts[0].text).toContain("Gal waits for a car");
    expect(sent.tools[0].functionDeclarations[0].name).toBe("check_plan");
    expect(deps.logRun).toHaveBeenCalledWith("jwt", department, week, "Gal waits for a car", expect.objectContaining({ model: "main", error: null, raw_answer: answer }));
  });

  it("runs a check_plan call as a dry run with ids, sends the result back with the model's own parts, then answers", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(call({ steps: [{ op: "place_waiting", request: "q2", car: "c2" }, { op: "place_waiting", request: "q99", car: "c1" }] }))
      .mockResolvedValueOnce(text(answer));
    const deps = setup({ fetch });
    const res = await handleAskFix(request(), deps);
    expect(res.status).toBe(200);
    expect(deps.dryRun).toHaveBeenCalledWith("jwt", department, week, [expect.objectContaining({ op: "place_waiting", request: "req-2", car: "car-b" })]);
    const second = JSON.parse((fetch.mock.calls[1]![1] as RequestInit).body as string);
    expect(second.contents[1]).toEqual({ role: "model", parts: [{ functionCall: expect.objectContaining({ name: "check_plan" }), thoughtSignature: "sig" }] });
    const reply = second.contents[2].parts[0].functionResponse;
    expect(reply.name).toBe("check_plan");
    expect(reply.response).toMatchObject({ ok: true, waiting_before: 1, waiting_after: 0 });
    expect(reply.response.dropped?.length).toBeGreaterThan(0);
    expect((await res.json()).checks).toBe(1);
  });

  it("tells the model which step is refused", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(call({ steps: [{ op: "place_waiting", request: "q2", car: "c1" }] })).mockResolvedValueOnce(text(answer));
    const deps = setup({ fetch, dryRun: vi.fn().mockResolvedValue({ status: "refused", steps: [{ i: 1, op: "place_waiting", ok: false, error: "overlap" }], waiting_before: 1, waiting_after: 1 }) });
    await handleAskFix(request(), deps);
    const reply = JSON.parse((fetch.mock.calls[1]![1] as RequestInit).body as string).contents[2].parts[0].functionResponse.response;
    expect(reply).toMatchObject({ ok: false, refused: [{ step: 1, op: "place_waiting", error: "overlap" }] });
  });

  it("forces an answer after the last tool round", async () => {
    const fetch = vi.fn().mockImplementation(async (_url: string, init: RequestInit) =>
      (JSON.parse(init.body as string).toolConfig ? text(answer) : call({ steps: [{ op: "place_waiting", request: "q2", car: "c2" }] })));
    const dryRun = vi.fn().mockResolvedValue({ status: "checked", steps: [], waiting_before: 1, waiting_after: 0 });
    const deps = setup({ fetch, dryRun });
    const res = await handleAskFix(request(), deps);
    expect(res.status).toBe(200);
    const last = JSON.parse((fetch.mock.calls.at(-1)![1] as RequestInit).body as string);
    expect(last.toolConfig).toEqual({ functionCallingConfig: { mode: "NONE" } });
    expect(dryRun.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it("a model that keeps calling after it was told to answer is refused with 'answer now', then answers", async () => {
    let n = 0;
    const fetch = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string);
      // ignores mode NONE once, then answers
      if (body.toolConfig && n++ === 0) return call({ steps: [{ op: "place_waiting", request: "q2", car: "c2" }] });
      return body.toolConfig ? text(answer) : call({ steps: [{ op: "place_waiting", request: "q2", car: "c2" }] });
    });
    const dryRun = vi.fn().mockResolvedValue({ status: "checked", steps: [], waiting_before: 1, waiting_after: 0 });
    const res = await handleAskFix(request(), setup({ fetch, dryRun }));
    expect(res.status).toBe(200);
    const last = JSON.parse((fetch.mock.calls.at(-1)![1] as RequestInit).body as string);
    const reply = last.contents.at(-1).parts;
    expect(reply[0].functionResponse.response).toEqual({ ok: false, error: "no_more_checks" });
    expect(reply[1].text).toContain("Answer now");
    expect(dryRun.mock.calls.length).toBe(3);
  });

  it("falls back to the second model when the first fails, and flags the failure", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 503 })).mockResolvedValueOnce(text(answer));
    const deps = setup({ fetch });
    const res = await handleAskFix(request(), deps);
    expect(res.status).toBe(200);
    expect((await res.json()).model).toBe("spare");
    expect(String(fetch.mock.calls[1]![0])).toContain("/spare:generateContent");
    expect(vi.mocked(deps.logRun).mock.calls[0]![4].flags).toEqual(["model_failed:main:unavailable:503", expect.stringMatching(/^model_error:/)]);
  });

  it("an unreadable answer from both models is a logged failure", async () => {
    const deps = setup({ fetch: vi.fn().mockImplementation(async () => Response.json({ candidates: [{ content: { parts: [{ text: "no json here" }] } }] })) });
    const res = await handleAskFix(request(), deps);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: { code: "bad_answer" }, run_id: "run-1" });
    expect(vi.mocked(deps.logRun).mock.calls[0]![4]).toMatchObject({ error: "bad_answer", raw_answer: { unread: "no json here" }, flags: [expect.stringMatching(/^bad_answer:main:/), expect.stringMatching(/^bad_answer:spare:/)] });
  });

  it("refuses without a session, a bad body, no key; passes the guard's codes", async () => {
    expect((await handleAskFix(request(), setup({ authenticate: vi.fn().mockResolvedValue(null) }))).status).toBe(401);
    expect((await handleAskFix(request({ department_id: "x", week_start: week, problem: "p" }), setup())).status).toBe(400);
    expect((await handleAskFix(request({ department_id: department, week_start: week, problem: " " }), setup())).status).toBe(400);
    expect((await handleAskFix(request(), setup({ apiKey: "" }))).status).toBe(503);
    const refused = await handleAskFix(request(), setup({ loadWeek: vi.fn().mockRejectedValue(new FixError("ask_not_enabled")) }));
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: { code: "ask_not_enabled" } });
  });

  it("runs on OpenRouter for an openrouter: model: tool call, tool result by id, then the answer", async () => {
    const orCall = Response.json({ choices: [{ finish_reason: "tool_calls", message: { role: "assistant", content: null,
      tool_calls: [{ id: "t1", type: "function", function: { name: "check_plan", arguments: JSON.stringify({ steps: [{ op: "place_waiting", request: "q2", car: "c2" }] }) } }] } }] });
    const orText = Response.json({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(answer) } }] });
    const fetch = vi.fn().mockResolvedValueOnce(orCall).mockResolvedValueOnce(orText);
    const deps = setup({ fetch, model: "openrouter:vendor/model", openRouterKey: "or-key", apiKey: "" });
    const res = await handleAskFix(request(), deps);
    expect(res.status).toBe(200);
    expect((await res.json()).answer).toEqual(answer);
    const [url, init] = fetch.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer or-key");
    const first = JSON.parse(init.body as string);
    expect(first.model).toBe("vendor/model");
    expect(first.tool_choice).toBe("auto");
    expect(JSON.stringify(first.tools)).not.toContain("nullable");
    const second = JSON.parse((fetch.mock.calls[1]![1] as RequestInit).body as string);
    expect(second.messages[2]).toMatchObject({ role: "assistant", tool_calls: [expect.objectContaining({ id: "t1" })] });
    expect(second.messages[3]).toMatchObject({ role: "tool", tool_call_id: "t1" });
    expect(JSON.parse(second.messages[3].content)).toMatchObject({ ok: true, waiting_after: 0 });
  });

  it("an OpenRouter model without its key is not configured; a Gemini fallback without a Gemini key is skipped", async () => {
    expect((await handleAskFix(request(), setup({ model: "openrouter:x/y" }))).status).toBe(503);
    const fetch = vi.fn().mockImplementation(async () => new Response("", { status: 429 }));
    const deps = setup({ fetch, model: "openrouter:x/y", openRouterKey: "k", apiKey: "", fallbackModel: "gemini-x" });
    expect((await handleAskFix(request(), deps)).status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
