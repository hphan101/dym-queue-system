-- Full-time staff are paid outside this system, so no day rate is kept for them.
alter table public.medical_personnel
  add column is_full_time boolean not null default false,
  add constraint medical_personnel_full_time_has_no_rate check (not is_full_time or fixed_cost = 0);
grant select (is_full_time) on public.medical_personnel to authenticated;
