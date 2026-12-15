-- Roster readers (overview, clinic, onsite, settlement) need personnel names and costs,
-- but national ID and practicing certificate numbers are only for the personnel permission.
revoke select on public.medical_personnel from authenticated;
-- Keep in sync with the table: a column missing here is unreadable to staff.
grant select (
  id, personnel_code, full_name, role_type, phone_number, email, fixed_cost,
  is_active, created_at, updated_at, specialties
) on public.medical_personnel to authenticated;

create or replace function public.get_personnel_identity()
returns table (id uuid, identity_number text, practicing_certificate text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.identity_number, p.practicing_certificate
  from public.medical_personnel p
  where public.has_permission('personnel');
$$;

revoke execute on function public.get_personnel_identity() from public, anon;
grant execute on function public.get_personnel_identity() to authenticated;
