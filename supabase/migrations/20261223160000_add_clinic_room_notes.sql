-- One note per room per day, keyed like position_list: "room:<id>" or "override:<id>".
alter table public.roster_schedules
  add column room_notes jsonb not null default '{}'::jsonb
  check (jsonb_typeof(room_notes) = 'object');

-- Changes one key in place, so two people noting different rooms never overwrite each other.
create function public.save_clinic_room_note(p_schedule_id uuid, p_room_key text, p_note text) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  clean_note text := btrim(coalesce(p_note, ''), E' \t\r\n');
begin
  if p_room_key is null or p_room_key !~ '^(room|override):[0-9a-f-]{36}$' or length(clean_note) > 500 then
    raise exception 'INVALID_ROOM_NOTE' using errcode = '22023';
  end if;
  update public.roster_schedules
    set room_notes = case when clean_note = '' then room_notes - p_room_key
      else room_notes || jsonb_build_object(p_room_key, clean_note) end,
      updated_at = now()
    where id = p_schedule_id and schedule_type = 'insite';
  if not found then
    raise exception 'ACCESS_DENIED' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.save_clinic_room_note(uuid, text, text) from public, anon;
grant execute on function public.save_clinic_room_note(uuid, text, text) to authenticated, service_role;
