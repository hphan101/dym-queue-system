-- The same limits as the forms, for imports and direct API calls. NOT VALID leaves existing rows unchecked.
alter table public.clinic_rooms
  add constraint clinic_rooms_name_length check (char_length(room_name) <= 200) not valid;
alter table public.roster_daily_room_overrides
  add constraint roster_daily_room_name_length check (char_length(custom_room_name) <= 200) not valid;
alter table public.medical_personnel
  add constraint medical_personnel_text_length check (
    char_length(full_name) <= 200 and char_length(personnel_code) <= 50) not valid;
alter table public.roster_assignments
  add constraint roster_assignments_position_length check (char_length(position_label) <= 200) not valid;
-- Set-up and extra days append a suffix to the 80-character code from the form.
alter table public.roster_schedules
  add constraint roster_schedules_text_length check (
    char_length(campaign_code) <= 120 and char_length(company_name) <= 300 and char_length(contact_person) <= 300
    and char_length(company_address) <= 1000 and char_length(notes) <= 2000) not valid;
