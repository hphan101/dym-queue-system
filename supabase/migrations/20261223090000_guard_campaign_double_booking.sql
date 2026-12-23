-- A person can hold one assignment per time slot, whole-day and half-day shifts included.
-- Earlier rows that already overlap stay; the check runs when an assignment or date is written.
create function public.require_roster_slot(
  person uuid, target_date date, target_start integer, target_end integer,
  own_assignment uuid, own_schedule uuid
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_roster_availability(person, target_date, target_start, target_end);
  if exists (
    select 1 from public.roster_assignments a
    join public.roster_schedules s on s.id = a.schedule_id
    where a.personnel_id = person and s.schedule_date = target_date
      and a.id is distinct from own_assignment and s.id is distinct from own_schedule
      and coalesce(a.start_minute, case when a.shift_period = 'PM' then 720 else 0 end) < target_end
      and target_start < coalesce(a.end_minute, case when a.shift_period = 'AM' then 720 else 1440 end)
  ) then
    raise exception using errcode = '23P01', message = format('%s đã được xếp trong khung giờ này.',
      coalesce((select full_name from public.medical_personnel where id = person), 'Nhân sự'));
  end if;
end;
$$;

create or replace function public.guard_roster_assignment_time_overlap()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  target_date date;
begin
  select schedule_date into target_date from public.roster_schedules
  where id = new.schedule_id for share;
  perform public.require_roster_slot(new.personnel_id, target_date,
    coalesce(new.start_minute, case when new.shift_period = 'PM' then 720 else 0 end),
    coalesce(new.end_minute, case when new.shift_period = 'AM' then 720 else 1440 end),
    new.id, null);
  return new;
end;
$$;

-- Moving a schedule to another date moves its people too.
create or replace function public.guard_roster_schedule_availability()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  assignment record;
begin
  for assignment in
    select a.personnel_id,
      coalesce(a.start_minute, case when a.shift_period = 'PM' then 720 else 0 end) as starts,
      coalesce(a.end_minute, case when a.shift_period = 'AM' then 720 else 1440 end) as ends
    from public.roster_assignments a where a.schedule_id = old.id
    order by a.personnel_id
  loop
    perform public.require_roster_slot(assignment.personnel_id, new.schedule_date,
      assignment.starts, assignment.ends, null, old.id);
  end loop;
  return new;
end;
$$;

revoke all on function public.require_roster_slot(uuid, date, integer, integer, uuid, uuid)
from public, anon, authenticated, service_role;

-- Clone a campaign in one transaction. People who are busy or inactive are left out and reported.
create function public.create_onsite_with_assignments(p_schedule jsonb, p_assignments jsonb)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  created public.roster_schedules;
  added public.roster_assignments;
  item jsonb;
  person record;
  inserted jsonb := '[]';
  skipped text[] := '{}';
begin
  if p_schedule->>'schedule_type' is null or p_schedule->>'schedule_type' = 'insite' then
    raise exception 'Loại đoàn không hợp lệ.';
  end if;
  if coalesce(btrim(p_schedule->>'campaign_code'), '') = '' or coalesce(btrim(p_schedule->>'company_name'), '') = '' then
    raise exception 'Vui lòng nhập Mã đoàn khám và Tên công ty.';
  end if;
  insert into public.roster_schedules(
    schedule_type, branch_code, schedule_date, campaign_code, company_name, contact_person, company_address, notes,
    default_allowance, position_list, position_order_mode, sales_person, departure_address, setup_onsite_ids
  ) values (
    p_schedule->>'schedule_type', p_schedule->>'branch_code', (p_schedule->>'schedule_date')::date,
    upper(btrim(p_schedule->>'campaign_code')), btrim(p_schedule->>'company_name'),
    coalesce(p_schedule->>'contact_person', ''), coalesce(p_schedule->>'company_address', ''),
    coalesce(p_schedule->>'notes', ''), greatest(0, coalesce((p_schedule->>'default_allowance')::bigint, 0)),
    coalesce(p_schedule->'position_list', '[]'), coalesce(p_schedule->>'position_order_mode', 'alphabetical'),
    coalesce(p_schedule->>'sales_person', ''), coalesce(p_schedule->>'departure_address', ''),
    array(select jsonb_array_elements_text(coalesce(p_schedule->'setup_onsite_ids', '[]')))::uuid[]
  ) returning * into created;

  for item in
    select value from jsonb_array_elements(coalesce(p_assignments, '[]')) order by value->>'personnel_id'
  loop
    select id, full_name, is_active into person
    from public.medical_personnel where id = (item->>'personnel_id')::uuid;
    if person.is_active is not true then
      skipped := skipped || coalesce(person.full_name, 'Nhân sự đã xóa');
      continue;
    end if;
    begin
      insert into public.roster_assignments(
        schedule_id, position_label, personnel_id, shift_period, start_minute, end_minute,
        day_rate_snapshot, base_cost_snapshot, allowance_cost, note, sort_order
      ) values (
        created.id, item->>'position_label', person.id, item->>'shift_period',
        (item->>'start_minute')::integer, (item->>'end_minute')::integer, (item->>'day_rate_snapshot')::bigint,
        coalesce((item->>'base_cost_snapshot')::bigint, 0), coalesce((item->>'allowance_cost')::bigint, 0),
        coalesce(item->>'note', ''), coalesce((item->>'sort_order')::integer, 100)
      ) returning * into added;
      inserted := inserted || to_jsonb(added);
    exception when exclusion_violation then
      skipped := skipped || person.full_name;
    end;
  end loop;

  return jsonb_build_object('schedule', to_jsonb(created), 'insertedAssignments', inserted, 'skippedNames', to_jsonb(skipped));
end;
$$;
revoke all on function public.create_onsite_with_assignments(jsonb, jsonb) from public, anon;
grant execute on function public.create_onsite_with_assignments(jsonb, jsonb) to authenticated, service_role;
