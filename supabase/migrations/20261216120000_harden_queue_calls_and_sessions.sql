-- 1. Deleting a staff account keeps the queue call history; the caller becomes unknown.
alter table public.queue_calls alter column called_by drop not null;
alter table public.queue_calls drop constraint if exists queue_calls_called_by_fkey;
alter table public.queue_calls
  add constraint queue_calls_called_by_fkey
  foreign key (called_by) references auth.users(id) on delete set null;

-- 2 and 3 patch the live definitions, so the permission check injected by
-- 20261113150000 and every other later change stay in place.
do $$
declare
  f record;
  definition text;
  patched text;
begin
  -- 2. "Call next" no longer skips rows that are briefly locked (for example by a
  -- bulk print-status update). Callers of one branch take turns instead.
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'call_next_queue'
  loop
    definition := pg_get_functiondef(f.oid);
    patched := replace(definition, 'for update skip locked', 'for update');
    patched := replace(patched,
      E'v_today := (v_called_at at time zone v_branch.timezone)::date;\n',
      E'v_today := (v_called_at at time zone v_branch.timezone)::date;\n'
      || E'  perform pg_advisory_xact_lock(hashtextextended(''queue-call:'' || v_branch.id::text, 0));\n');
    if patched = definition or patched !~ 'queue-call:' or patched ~ 'skip locked' then
      raise exception 'Cannot patch call_next_queue';
    end if;
    execute patched;
  end loop;

  -- 3. "Recall" does nothing when the number on the display is from an earlier day.
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'recall_current_queue'
  loop
    definition := pg_get_functiondef(f.oid);
    patched := replace(definition,
      E'if not found or v_display.registration_id is null then\n    return;\n  end if;\n',
      E'if not found or v_display.registration_id is null\n'
      || E'    or v_display.queue_date <> (v_called_at at time zone v_branch.timezone)::date then\n'
      || E'    return;\n  end if;\n');
    if patched = definition then
      raise exception 'Cannot patch recall_current_queue';
    end if;
    execute patched;
  end loop;
end $$;

-- 4. A retry after a lost response gets its receipt back even if the session
-- expired in between; the replay check now runs before the expiry check.
create or replace function public.issue_registration_with_session(
  p_session_hash text,
  p_request_hash text,
  p_branch_code text,
  p_full_name text,
  p_birth_date date,
  p_gender text,
  p_phone_number text,
  p_identity_document text,
  p_company_name text,
  p_province text,
  p_ward text,
  p_address_detail text,
  p_fingerprint text,
  p_cooldown_seconds integer default 600,
  p_tt25_data jsonb default '{}'::jsonb
)
returns table (
  registration_id uuid,
  queue_number text,
  queue_date date,
  registered_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.registration_access_sessions%rowtype;
  v_issued record;
begin
  if p_request_hash is null or p_request_hash !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = '42501', message = 'REGISTRATION_SESSION_INVALID';
  end if;
  select s.* into v_session
  from public.registration_access_sessions s
  where s.token_hash = p_session_hash
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'REGISTRATION_SESSION_INVALID';
  end if;

  -- A retry after a lost response returns the receipt without issuing another number.
  if v_session.registration_id is not null then
    if v_session.request_hash is distinct from p_request_hash then
      raise exception using errcode = '42501', message = 'REGISTRATION_SESSION_USED';
    end if;
    return query select r.id, lpad(r.queue_number::text, 4, '0'), r.queue_date, r.registered_at
    from public.registrations r where r.id = v_session.registration_id;
    return;
  end if;

  if v_session.expires_at <= clock_timestamp() then
    raise exception using errcode = '42501', message = 'REGISTRATION_SESSION_EXPIRED';
  end if;

  if not exists (
    select 1 from public.branches b
    where b.id = v_session.branch_id and b.is_active
      and b.code = lower(trim(p_branch_code))
  ) then
    raise exception using errcode = '42501', message = 'REGISTRATION_SESSION_INVALID';
  end if;

  select * into v_issued from public.issue_registration(
    p_branch_code, p_full_name, p_birth_date, p_gender, p_phone_number,
    p_identity_document, p_company_name, p_province, p_ward, p_address_detail,
    p_fingerprint, p_cooldown_seconds, p_tt25_data
  );

  update public.registration_access_sessions
  set registration_id = v_issued.registration_id, request_hash = p_request_hash
  where token_hash = p_session_hash;

  return query select v_issued.registration_id, v_issued.queue_number,
    v_issued.queue_date, v_issued.registered_at;
end;
$$;

-- 5. Device cooldowns were replaced by the per-document limit in 20261121110000.
drop table if exists public.registration_cooldowns;
