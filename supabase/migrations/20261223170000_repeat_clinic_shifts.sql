-- Put one person in the same room and hours on many dates. Dates that do not fit are left out and reported.
-- The preview runs the real inserts and undoes them, so it can never disagree with the save.
create function public.repeat_clinic_shift(
  p_branch text, p_room_id uuid, p_personnel_id uuid, p_start integer, p_end integer,
  p_day_rate bigint, p_dates date[], p_preview boolean default false
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  room record;
  day date;
  day_schedule uuid;
  added date[] := '{}';
  skipped jsonb := '[]';
begin
  if coalesce(cardinality(p_dates), 0) not between 1 and 92 then
    raise exception 'Chỉ lặp được tối đa 3 tháng mỗi lần.' using errcode = '22023';
  end if;
  select r.room_name, r.display_order, r.is_active, r.inactive_from into room
  from public.clinic_rooms r where r.id = p_room_id and r.branch_code = p_branch;
  if not found then
    raise exception 'Không tìm thấy phòng.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.medical_personnel p where p.id = p_personnel_id and p.is_active) then
    raise exception 'Nhân sự không còn hoạt động.' using errcode = '22023';
  end if;

  for day in select distinct d from unnest(p_dates) d where d is not null order by d loop
    if not room.is_active or room.inactive_from <= day or exists (
      select 1 from public.roster_daily_room_overrides o
      where o.override_type = 'hide' and o.room_id = p_room_id and o.schedule_date = day
    ) then
      skipped := skipped || jsonb_build_object('date', day, 'reason', 'phòng không mở');
      continue;
    end if;
    begin
      select s.id into day_schedule from public.roster_schedules s
      where s.schedule_type = 'insite' and s.branch_code = p_branch and s.schedule_date = day;
      if day_schedule is null then
        insert into public.roster_schedules(schedule_type, branch_code, schedule_date, campaign_code, company_name)
        values ('insite', p_branch, day, 'INSITE-' || upper(p_branch) || '-' || day,
          case p_branch when 'q1' then 'DYM Quận 1 (D1)' else 'DYM Quận 7 (D7)' end)
        returning id into day_schedule;
      end if;
      insert into public.roster_assignments(schedule_id, room_id, position_label, personnel_id, shift_period,
        start_minute, end_minute, day_rate_snapshot, base_cost_snapshot, sort_order)
      values (day_schedule, p_room_id, room.room_name, p_personnel_id, 'FULL', p_start, p_end, p_day_rate,
        round(p_day_rate::numeric * (p_end - p_start) / 480), room.display_order);
      if p_preview then
        raise exception using errcode = 'RS001';
      end if;
      added := added || day;
    exception
      when sqlstate 'RS001' then
        added := added || day;
      when exclusion_violation then
        skipped := skipped || jsonb_build_object('date', day, 'reason',
          case when sqlerrm like '%khai báo bận%' then 'báo bận hoặc nghỉ' else 'đã có ca trùng giờ' end);
    end;
  end loop;
  return jsonb_build_object('added', to_jsonb(added), 'skipped', skipped);
end;
$$;

-- Remove this shift and the identical ones (same person, room and hours) on later dates.
create function public.delete_clinic_shift_from(p_assignment_id uuid, p_preview boolean default false)
returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  targets uuid[];
  removed integer;
begin
  select array_agg(a.id) into targets
  from public.roster_assignments source
  join public.roster_schedules source_day on source_day.id = source.schedule_id
  join public.roster_assignments a on a.personnel_id = source.personnel_id and a.room_id = source.room_id
    and a.shift_period = source.shift_period
    and a.start_minute is not distinct from source.start_minute
    and a.end_minute is not distinct from source.end_minute
  join public.roster_schedules s on s.id = a.schedule_id and s.schedule_type = 'insite'
    and s.branch_code = source_day.branch_code and s.schedule_date >= source_day.schedule_date
  where source.id = p_assignment_id;
  if p_preview or targets is null then
    return coalesce(cardinality(targets), 0);
  end if;
  delete from public.roster_assignments where id = any(targets);
  get diagnostics removed = row_count;
  -- Row security drops forbidden rows silently; never report a partial delete as done.
  if removed <> cardinality(targets) then
    raise exception 'ACCESS_DENIED' using errcode = '42501';
  end if;
  return removed;
end;
$$;

revoke all on function public.repeat_clinic_shift(text, uuid, uuid, integer, integer, bigint, date[], boolean),
  public.delete_clinic_shift_from(uuid, boolean) from public, anon;
grant execute on function public.repeat_clinic_shift(text, uuid, uuid, integer, integer, bigint, date[], boolean),
  public.delete_clinic_shift_from(uuid, boolean) to authenticated, service_role;
