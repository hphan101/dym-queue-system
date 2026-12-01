create table public.registration_note_locks (
  registration_id uuid primary key references public.registrations(id) on delete cascade,
  editor_id uuid not null,
  token uuid not null,
  expires_at timestamptz not null
);

alter table public.registration_note_locks enable row level security;
revoke all on public.registration_note_locks from public, anon, authenticated;
create index registration_note_locks_expires_at_idx on public.registration_note_locks (expires_at);

create function public.get_registration_note_locks(p_branch_id uuid, p_queue_date date)
returns setof uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.require_permission('registrations', 'update');
  if not coalesce(public.can_access_branch(p_branch_id), false) then
    raise exception using errcode = '42501', message = 'ACCESS_DENIED';
  end if;

  return query
    select l.registration_id
    from public.registration_note_locks l
    join public.registrations r on r.id = l.registration_id
    where l.expires_at > now() and r.branch_id = p_branch_id and r.queue_date = p_queue_date;
end;
$$;

create function public.set_registration_note_lock(p_registration_id uuid, p_token uuid, p_action text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_editor uuid := auth.uid();
  v_branch uuid;
  v_note text;
begin
  if v_editor is null or p_token is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  if p_action = 'release' then
    delete from public.registration_note_locks
      where registration_id = p_registration_id and editor_id = v_editor and token = p_token;
    return null;
  end if;

  perform public.require_permission('registrations', 'update');
  -- Serialize acquisition with saves of the same note, including saves from older clients.
  select r.branch_id, r.reception_note into v_branch, v_note
    from public.registrations r where r.id = p_registration_id for update;
  if not found or not coalesce(public.can_access_branch(v_branch), false) then
    raise exception using errcode = '42501', message = 'ACCESS_DENIED';
  end if;

  if p_action = 'renew' then
    update public.registration_note_locks set expires_at = clock_timestamp() + interval '60 seconds'
      where registration_id = p_registration_id and editor_id = v_editor and token = p_token
        and expires_at > clock_timestamp();
  elsif p_action = 'acquire' then
    insert into public.registration_note_locks as l (registration_id, editor_id, token, expires_at)
    values (p_registration_id, v_editor, p_token, clock_timestamp() + interval '60 seconds')
    on conflict (registration_id) do update
      set editor_id = excluded.editor_id, token = excluded.token, expires_at = excluded.expires_at
      where l.expires_at <= clock_timestamp() or (l.editor_id = v_editor and l.token = p_token);
  else
    raise exception using errcode = '22023', message = 'INVALID_NOTE_LOCK_ACTION';
  end if;

  if not found then
    return null;
  end if;
  return v_note;
end;
$$;

drop function public.update_registration_reception_note(uuid, text, text);

create function public.update_registration_reception_note(
  p_registration_id uuid,
  p_note text,
  p_expected_note text,
  p_lock_token uuid default null
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_editor uuid := auth.uid();
  v_branch uuid;
  v_saved_note text;
  v_note text := btrim(coalesce(p_note, ''));
  v_lock public.registration_note_locks%rowtype;
begin
  perform public.require_permission('registrations', 'update');
  if v_editor is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if char_length(v_note) > 500 then
    raise exception using errcode = '22001', message = 'NOTE_TOO_LONG';
  end if;

  select r.branch_id, r.reception_note into v_branch, v_saved_note
    from public.registrations r where r.id = p_registration_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'REGISTRATION_NOT_FOUND';
  end if;
  if not coalesce(public.can_access_branch(v_branch), false) then
    raise exception using errcode = '42501', message = 'ACCESS_DENIED';
  end if;

  select * into v_lock from public.registration_note_locks
    where registration_id = p_registration_id and expires_at > clock_timestamp();
  -- Older clients can still save while no edit is locked during the frontend rollout.
  if (found or p_lock_token is not null)
    and (p_lock_token is null or v_lock.token is distinct from p_lock_token or v_lock.editor_id is distinct from v_editor) then
    raise exception using errcode = 'PT409', message = 'NOTE_LOCK_REQUIRED';
  end if;

  if v_saved_note is distinct from p_expected_note and v_saved_note is distinct from v_note then
    raise exception using errcode = '40001', message = 'NOTE_CHANGED';
  end if;
  if v_saved_note is distinct from v_note then
    update public.registrations set reception_note = v_note, updated_at = now()
      where id = p_registration_id;
    insert into public.audit_logs (branch_id, actor_id, action, entity_type, entity_id)
      values (v_branch, v_editor, 'registration.note_updated', 'registration', p_registration_id);
  end if;
  return v_note;
end;
$$;

revoke all on function public.get_registration_note_locks(uuid, date) from public, anon;
revoke all on function public.set_registration_note_lock(uuid, uuid, text) from public, anon;
revoke all on function public.update_registration_reception_note(uuid, text, text, uuid) from public, anon;
grant execute on function public.get_registration_note_locks(uuid, date) to authenticated;
grant execute on function public.set_registration_note_lock(uuid, uuid, text) to authenticated;
grant execute on function public.update_registration_reception_note(uuid, text, text, uuid) to authenticated;
