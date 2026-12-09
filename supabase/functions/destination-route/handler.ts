import { corsHeaders } from '../_shared/cors.ts';
import { bearerToken } from '../_shared/request.ts';

export interface RoutePlace { name: string; lat: number | null; lng: number | null }
export interface RouteDependencies {
  authenticate: (jwt: string) => Promise<boolean>;
  canManage: (jwt: string, departmentId: string) => Promise<boolean>;
  loadPlaces: (jwt: string, departmentId: string, destinationId: string) => Promise<{
    origin: RoutePlace | null; destination: RoutePlace | null;
  }>;
  apiKey: string;
  fetch: typeof fetch;
  /** The clock (tests pin it); default the real one. */
  now?: () => Date;
  /** REQ item 290: the weekly refresh (pg_net from app.tick, header x-cron-secret) — absent = not offered. */
  weekly?: WeeklyDependencies;
}

export interface WeekPlace { id: string; name: string; lat: number | null; lng: number | null }
/** `week_travel_todo()`: home, the places to locate, the place pairs to ask a drive for. */
export interface WeekTravelTodo { home: WeekPlace | null; locate: { id: string; name: string }[]; pairs: { from: WeekPlace; to: WeekPlace }[] }
export interface WeeklyDependencies {
  /** The header's secret matches CRON_SECRET (constant time). */
  verifyCron: (secret: string) => boolean;
  todo: (departmentId: string, weekStart: string) => Promise<WeekTravelTodo>;
  /** `store_week_travel()` — one write for everything Google answered. */
  store: (departmentId: string,
    locations: { id: string; lat: number; lng: number }[],
    routes: { from_id: string; to_id: string; distance_km: number; travel_minutes: number }[]) => Promise<unknown>;
}
/** Google calls in flight at once during the weekly refresh. */
export const WEEKLY_CONCURRENCY = 4;

/**
 * REQ item 249 (d) (owner 2026-11-17): a place's drive is asked with typical traffic for a quiet weekday hour - the
 * next Sunday-Thursday at 09:00 UTC (11:00 Israel in winter, 12:00 in summer), never an empty road. Rush hours are
 * added on top by the app, so they are not counted twice.
 */
export function quietWeekdayDeparture(now: Date): string {
  for (let days = 1; days <= 7; days += 1) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days, 9, 0, 0));
    if (day.getUTCDay() <= 4) return day.toISOString();
  }
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 9, 0, 0)).toISOString();
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
function failure(code: string, status: number) { return response({ error: { code } }, status); }
export function waypoint(place: RoutePlace) {
  if (place.lat !== null && place.lng !== null && Number.isFinite(place.lat) && Number.isFinite(place.lng)
    && Math.abs(place.lat) <= 90 && Math.abs(place.lng) <= 180) {
    return { location: { latLng: { latitude: place.lat, longitude: place.lng } } };
  }
  return { address: place.name };
}
/** At most this many places per "locate" call (the browser sends the missing ones in batches). */
export const LOCATE_BATCH = 10;

/**
 * REQ §13.175 (e): where a place is, read from the same Routes API the estimate uses — the route from home to the
 * place's name ends at the place (`legs[0].endLocation`). No other Google API has to be enabled.
 */
async function locate(deps: RouteDependencies, origin: RoutePlace, place: RoutePlace): Promise<{ lat: number; lng: number } | null> {
  const googleResponse = await deps.fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': deps.apiKey, 'X-Goog-FieldMask': 'routes.legs.endLocation' },
    body: JSON.stringify({ origin: waypoint(origin), destination: { address: place.name },
      travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE', regionCode: 'IL', units: 'METRIC' }),
    signal: AbortSignal.timeout(15000),
  });
  if (!googleResponse.ok) return null;
  const latLng = (await googleResponse.json())?.routes?.[0]?.legs?.[0]?.endLocation?.latLng;
  const lat = Number(latLng?.latitude);
  const lng = Number(latLng?.longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 } : null;
}

/** The drive between two places with typical traffic at a quiet weekday hour (REQ item 249 d). */
async function computeRoute(deps: RouteDependencies, origin: RoutePlace, destination: RoutePlace):
  Promise<{ distance_km: number; travel_minutes: number } | 'failed' | 'not_found'> {
  const googleResponse = await deps.fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': deps.apiKey,
      'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration' },
    body: JSON.stringify({ origin: waypoint(origin), destination: waypoint(destination),
      travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE', departureTime: quietWeekdayDeparture((deps.now ?? (() => new Date()))()),
      regionCode: 'IL', units: 'METRIC' }),
    signal: AbortSignal.timeout(15000),
  });
  if (!googleResponse.ok) return 'failed';
  const result = await googleResponse.json();
  const route = result?.routes?.[0];
  if (!route) return 'not_found';
  const seconds = typeof route.duration === 'string' && /^\d+(\.\d+)?s$/.test(route.duration)
    ? Number(route.duration.slice(0, -1)) : NaN;
  if (typeof route.distanceMeters !== 'number' || !Number.isFinite(route.distanceMeters)
    || route.distanceMeters < 0 || !Number.isFinite(seconds)) return 'failed';
  return { distance_km: Math.round(route.distanceMeters / 100) / 10, travel_minutes: Math.ceil(seconds / 60) };
}

