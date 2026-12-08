import { describe, expect, it, vi } from 'vitest';
import { AskError, handleAsk, resetProbeCache, type AskDependencies } from '../../supabase/functions/ask/handler';
import { buildAskContext, jerusalemWallClock, type AskContextRow } from '../../supabase/functions/_shared/askContext';
import { normalizeAnswer, type AskModelAnswer } from '../../supabase/functions/_shared/askNormalize';
import { buildUserTurn } from '../../supabase/functions/_shared/askPrompt';

// REQ item 258 (AI1): the `ask` edge function with a fake Gemini — CI never calls Google.
const department = '00000000-0000-0000-0000-000000000001';
const conversation = '00000000-0000-0000-0000-0000000000c1';
const ride1 = '00000000-0000-0000-0000-000000000211';
const ride2 = '00000000-0000-0000-0000-000000000212';
// Wednesday 2026-11-18 21:00 in Israel (19:00 UTC, winter time)
const NOW = new Date('2026-11-18T19:00:00Z');

const row: AskContextRow = {
  home: 'Home',
  places: [{ name: 'Home', aliases: ['house'] }, { name: 'Haifa', aliases: [] }, { name: 'Binyamina' }],
  people: [{ id: 'child-noa', name: 'Noa', kind: 'child' }, { id: 'p-dana', name: 'Dana', kind: 'member', drives: true }],
  ride_types: ['Work', 'Health'],
  cars: ['Skoda', 'Van'],
  rides: [
    { request_id: ride1, date: '2026-11-22', start: '08:00', end: '12:00', trip_type: 'round_trip', origin: 'Home', destination: 'Haifa', stops: [], people: ['Dana'] },
    { request_id: ride2, date: '2026-11-22', start: '16:00', end: '18:00', trip_type: 'round_trip', origin: 'Home', destination: 'Binyamina', stops: [], people: [] },
  ],
};

function gemini(answer: Partial<AskModelAnswer>, status = 200) {
  return status === 200
    ? Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ matching_rides: [], ...answer }) }] } }] })
    : new Response('{}', { status });
}

