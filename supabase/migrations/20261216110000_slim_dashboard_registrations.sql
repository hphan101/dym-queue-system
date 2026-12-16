-- The reception dashboard reloads the whole day on every queue call at every desk, and it
-- downloaded each customer's full TT25 data (medical history included) only to show print badges.
-- Printing fetches fresh details separately, so the dashboard now gets just the print flags.
-- Same signature and grants; the reception view permission check is kept.
create or replace function public.get_dashboard_registrations(
  p_branch_code text,
  p_queue_date date
)
returns table (
  id uuid,
  queue_date date,
  queue_number integer,
  registered_at timestamptz,
  full_name text,
  birth_date date,
  gender text,
  phone_number text,
  company_name text,
  first_called_at timestamptz,
  tt25_data jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_branch_id uuid;
begin
  perform public.require_permission('reception', 'view');

  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  if p_queue_date is null then
    raise exception using errcode = '22004', message = 'QUEUE_DATE_REQUIRED';
  end if;

  select b.id
  into v_branch_id
  from public.branches b
  where b.code = lower(trim(p_branch_code))
    and b.is_active;

  if v_branch_id is null or not public.can_access_branch(v_branch_id) then
    raise exception using errcode = '42501', message = 'ACCESS_DENIED';
  end if;

  return query
  select
    r.id,
    r.queue_date,
    r.queue_number,
    r.registered_at,
    r.full_name,
    r.birth_date,
    r.gender,
    r.phone_number,
    r.company_name,
    r.first_called_at,
    jsonb_strip_nulls(jsonb_build_object(
      'printedConsent', r.tt25_data -> 'printedConsent',
      'printedTT25', r.tt25_data -> 'printedTT25'
    )) as tt25_data
  from public.registrations r
  where r.branch_id = v_branch_id
    and r.queue_date = p_queue_date
    and r.state = 'active'
  order by r.queue_number asc;
end;
$$;