/** Runs `work` over `items` with at most `limit` in flight; results in input order. */
async function inBatches<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await work(items[i]!); }
  });
  await Promise.all(lanes);
  return out;
}

/**
 * REQ item 290: after a week's request window closes, app.tick() asks for its places once — the list places it uses
 * that have no coordinates are located, then every consecutive pair with no stored drive is asked (the located
 * coordinates first). Everything Google answered is written in one call; a place or pair Google cannot find is left
 * for the next week. Machine codes only.
 */
async function refreshWeek(deps: RouteDependencies, weekly: WeeklyDependencies, departmentId: string, weekStart: string): Promise<Response> {
  const todo = await weekly.todo(departmentId, weekStart);
  if (!todo.home) return failure('home_not_configured', 422);
  const home = todo.home;
  const located = (await inBatches(todo.locate, WEEKLY_CONCURRENCY, async (place) => {
    const at = await locate(deps, home, { name: place.name, lat: null, lng: null }).catch(() => null);
    return at ? { id: place.id, ...at } : null;
  })).filter((x): x is { id: string; lat: number; lng: number } => x !== null);
  const at = new Map(located.map((l) => [l.id, l]));
  const withAt = (p: WeekPlace): RoutePlace => ({ name: p.name, lat: p.lat ?? at.get(p.id)?.lat ?? null, lng: p.lng ?? at.get(p.id)?.lng ?? null });
  const routes = (await inBatches(todo.pairs, WEEKLY_CONCURRENCY, async (pair) => {
    const route = await computeRoute(deps, withAt(pair.from), withAt(pair.to)).catch(() => 'failed' as const);
    return typeof route === 'object' ? { from_id: pair.from.id, to_id: pair.to.id, ...route } : null;
  })).filter((x): x is { from_id: string; to_id: string; distance_km: number; travel_minutes: number } => x !== null);
  const stored = await weekly.store(departmentId, located, routes);
  return response({ asked: { locate: todo.locate.length, pairs: todo.pairs.length },
    found: { locate: located.length, pairs: routes.length }, stored });
}

/** No writes on the browser path: a coordinator reviews the estimate (or the located places) and the app saves them. */
export async function handleDestinationRoute(req: Request, deps: RouteDependencies): Promise<Response> {
  if (req.method === 'OPTIONS') return response({ ok: true });
  if (req.method !== 'POST') return failure('method_not_allowed', 405);
  try {
    const cronSecret = req.headers.get('x-cron-secret');
    if (cronSecret !== null) {
      if (!deps.weekly || !deps.weekly.verifyCron(cronSecret)) return failure('not_authorized', 401);
      let cronBody: unknown;
      try { cronBody = await req.json(); } catch { return failure('invalid_request', 400); }
      const { mode, department_id: dept, week_start: week } = (cronBody ?? {}) as Record<string, unknown>;
      if (mode !== 'refresh_week' || typeof dept !== 'string' || !uuid.test(dept)
        || typeof week !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(week)) return failure('invalid_request', 400);
      if (!deps.apiKey) return failure('maps_not_configured', 503);
      return await refreshWeek(deps, deps.weekly, dept, week);
    }
    const jwt = bearerToken(req);
    if (!jwt || !(await deps.authenticate(jwt))) return failure('not_authorized', 401);
    let body: unknown;
    try { body = await req.json(); } catch { return failure('invalid_request', 400); }
    if (!body || typeof body !== 'object') return failure('invalid_request', 400);
    const { department_id: departmentId, destination_id: destinationId, mode, destination_ids: destinationIds } = body as Record<string, unknown>;
    if (mode === 'locate') {
      if (typeof departmentId !== 'string' || !uuid.test(departmentId) || !Array.isArray(destinationIds) || !destinationIds.length
        || destinationIds.length > LOCATE_BATCH || !destinationIds.every((id) => typeof id === 'string' && uuid.test(id))) return failure('invalid_request', 400);
      if (!(await deps.canManage(jwt, departmentId))) return failure('not_authorized', 403);
      if (!deps.apiKey) return failure('maps_not_configured', 503);
      const results = [];
      for (const id of destinationIds as string[]) {
        const { origin, destination } = await deps.loadPlaces(jwt, departmentId, id);
        if (!origin) return failure('home_not_configured', 422);
        const at = destination ? await locate(deps, origin, destination) : null;
        results.push(at ? { id, ...at } : { id, error: destination ? 'not_found' : 'destination_not_found' });
      }
      return response({ results });
    }
    if (typeof departmentId !== 'string' || !uuid.test(departmentId)
      || typeof destinationId !== 'string' || !uuid.test(destinationId)) return failure('invalid_request', 400);
    if (!(await deps.canManage(jwt, departmentId))) return failure('not_authorized', 403);
    const { origin, destination } = await deps.loadPlaces(jwt, departmentId, destinationId);
    if (!origin) return failure('home_not_configured', 422);
    if (!destination) return failure('destination_not_found', 404);
    if (!deps.apiKey) return failure('maps_not_configured', 503);
    const route = await computeRoute(deps, origin, destination);
    if (route === 'failed') return failure('maps_request_failed', 502);
    if (route === 'not_found') return failure('route_not_found', 422);
    return response(route);
  } catch {
    // Never forward upstream error bodies, keys, or infrastructure details.
    return failure('maps_request_failed', 502);
  }
}
