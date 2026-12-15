-- create_onsite_with_setup runs as the caller (security invoker), but authenticated lost EXECUTE on
-- require_permission in 20261120105000, so every HC + set-up creation failed. Check inline instead.
do $$
declare
  v_definition text := pg_get_functiondef('public.create_onsite_with_setup(jsonb,jsonb)'::regprocedure);
  v_old text := $guard$perform public.require_permission('onsite','create');$guard$;
  v_new text := $guard$if not public.has_permission('onsite','create') then raise exception 'PERMISSION_DENIED' using errcode = '42501'; end if;$guard$;
begin
  if strpos(v_definition, v_old) = 0 then
    raise exception 'Expected require_permission guard is missing from create_onsite_with_setup';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$$;
