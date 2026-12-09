import { describe, expect, it, vi } from 'vitest';
import { handleDestinationRoute, quietWeekdayDeparture, type RouteDependencies } from '../../supabase/functions/destination-route/handler';

const department = '00000000-0000-0000-0000-000000000001';
const destination = '00000000-0000-0000-0000-000000000201';
function setup(overrides: Partial<RouteDependencies> = {}) {
  return { authenticate: vi.fn().mockResolvedValue(true), canManage: vi.fn().mockResolvedValue(true),
    loadPlaces: vi.fn().mockResolvedValue({ origin: { name: 'Home', lat: 32, lng: 35 },
      destination: { name: 'Destination', lat: null, lng: null } }), apiKey: 'server-secret',
    fetch: vi.fn().mockResolvedValue(Response.json({ routes: [{ distanceMeters: 12345, duration: '721s' }] })),
    ...overrides } satisfies RouteDependencies;
}
function request(body: unknown = { department_id: department, destination_id: destination }, token = 'Bearer user-token') {
  return new Request('https://test/destination-route', { method: 'POST',
    headers: { Authorization: token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
describe('Google route estimates', () => {
  it('uses department origin, Israel address fallback and safe unit conversion', async () => {
    const deps = setup();
    const result = await handleDestinationRoute(request(), deps);
    expect(await result.json()).toEqual({ distance_km: 12.3, travel_minutes: 13 });
    expect(deps.canManage).toHaveBeenCalledWith('user-token', department);
    expect(deps.loadPlaces).toHaveBeenCalledWith('user-token', department, destination);
    const [url, init] = vi.mocked(deps.fetch).mock.calls[0]!;
    expect(url).toBe('https://routes.googleapis.com/directions/v2:computeRoutes');
    expect(JSON.parse(init!.body as string)).toMatchObject({
      origin: { location: { latLng: { latitude: 32, longitude: 35 } } }, destination: { address: 'Destination' },
      regionCode: 'IL', travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE',
    });
    // REQ item 249 (d): typical traffic at a quiet weekday hour, in the future
    const departure = new Date(JSON.parse(init!.body as string).departureTime as string);
    expect(departure.getUTCHours()).toBe(9);
    expect(departure.getUTCDay()).toBeLessThanOrEqual(4);
    expect(departure.getTime()).toBeGreaterThan(Date.now());
    expect(init!.headers).toMatchObject({ 'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration' });
  });
  it.each(['', 'Basic token'])('rejects missing/invalid bearer before catalog access: %s', async (token) => {
    const deps = setup();
    expect((await handleDestinationRoute(request(undefined, token), deps)).status).toBe(401);
    expect(deps.loadPlaces).not.toHaveBeenCalled();
    expect(deps.fetch).not.toHaveBeenCalled();
  });
  it('rejects a bearer rejected by Supabase Auth', async () => {
    const deps = setup({ authenticate: vi.fn().mockResolvedValue(false) });
    expect((await handleDestinationRoute(request(), deps)).status).toBe(401);
    expect(deps.fetch).not.toHaveBeenCalled();
  });
  it('rejects members and temporary coordinators before catalog or Google access', async () => {
    const deps = setup({ canManage: vi.fn().mockResolvedValue(false) });
    expect((await handleDestinationRoute(request(), deps)).status).toBe(403);
    expect(deps.loadPlaces).not.toHaveBeenCalled();
    expect(deps.fetch).not.toHaveBeenCalled();
  });
  it('requires valid department and destination IDs', async () => {
    const deps = setup();
    expect((await handleDestinationRoute(request({ department_id: department, destination_id: 'foreign-address' }), deps)).status).toBe(400);
    expect(deps.canManage).not.toHaveBeenCalled();
  });
  it.each([
    [null, { name: 'Destination', lat: null, lng: null }, 'home_not_configured'],
    [{ name: 'Home', lat: null, lng: null }, null, 'destination_not_found'],
  ] as const)('does not call Google for missing or out-of-department places', async (origin, target, code) => {
    const deps = setup({ loadPlaces: vi.fn().mockResolvedValue({ origin, destination: target }) });
    expect(await (await handleDestinationRoute(request(), deps)).json()).toEqual({ error: { code } });
    expect(deps.fetch).not.toHaveBeenCalled();
  });
  it('reports missing configuration without attempting external requests', async () => {
    const deps = setup({ apiKey: '' });
    const result = await handleDestinationRoute(request(), deps);
    expect(result.status).toBe(503);
    expect(await result.json()).toEqual({ error: { code: 'maps_not_configured' } });
    expect(deps.fetch).not.toHaveBeenCalled();
  });
  it('does not expose upstream failures or secrets', async () => {
    const deps = setup({ fetch: vi.fn().mockResolvedValue(new Response('server-secret', { status: 403 })) });
    expect(await (await handleDestinationRoute(request(), deps)).json()).toEqual({ error: { code: 'maps_request_failed' } });
  });
  it('handles no available route', async () => {
    const deps = setup({ fetch: vi.fn().mockResolvedValue(Response.json({ routes: [] })) });
    expect(await (await handleDestinationRoute(request(), deps)).json()).toEqual({ error: { code: 'route_not_found' } });
  });
  it('rejects malformed distance/time instead of saving NaN', async () => {
    const deps = setup({ fetch: vi.fn().mockResolvedValue(Response.json({ routes: [{ distanceMeters: -1, duration: 'bad' }] })) });
    expect((await handleDestinationRoute(request(), deps)).status).toBe(502);
  });
  it('handles network timeouts safely', async () => {
    const deps = setup({ fetch: vi.fn().mockRejectedValue(new Error('secret upstream details')) });
    expect(await (await handleDestinationRoute(request(), deps)).json()).toEqual({ error: { code: 'maps_request_failed' } });
  });
});

describe('locating places (REQ §13.175 e)', () => {
  const second = '00000000-0000-0000-0000-000000000202';
  const locate = (ids: unknown) => request({ department_id: department, mode: 'locate', destination_ids: ids });
  it('returns each place where the route from home to its name ends, without writing', async () => {
    const deps = setup({ fetch: vi.fn()
      .mockResolvedValueOnce(Response.json({ routes: [{ legs: [{ endLocation: { latLng: { latitude: 32.5212345678, longitude: 34.9512345678 } } }] }] }))
      .mockResolvedValueOnce(Response.json({ routes: [] })) });
    const result = await handleDestinationRoute(locate([destination, second]), deps);
    expect(await result.json()).toEqual({ results: [
      { id: destination, lat: 32.521235, lng: 34.951235 },
      { id: second, error: 'not_found' },
    ] });
    const [, init] = vi.mocked(deps.fetch).mock.calls[0]!;
    expect(JSON.parse(init!.body as string)).toMatchObject({ destination: { address: 'Destination' }, regionCode: 'IL' });
    expect(init!.headers).toMatchObject({ 'X-Goog-FieldMask': 'routes.legs.endLocation' });
  });
  it('checks permission first and accepts at most one batch of valid ids', async () => {
    const denied = setup({ canManage: vi.fn().mockResolvedValue(false) });
    expect((await handleDestinationRoute(locate([destination]), denied)).status).toBe(403);
    expect(denied.fetch).not.toHaveBeenCalled();
    const deps = setup();
    expect((await handleDestinationRoute(locate([]), deps)).status).toBe(400);
    expect((await handleDestinationRoute(locate(['x']), deps)).status).toBe(400);
    expect((await handleDestinationRoute(locate(Array.from({ length: 11 }, () => destination)), deps)).status).toBe(400);
    expect(deps.fetch).not.toHaveBeenCalled();
  });
});

describe('quietWeekdayDeparture (REQ item 249 d)', () => {
  it('is the next Sunday-Thursday at 09:00 UTC', () => {
    // Thursday 2026-11-19 -> Sunday 2026-11-22 (Friday and Saturday skipped)
    expect(quietWeekdayDeparture(new Date('2026-11-19T15:00:00Z'))).toBe('2026-11-22T09:00:00.000Z');
    // Sunday -> Monday
    expect(quietWeekdayDeparture(new Date('2026-11-22T05:00:00Z'))).toBe('2026-11-23T09:00:00.000Z');
  });
});

describe('weekly place/travel refresh (REQ item 290)', () => {
  const week = '2026-12-13';
  const place = (id: string, name: string, lat: number | null = null, lng: number | null = null) => ({ id, name, lat, lng });
  const home = place('00000000-0000-0000-0000-000000000010', 'Home', 32, 35);
  const a = place('00000000-0000-0000-0000-000000000301', 'A');
  const b = place('00000000-0000-0000-0000-000000000302', 'B', 32.5, 34.9);
  function weeklySetup(fetchImpl?: RouteDependencies['fetch']) {
    const weekly = {
      verifyCron: vi.fn((secret: string) => secret === 'cron'),
      todo: vi.fn().mockResolvedValue({ home, locate: [{ id: a.id, name: a.name }], pairs: [{ from: a, to: b }, { from: home, to: a }] }),
      store: vi.fn().mockResolvedValue({ located: 1, presets: 1, routes: 1 }),
    };
    const fetchMock = fetchImpl ?? vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const mask = (init!.headers as Record<string, string>)['X-Goog-FieldMask'];
      return mask === 'routes.legs.endLocation'
        ? Response.json({ routes: [{ legs: [{ endLocation: { latLng: { latitude: 32.41, longitude: 34.95 } } }] }] })
        : Response.json({ routes: [{ distanceMeters: 20000, duration: '1200s' }] });
    });
    return { deps: setup({ fetch: fetchMock as RouteDependencies['fetch'], weekly }), weekly };
  }
  function cron(body: unknown, secret = 'cron') {
    return new Request('https://test/destination-route', { method: 'POST',
      headers: { 'x-cron-secret': secret, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }
  const body = { mode: 'refresh_week', department_id: department, week_start: week };

  it('locates, then prices every pair with the located coordinates, and stores it all in one call', async () => {
    const { deps, weekly } = weeklySetup();
    const result = await handleDestinationRoute(cron(body), deps);
    expect(result.status).toBe(200);
    expect(weekly.todo).toHaveBeenCalledWith(department, week);
    expect(weekly.store).toHaveBeenCalledTimes(1);
    const [, locations, routes] = weekly.store.mock.calls[0]!;
    expect(locations).toEqual([{ id: a.id, lat: 32.41, lng: 34.95 }]);
    expect(routes).toEqual([
      { from_id: a.id, to_id: b.id, distance_km: 20, travel_minutes: 20 },
      { from_id: home.id, to_id: a.id, distance_km: 20, travel_minutes: 20 },
    ]);
    // the pair A → B is asked with A's new coordinates, not its name
    const routeCalls = vi.mocked(deps.fetch).mock.calls.map(([, init]) => JSON.parse(init!.body as string))
      .filter((sent) => sent.routingPreference === 'TRAFFIC_AWARE');
    expect(routeCalls).toHaveLength(2);
    expect(routeCalls[0].origin).toEqual({ location: { latLng: { latitude: 32.41, longitude: 34.95 } } });
    expect(await result.json()).toMatchObject({ asked: { locate: 1, pairs: 2 }, found: { locate: 1, pairs: 2 } });
    expect(deps.authenticate).not.toHaveBeenCalled();
  });
  it('keeps going when Google cannot find a place or a pair', async () => {
    const { deps, weekly } = weeklySetup(vi.fn().mockResolvedValue(new Response('', { status: 500 })) as RouteDependencies['fetch']);
    expect((await handleDestinationRoute(cron(body), deps)).status).toBe(200);
    expect(weekly.store).toHaveBeenCalledWith(department, [], []);
  });
  it('refuses a wrong secret, a bad body, and a function without the weekly path', async () => {
    const { deps, weekly } = weeklySetup();
    expect((await handleDestinationRoute(cron(body, 'wrong'), deps)).status).toBe(401);
    expect((await handleDestinationRoute(cron({ ...body, week_start: 'monday' }), deps)).status).toBe(400);
    expect((await handleDestinationRoute(cron({ ...body, mode: 'other' }), deps)).status).toBe(400);
    expect((await handleDestinationRoute(cron(body), setup())).status).toBe(401);
    expect(weekly.todo).not.toHaveBeenCalled();
  });
});
