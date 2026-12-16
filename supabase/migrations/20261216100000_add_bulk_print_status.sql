-- Bulk printing marked each customer with its own request, so printing 100 forms sent 100 RPCs.
-- This marks them in one call and one transaction. It runs as the caller and reuses the
-- single-row function, so auth, branch scope and the printing permission stay in one place.
create or replace function public.update_registrations_print_status(
  p_registration_ids uuid[],
  p_printed_consent boolean default null,
  p_printed_tt25 boolean default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if coalesce(cardinality(p_registration_ids), 0) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'INVALID_DATA';
  end if;

  foreach v_id in array p_registration_ids loop
    perform public.update_registration_print_status(v_id, p_printed_consent, p_printed_tt25);
  end loop;
end;
$$;

revoke all on function public.update_registrations_print_status(uuid[], boolean, boolean) from public, anon;
grant execute on function public.update_registrations_print_status(uuid[], boolean, boolean) to authenticated;
