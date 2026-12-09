import { createClient } from 'npm:@supabase/supabase-js@2';
import { requireEnv, optionalEnv, timingSafeEqual } from '../_shared/env.ts';
import { getServiceRoleClient, getUserFromJwt } from '../_shared/supabaseAdmin.ts';
import { handleDestinationRoute, type WeekTravelTodo } from './handler.ts';

function caller(jwt: string) {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
Deno.serve((req: Request) => handleDestinationRoute(req, {
  authenticate: async (jwt) => !!(await getUserFromJwt(jwt)),
  canManage: async (jwt, departmentId) => {
    const { data, error } = await caller(jwt).rpc('can_manage_operations', { p_department_id: departmentId });
    return !error && data === true;
  },
  loadPlaces: async (jwt, departmentId, destinationId) => {
    const client = caller(jwt);
    const { data: department, error: departmentError } = await client.from('departments')
      .select('home_destination_id').eq('id', departmentId).eq('is_active', true).maybeSingle();
    if (departmentError) throw departmentError;
    if (!department?.home_destination_id) return { origin: null, destination: null };
    const { data: places, error } = await client.from('destinations').select('id,name,lat,lng')
      .eq('department_id', departmentId).in('id', [department.home_destination_id, destinationId]);
    if (error) throw error;
    return {
      origin: places?.find((place) => place.id === department.home_destination_id) ?? null,
      destination: places?.find((place) => place.id === destinationId) ?? null,
    };
  },
  apiKey: optionalEnv('GOOGLE_MAPS_API_KEY'),
  fetch,
  // REQ item 290: app.tick() → pg_net with x-cron-secret, after a week's request window closes
  weekly: {
    verifyCron: (secret) => { const expected = optionalEnv('CRON_SECRET'); return !!expected && timingSafeEqual(secret, expected); },
    todo: async (departmentId, weekStart) => {
      const { data, error } = await getServiceRoleClient().rpc('week_travel_todo', { p_department_id: departmentId, p_week_start: weekStart });
      if (error) throw error;
      return data as WeekTravelTodo;
    },
    store: async (departmentId, locations, routes) => {
      const { data, error } = await getServiceRoleClient().rpc('store_week_travel',
        { p_department_id: departmentId, p_locations: locations, p_routes: routes });
      if (error) throw error;
      return data;
    },
  },
}));
