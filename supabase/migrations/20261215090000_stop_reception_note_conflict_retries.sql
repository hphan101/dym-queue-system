-- A stale note requires a new user decision. PostgREST 14 retries SQLSTATE 40001.
do $$
declare
  v_definition text := pg_get_functiondef('public.update_registration_reception_note(uuid,text,text,uuid)'::regprocedure);
  v_old text := $condition$errcode = '40001', message = 'NOTE_CHANGED'$condition$;
  v_new text := $condition$errcode = 'PT409', message = 'NOTE_CHANGED'$condition$;
begin
  if strpos(v_definition, v_old) = 0 then
    raise exception 'Expected NOTE_CHANGED clause is missing from update_registration_reception_note';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$$;
