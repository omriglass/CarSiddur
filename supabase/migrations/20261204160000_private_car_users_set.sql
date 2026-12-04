-- PF2 (owner 2026-12-04, performance): `private_car_users` called `may_use_private_car` once per (private car ×
-- department member) pair, plus `member_of` and `is_car_owner` per row - production's third largest total since
-- 26.11 (2,363 calls, 216 ms average, 7 s at worst; ~36 ms on the 4.12 copy with 4 private cars × 44 members).
-- Same answer as one set query: the rule below is `may_use_private_car` written for all pairs at once
-- (private_car_use_scope.sql checks the two agree on every level). `may_use_private_car` stays the rule for
-- single checks.
create or replace function public.private_car_users(p_department uuid, p_week date default null)
returns table (car_id uuid, person_id uuid)
language sql stable security definer
set search_path = public, pg_temp
as $$
  with sadran_weeks as (
    select sa.profile_id from public.sadran_assignments sa
     where sa.department_id = p_department
       and (sa.week_start = p_week
         or (p_week is null and sa.week_start >= (now() at time zone 'Asia/Jerusalem')::date
               - extract(dow from (now() at time zone 'Asia/Jerusalem'))::int))
  )
  select c.id, dm.profile_id
    from public.cars c
    join public.department_members dm on dm.department_id = c.department_id and dm.removed_at is null
    join public.profiles p on p.id = dm.profile_id and p.approval_status = 'approved'
   where c.department_id = p_department and c.type = 'temporary' and c.use_scope <> 'owners'
     and (select public.member_of(p_department))
     and not exists (select 1 from public.car_owners o where o.car_id = c.id and o.profile_id = dm.profile_id)
     and (c.use_scope = 'everyone'
       -- a co-parent of an owner (every level from co_parents up)
       or exists (select 1 from public.car_owners o
                    join public.child_guardians ga on ga.profile_id = o.profile_id
                    join public.children ch on ch.id = ga.child_id and ch.department_id = c.department_id
                    join public.child_guardians gb on gb.child_id = ga.child_id and gb.profile_id = dm.profile_id
                   where o.car_id = c.id)
       -- someone an owner named as their rides' editor
       or (c.use_scope in ('editors', 'sadranim') and exists (
             select 1 from public.car_owners o
               join public.ride_editors e on e.department_id = c.department_id and e.owner_id = o.profile_id
                                         and e.editor_id = dm.profile_id
              where o.car_id = c.id))
       -- a Sadran: permanent, or assigned for the week (no week: this week or later)
       or (c.use_scope = 'sadranim' and (dm.role = 'sadran' or dm.profile_id in (select s.profile_id from sadran_weeks s))))
   order by c.id, dm.profile_id;
$$;