function setup(overrides: Partial<AskDependencies> = {}) {
  return {
    authenticate: vi.fn().mockResolvedValue('profile-1'),
    loadContext: vi.fn().mockResolvedValue(row),
    beginTurn: vi.fn().mockResolvedValue({ conversation_id: conversation, position: 1, previous_draft: null, messages: [] }),
    recordTurn: vi.fn().mockResolvedValue('turn-1'),
    apiKey: 'test-key',
    model: 'test-model',
    fetch: vi.fn().mockResolvedValue(gemini({ intent: 'new_request', date: '2026-11-19', time: '10:00', time_mode: 'arrive_by',
      destination: { text: 'binyamina', list_name: 'Binyamina' } })),
    now: () => NOW,
    retryDelayMs: 0,
    ...overrides,
  } satisfies AskDependencies;
}
function request(body: unknown = { department_id: department, message: 'binyamina tomorrow by 10' }, token = 'Bearer user-token') {
  return new Request('https://test/ask', { method: 'POST', headers: { Authorization: token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

describe('ask context', () => {
  it('reads the Israel wall clock and builds a 14-day calendar from today', () => {
    expect(jerusalemWallClock(NOW)).toEqual({ date: '2026-11-18', time: '21:00' });
    const { context, refs } = buildAskContext(row, NOW);
    expect(context.now).toBe('2026-11-18T21:00');
    expect(context.weekday).toBe('Wednesday');
    expect(context.calendar).toHaveLength(14);
    expect(context.calendar[0]).toEqual({ date: '2026-11-18', weekday: 'Wednesday' });
    expect(context.calendar[13]).toEqual({ date: '2026-12-01', weekday: 'Tuesday' });
    expect(context.places).toEqual([{ name: 'Home', aliases: ['house'] }, { name: 'Haifa' }, { name: 'Binyamina' }]);
    // no request id reaches the model
    expect(JSON.stringify(context)).not.toContain(ride1);
    expect(context.my_rides.map((r) => [r.ref, r.weekday])).toEqual([['RIDE_1', 'Sunday'], ['RIDE_2', 'Sunday']]);
    expect(refs).toEqual({ RIDE_1: ride1, RIDE_2: ride2 });
  });

  it('keeps person ids out of the prompt, maps names back, and never guesses between two with one name', () => {
    const { context, people } = buildAskContext(row, NOW);
    expect(JSON.stringify(context)).not.toContain('p-dana');
    expect(people).toEqual({ Noa: { id: 'child-noa', kind: 'child' }, Dana: { id: 'p-dana', kind: 'member' } });
    const twice = buildAskContext({ ...row, people: [...row.people, { id: 'p-dana-2', name: 'Dana', kind: 'member', drives: false }] }, NOW);
    expect(twice.people.Dana).toBeNull();
  });

  it('crosses the day boundary in Israel time, not UTC', () => {
    expect(jerusalemWallClock(new Date('2026-11-18T22:30:00Z'))).toEqual({ date: '2026-11-19', time: '00:30' });
    expect(jerusalemWallClock(new Date('2026-07-01T21:30:00Z'))).toEqual({ date: '2026-07-02', time: '00:30' });
  });

  it('adds the previous draft and earlier messages to a follow-up turn only', () => {
    const { context } = buildAskContext(row, NOW);
    expect(buildUserTurn(context, 'x')).not.toContain('Draft so far');
    const text = buildUserTurn(context, 'at ten', { draft: { intent: 'new_request' }, messages: ['to haifa tomorrow'] });
    expect(text).toContain('Draft so far:\n{"intent":"new_request"}');
    expect(text).toContain('Earlier messages:\n["to haifa tomorrow"]');
  });
});

describe('normalizeAnswer: a question about the siddur', () => {
  const { context } = buildAskContext(row, NOW);
  it('keeps the range, place and person, asks nothing; a reversed or out-of-calendar range is dropped', () => {
    const draft = normalizeAnswer({ intent: 'siddur_question', date: '2026-11-18', date_to: '2026-11-21', destination: { text: 'metzer', list_name: null }, people: ['Dana'], ask: 'what_day' }, context);
    expect(draft).toMatchObject({ intent: 'siddur_question', date: '2026-11-18', date_to: '2026-11-21', destination: { text: 'metzer', list_name: null }, people: ['Dana'], ask: null });
    expect(normalizeAnswer({ intent: 'siddur_question', date: '2026-11-21', date_to: '2026-11-19' }, context)).toMatchObject({ date: '2026-11-21', date_to: null });
    expect(normalizeAnswer({ intent: 'siddur_question', date: null, date_to: '2026-11-21' }, context)).toMatchObject({ date: '2026-11-18', date_to: '2026-11-21' });
    expect(normalizeAnswer({ intent: 'siddur_question', date: '2026-11-19', date_to: '2027-01-01' }, context).flags).toContain('date_dropped');
    // other intents never carry a range
    expect(normalizeAnswer({ intent: 'find_ride', date: '2026-11-19', date_to: '2026-11-21' }, context).date_to).toBeNull();
  });
});

describe('normalizeAnswer follow-ups and flags', () => {
  const { context } = buildAskContext(row, NOW);
  it('keeps the previous draft where the new answer is empty', () => {
    const first = normalizeAnswer({ intent: 'new_request', date: '2026-11-19', destination: { text: 'haifa', list_name: 'Haifa' } }, context);
    expect(first.ask).toBe('what_time');
    const second = normalizeAnswer({ intent: 'unclear', time: '10:00', time_mode: 'depart' }, context, first);
    expect(second).toMatchObject({ intent: 'new_request', date: '2026-11-19', time: '10:00', ask: null, destination: { list_name: 'Haifa' } });
    expect(second.flags).toEqual(expect.arrayContaining(['intent_kept', 'kept_previous']));
  });
  it('one way drops the kept return time', () => {
    const first = normalizeAnswer({ intent: 'new_request', date: '2026-11-19', time: '08:00', return_time: '12:00', destination: { text: 'haifa', list_name: 'Haifa' } }, context);
    const second = normalizeAnswer({ intent: 'new_request', trip_type: 'one_way' }, context, first);
    expect(second.return_time).toBeNull();
    expect(second.trip_type).toBe('one_way');
  });
  it('an edit keeps its ride across turns', () => {
    const first = normalizeAnswer({ intent: 'edit_request', matching_rides: ['RIDE_1'] }, context);
    expect(first.target_ride).toBe('RIDE_1');
    const second = normalizeAnswer({ intent: 'edit_request', end_shift_minutes: 60 }, context, first);
    expect(second).toMatchObject({ target_ride: 'RIDE_1', return_time: '13:00', ask: null });
  });
  it('flags what our checks dropped or left to the member', () => {
    const draft = normalizeAnswer({ intent: 'edit_request', matching_rides: ['RIDE_1', 'RIDE_2', 'RIDE_9'], date: '2027-01-01',
      destination: { text: 'tel aviv', list_name: 'Tel Aviv' }, time: '25:00' }, context);
    expect(draft.flags).toEqual(expect.arrayContaining(['date_dropped', 'place_unlisted', 'time_dropped', 'ride_unknown', 'ride_ambiguous']));
    expect(draft).toMatchObject({ target_ride: null, ride_choices: ['RIDE_1', 'RIDE_2'], ask: 'which_ride', date: null, time: null,
      destination: { text: 'tel aviv', list_name: null } });
  });
});

describe('ask edge function', () => {
  it('returns the checked draft and the ride refs, and records the turn', async () => {
    const deps = setup();
    const res = await handleAsk(request(), deps);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ conversation_id: conversation, turn_id: 'turn-1', refs: { RIDE_1: ride1 },
      people: { Dana: { id: 'p-dana', kind: 'member' } }, rides: [{ ref: 'RIDE_1', destination: 'Haifa' }, { ref: 'RIDE_2' }],
      draft: { intent: 'new_request', date: '2026-11-19', time: '10:00', destination: { list_name: 'Binyamina' }, ask: null } });
    expect(deps.loadContext).toHaveBeenCalledWith('user-token', department);
    expect(deps.beginTurn).toHaveBeenCalledWith('profile-1', department, null);
    const [url, init] = vi.mocked(deps.fetch).mock.calls[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent');
    expect((init!.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
    const sent = JSON.parse(init!.body as string);
    expect(sent.generationConfig).toMatchObject({ temperature: 0, responseMimeType: 'application/json' });
    expect(JSON.stringify(sent)).not.toContain(ride1);
    const [, , turn] = vi.mocked(deps.recordTurn).mock.calls[0]!;
    expect(turn).toMatchObject({ user_text: 'binyamina tomorrow by 10', error: null, model: 'test-model', draft: { intent: 'new_request' } });    // the first turn keeps the context it ran with (REQ item 258 f: replays an evaluation case)
    expect(turn.context).toEqual(buildAskContext(row, NOW).context);
  });

  it('continues a conversation from the stored draft, or from the draft the app sends', async () => {
    const previous = normalizeAnswer({ intent: 'new_request', date: '2026-11-19', destination: { text: 'haifa', list_name: 'Haifa' } }, buildAskContext(row, NOW).context);
    const deps = setup({
      beginTurn: vi.fn().mockResolvedValue({ conversation_id: conversation, position: 2, previous_draft: previous, messages: ['haifa tomorrow'] }),
      fetch: vi.fn().mockResolvedValue(gemini({ intent: 'new_request', time: '09:00' })),
    });
    const body = await (await handleAsk(request({ department_id: department, conversation_id: conversation, message: 'at nine' }), deps)).json();
    expect(body.draft).toMatchObject({ date: '2026-11-19', time: '09:00', destination: { list_name: 'Haifa' } });
    expect(vi.mocked(deps.recordTurn).mock.calls[0]![2]).not.toHaveProperty('context');
    expect(JSON.parse(vi.mocked(deps.fetch).mock.calls[0]![1]!.body as string).contents[0].parts[0].text).toContain('haifa tomorrow');

    const chosen = { ...previous, intent: 'edit_request' as const, target_ride: 'RIDE_2', ride_choices: [] };
    const deps2 = setup({ fetch: vi.fn().mockResolvedValue(gemini({ intent: 'edit_request', end_shift_minutes: 30 })) });
    const body2 = await (await handleAsk(request({ department_id: department, message: 'half an hour longer', draft: chosen }), deps2)).json();
    expect(body2.draft).toMatchObject({ target_ride: 'RIDE_2', return_time: '18:30' });
  });

  it('refuses without a session, a bad body, or without the admin opt-in', async () => {
    expect((await handleAsk(request(undefined, ''), setup())).status).toBe(401);
    expect((await handleAsk(request({ department_id: 'x', message: 'hi' }), setup())).status).toBe(400);
    expect((await handleAsk(request({ department_id: department, message: '   ' }), setup())).status).toBe(400);
    expect((await handleAsk(request({ department_id: department, message: 'x'.repeat(1001) }), setup())).status).toBe(400);
    const deps = setup({ loadContext: vi.fn().mockRejectedValue(new AskError('not_authorized')) });
    const res = await handleAsk(request(), deps);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: { code: 'not_authorized' } });
    expect(deps.fetch).not.toHaveBeenCalled();
    expect(deps.beginTurn).not.toHaveBeenCalled();
  });

  it('stops at the limits before calling the model', async () => {
    const deps = setup({ beginTurn: vi.fn().mockRejectedValue(new AskError('daily_limit')) });
    const res = await handleAsk(request(), deps);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: { code: 'daily_limit' } });
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it('records a failed call and answers with a code (quota, service down, a bad answer)', async () => {
    for (const [fake, code] of [[gemini({}, 429), 'quota'], [gemini({}, 500), 'unavailable'],
      [Response.json({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] }), 'bad_answer']] as const) {
      const deps = setup({ fetch: vi.fn().mockResolvedValue(fake) });
      const res = await handleAsk(request(), deps);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: { code }, conversation_id: conversation });
      expect(vi.mocked(deps.recordTurn).mock.calls[0]![2]).toMatchObject({ error: code, draft: null });
    }
    const deps = setup({ apiKey: '' });
    expect((await handleAsk(request(), deps)).status).toBe(503);
    expect(deps.beginTurn).not.toHaveBeenCalled();
  });

  it('an overloaded model is tried once more, then the fallback model answers; each failure is kept on the turn', async () => {
    const ok = () => gemini({ intent: 'new_request', date: '2026-11-19', time: '10:00', time_mode: 'arrive_by', destination: { text: 'binyamina', list_name: 'Binyamina' } });
    // the second try of the main model answers
    let deps = setup({ fallbackModel: 'backup-model', fetch: vi.fn().mockResolvedValueOnce(gemini({}, 503)).mockResolvedValueOnce(ok()) });
    expect((await handleAsk(request(), deps)).status).toBe(200);
    expect(vi.mocked(deps.fetch).mock.calls.map((c) => String(c[0]))).toEqual([expect.stringContaining('/test-model:'), expect.stringContaining('/test-model:')]);
    expect(vi.mocked(deps.recordTurn).mock.calls[0]![2]).toMatchObject({ model: 'test-model', error: null, flags: ['model_failed:test-model:unavailable:503'] });
    // overloaded twice: the fallback answers
    deps = setup({ fallbackModel: 'backup-model', fetch: vi.fn().mockResolvedValueOnce(gemini({}, 503)).mockResolvedValueOnce(gemini({}, 503)).mockResolvedValueOnce(ok()) });
    expect((await handleAsk(request(), deps)).status).toBe(200);
    expect(String(vi.mocked(deps.fetch).mock.calls[2]![0])).toContain('/backup-model:generateContent');
    expect(vi.mocked(deps.recordTurn).mock.calls[0]![2]).toMatchObject({ model: 'backup-model', error: null });
    // the main model's limit or a timeout goes straight to the fallback
    for (const first of [() => Promise.resolve(gemini({}, 429)), () => Promise.reject(new Error('timeout'))]) {
      deps = setup({ fallbackModel: 'backup-model', fetch: vi.fn().mockImplementationOnce(first).mockResolvedValueOnce(ok()) });
      expect((await handleAsk(request(), deps)).status).toBe(200);
      expect(deps.fetch).toHaveBeenCalledTimes(2);
    }
    // a bad answer is not retried
    deps = setup({ fallbackModel: 'backup-model', fetch: vi.fn().mockResolvedValue(Response.json({ candidates: [{ content: { parts: [{ text: 'x' }] } }] })) });
    expect((await handleAsk(request(), deps)).status).toBe(503);
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    // everything down: the last code, every attempt recorded
    deps = setup({ fallbackModel: 'backup-model', fetch: vi.fn().mockResolvedValue(gemini({}, 503)) });
    const res = await handleAsk(request(), deps);
    expect(await res.json()).toEqual({ error: { code: 'unavailable' }, conversation_id: conversation });
    expect(vi.mocked(deps.recordTurn).mock.calls[0]![2].flags).toEqual(['model_failed:test-model:unavailable:503', 'model_failed:test-model:unavailable:503', 'model_failed:backup-model:unavailable:503']);
  });

  it('still answers when recording the turn fails', async () => {
    const res = await handleAsk(request(), setup({ recordTurn: vi.fn().mockRejectedValue(new Error('db down')) }));
    expect(res.status).toBe(200);
    expect((await res.json()).turn_id).toBeNull();
  });
});

