-- RLS does not apply to TRUNCATE, and visitors who are not signed in never use these tables.
revoke all on
  public.clinic_rooms,
  public.medical_personnel,
  public.roster_assignments,
  public.roster_daily_room_overrides,
  public.roster_position_templates,
  public.roster_schedules,
  public.roster_setup_links
from anon;

revoke truncate, references, trigger on
  public.clinic_rooms,
  public.medical_personnel,
  public.roster_assignments,
  public.roster_daily_room_overrides,
  public.roster_position_templates,
  public.roster_schedules,
  public.roster_setup_links
from authenticated;

-- The Auth admin API can only sign out a session whose token it holds, so a locked account or
-- a reset password needs this to end every other session of that account.
create function public.revoke_staff_sessions(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from auth.sessions where user_id = p_user_id;
end;
$$;

revoke all on function public.revoke_staff_sessions(uuid) from public, anon, authenticated;
grant execute on function public.revoke_staff_sessions(uuid) to service_role;