describe('ask probe (the app greys the option out before anyone types)', () => {
  it('answers without a key, without calling Google', async () => {
    resetProbeCache();
    const deps = setup({ apiKey: '' });
    const res = await handleAsk(request({ probe: true }), deps);
    expect(await res.json()).toEqual({ available: false, code: 'ask_not_configured' });
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it('checks the key with the model lookup (no generation) and remembers the result', async () => {
    resetProbeCache();
    const deps = setup({ fetch: vi.fn().mockResolvedValue(Response.json({ name: 'models/test-model' })) });
    expect(await (await handleAsk(request({ probe: true }), deps)).json()).toEqual({ available: true });
    expect(await (await handleAsk(request({ probe: true }), deps)).json()).toEqual({ available: true });
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(deps.fetch).mock.calls[0]?.[0])).not.toContain('generateContent');
    expect(deps.loadContext).not.toHaveBeenCalled();
    expect(deps.recordTurn).not.toHaveBeenCalled();
  });

  it('a rejected key, the quota or a network failure is not available', async () => {
    for (const [fetchImpl, code] of [
      [vi.fn().mockResolvedValue(new Response('{}', { status: 400 })), 'ask_not_configured'],
      [vi.fn().mockResolvedValue(new Response('{}', { status: 429 })), 'quota'],
      [vi.fn().mockRejectedValue(new Error('down')), 'unavailable'],
    ] as const) {
      resetProbeCache();
      expect(await (await handleAsk(request({ probe: true }), setup({ fetch: fetchImpl }))).json()).toEqual({ available: false, code });
    }
  });

  it('the fallback model keeps the option available when the main one is down', async () => {
    resetProbeCache();
    const fetchImpl = vi.fn((url: string) => Promise.resolve(url.endsWith('/test-model') ? new Response('{}', { status: 503 }) : Response.json({ name: 'models/backup-model' })));
    expect(await (await handleAsk(request({ probe: true }), setup({ fallbackModel: 'backup-model', fetch: fetchImpl as unknown as typeof fetch }))).json()).toEqual({ available: true });
  });

  it('still needs a session', async () => {
    resetProbeCache();
    const res = await handleAsk(request({ probe: true }), setup({ authenticate: vi.fn().mockResolvedValue(null) }));
    expect(res.status).toBe(401);
  });
});

describe('normalizeAnswer: flexibility and a time window', () => {
  const { context } = buildAskContext(row, NOW);
  const base = { intent: 'new_request' as const, date: '2026-11-19', destination: { text: 'haifa', list_name: 'Haifa' }, time: '09:00' };
  it("snaps the minutes to the form's grid, caps above two hours, keeps all day and the leg", () => {
    expect(normalizeAnswer({ ...base, flex: { leg: 'both', early_minutes: 45, late_minutes: null, all_day: false } }, context).flex)
      .toEqual({ leg: 'both', early_minutes: 60, late_minutes: 0, all_day: false });
    const capped = normalizeAnswer({ ...base, flex: { leg: 'return', early_minutes: 180, late_minutes: 180, all_day: false } }, context);
    expect(capped.flex).toEqual({ leg: 'return', early_minutes: 120, late_minutes: 120, all_day: false });
    expect(capped.flags).toContain('flex_capped');
    expect(normalizeAnswer({ ...base, flex: { leg: 'both', early_minutes: 30, late_minutes: 30, all_day: true } }, context).flex)
      .toEqual({ leg: 'both', early_minutes: null, late_minutes: null, all_day: true });
    // not a request: no flexibility; the model never asks about it itself
    expect(normalizeAnswer({ intent: 'find_ride', date: '2026-11-19', flex: { leg: 'both', early_minutes: 60, late_minutes: 60, all_day: false } }, context).flex).toBeNull();
    expect(normalizeAnswer({ ...base, ask: 'what_flex' }, context).ask).toBeNull();
  });

  it('a window replaces the times, takes its hours from a duration, needs a round trip and a real span', () => {
    const draft = normalizeAnswer({ ...base, time: null, window: { hours: null, start: '09:10', end: '12:50' }, duration_minutes: 150 }, context);
    expect(draft.window).toEqual({ hours: 3, start: '09:00', end: '13:00' });
    expect(draft).toMatchObject({ time: null, return_time: null, ask: null });
    expect(normalizeAnswer({ ...base, trip_type: 'drop_off', window: { hours: 2, start: '09:00', end: '13:00' } }, context).flags).toContain('window_dropped');
    expect(normalizeAnswer({ ...base, window: { hours: 2, start: '13:00', end: '09:00' } }, context).window).toBeNull();
  });

  it('a follow-up keeps the flexibility said before', () => {
    const first = normalizeAnswer({ ...base, flex: { leg: 'both', early_minutes: 30, late_minutes: 30, all_day: false } }, context);
    expect(normalizeAnswer({ intent: 'new_request', time: '10:00' }, context, first).flex).toEqual(first.flex);
  });
});

describe('normalizeAnswer: the rest of the form (chat = form)', () => {
  const { context } = buildAskContext(row, NOW);
  const base = { intent: 'new_request' as const, date: '2026-11-19', destination: { text: 'haifa', list_name: 'Haifa' }, time: '09:00' };
  it('the context names the ride types and cars', () => {
    expect(context).toMatchObject({ ride_types: ['Work', 'Health'], cars: ['Skoda', 'Van'] });
  });
  it('keeps listed ride types and cars, drops others with a flag', () => {
    expect(normalizeAnswer({ ...base, ride_type: 'Health', car: 'Skoda' }, context)).toMatchObject({ ride_type: 'Health', car: 'Skoda' });
    const unlisted = normalizeAnswer({ ...base, ride_type: 'Fun', car: 'Tesla' }, context);
    expect(unlisted).toMatchObject({ ride_type: null, car: null });
    expect(unlisted.flags).toEqual(expect.arrayContaining(['ride_type_unlisted', 'car_unlisted']));
  });
  it('several days: a later calendar day on a round trip; it drops a window and keeping the car', () => {
    expect(normalizeAnswer({ ...base, return_date: '2026-11-21', keep_car: true }, context)).toMatchObject({ return_date: '2026-11-21', keep_car: null });
    expect(normalizeAnswer({ ...base, return_date: '2026-11-19' }, context).return_date).toBeNull();
    expect(normalizeAnswer({ ...base, trip_type: 'one_way', return_date: '2026-11-21' }, context).flags).toContain('return_date_dropped');
  });
  it('seats, repeat, guests, filing for someone else; a repeat only on a new request', () => {
    const draft = normalizeAnswer({ ...base, child_seats: 2, boosters: 0, repeat_weeks: 12, guests: [' Ruth '], for_person: 'Dana' }, context);
    expect(draft).toMatchObject({ child_seats: 2, boosters: null, repeat_weeks: 8, guests: ['Ruth'], for_person: 'Dana' });
    expect(normalizeAnswer({ intent: 'edit_request', matching_rides: ['RIDE_1'], repeat_weeks: 1, for_person: 'Dana' }, context)).toMatchObject({ repeat_weeks: null, for_person: null });
  });
  it("plan B and 'I'll manage'; never on a drop-off", () => {
    expect(normalizeAnswer({ ...base, fallback: { kind: 'manage', place: { text: 'x', list_name: null }, arrive_by: '09:00', pickup_at: null, pickup_place: null } }, context).fallback)
      .toEqual({ kind: 'manage', place: null, arrive_by: null, pickup_at: null, pickup_place: null });
    const planB = normalizeAnswer({ ...base, fallback: { kind: 'alternative', place: { text: 'binyamina', list_name: 'Binyamina' }, arrive_by: '08:45', pickup_at: '13:00', pickup_place: null } }, context);
    expect(planB.fallback).toEqual({ kind: 'alternative', place: { text: 'binyamina', list_name: 'Binyamina' }, arrive_by: '08:45', pickup_at: '13:00', pickup_place: null });
    expect(normalizeAnswer({ ...base, trip_type: 'drop_off', fallback: { kind: 'manage', place: null, arrive_by: null, pickup_at: null, pickup_place: null } }, context).fallback).toBeNull();
  });
  it('one-leg riders and stop hours are checked; a one-way keeps only the way out', () => {
    const draft = normalizeAnswer({ ...base, riders: [{ name: 'Dana', leg: 'return', board_at: ' Haifa ', alight_at: '' }],
      stops: [{ leg: 'out', text: 'post office', list_name: null, time: '10:00', time_mode: null }] }, context);
    expect(draft.riders).toEqual([{ name: 'Dana', leg: 'return', board_at: 'Haifa', alight_at: null }]);
    expect(draft.people).toEqual(['Dana']);
    expect(draft.stops?.[0]).toMatchObject({ time: '10:00', time_mode: 'arrive_by' });
    expect(normalizeAnswer({ ...base, trip_type: 'one_way', riders: [{ name: 'Dana', leg: 'return', board_at: null, alight_at: null }] }, context).riders).toEqual([]);
  });
  it('none of it on a question', () => {
    expect(normalizeAnswer({ intent: 'find_ride', date: '2026-11-19', car: 'Skoda', guests: ['Ruth'] }, context)).toMatchObject({ car: null, guests: [] });
  });
  it("leaving the place at an hour: 'leave' goes with the return hour, a new hour without it is a back-home hour", () => {
    const leave = normalizeAnswer({ ...base, return_time: '13:00', return_time_mode: 'leave' }, context);
    expect(leave).toMatchObject({ return_time: '13:00', return_time_mode: 'leave' });
    expect(normalizeAnswer({ ...base, return_time_mode: 'leave' }, context).return_time_mode).toBeNull();
    expect(normalizeAnswer({ intent: 'new_request', return_time: '14:00' }, context, leave)).toMatchObject({ return_time: '14:00', return_time_mode: null });
    expect(normalizeAnswer({ intent: 'new_request', people: ['Dana'] }, context, leave)).toMatchObject({ return_time: '13:00', return_time_mode: 'leave' });
    expect(normalizeAnswer({ intent: 'edit_request', matching_rides: ['RIDE_1'], end_shift_minutes: 60, return_time_mode: 'leave' }, context))
      .toMatchObject({ return_time: '13:00', return_time_mode: null });
  });
  it("who drives is an edit's; the details for everyone go with a new request or an edit, never a question", () => {
    expect(normalizeAnswer({ intent: 'edit_request', matching_rides: ['RIDE_1'], driver: ' Dana ' }, context).driver).toBe('Dana');
    expect(normalizeAnswer({ ...base, driver: 'Dana', ride_description: ' we meet at the gate ' }, context))
      .toMatchObject({ driver: null, ride_description: 'we meet at the gate' });
    expect(normalizeAnswer({ intent: 'ride_info', ride_description: 'x' }, context).ride_description).toBeNull();
  });
});

