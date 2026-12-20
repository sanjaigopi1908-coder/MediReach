-- =============================================================================
-- MediReach — 0015: release a slot when its appointment is deleted
-- =============================================================================
-- THE BUG
--
-- availability_slots carries
--     constraint availability_slots_booked_has_appointment
--       check (status <> 'booked' or appointment_id is not null)
-- and appointments.slot_id is declared ON DELETE SET NULL. Deleting an
-- appointment therefore nulls the slot's appointment_id while its status is
-- still 'booked', and the row fails its own check constraint. The delete is
-- refused:
--
--     new row for relation "availability_slots" violates check constraint
--     "availability_slots_booked_has_appointment"
--
-- appointments_sync_slot (0005) is declared `after insert or update of status`
-- and so never sees a DELETE. Nothing releases the slot.
--
-- WHAT IT AFFECTS
--
--   * Hard-deleting a patient or doctor who holds a pending or confirmed
--     appointment — the Supabase admin API, the dashboard's delete-user
--     button, and `deleteUsers` in the integration harness. The failure is
--     what left stray `book-a+…` users behind after a test run: teardown
--     deletes the booking patient first, is refused, and carries on because
--     it discards the error.
--
--   * Worse for a completed or no_show appointment. 0005 deliberately leaves
--     that slot 'booked' with its appointment_id set, so a past consultation
--     is never offered for rebooking. That state is permanent, so the
--     obstruction is permanent too.
--
-- NOT AFFECTED: delete_my_account(). It cancels outstanding appointments
-- first, which fires appointments_sync_slot and releases the slot, and then
-- anonymises the profile rather than deleting the row. The application's own
-- account-closure path was never broken — only deletion from outside it.
--
-- THE FIX
--
-- Release the slot BEFORE the row goes, so the foreign key's SET NULL finds
-- appointment_id already null and the constraint is never violated. Guarded on
-- `appointment_id = old.id` so a slot that has since been rebooked by someone
-- else is left strictly alone.
--
-- Returning the time to inventory is right even for a past appointment:
-- deleting the row destroys the audit trail the 'booked' state existed to
-- protect, and book_appointment() refuses a start time in the past regardless
-- (TC-INT-BOOK-05), so a released past slot cannot be rebooked anyway.
-- =============================================================================

create or replace function public.release_slot_on_appointment_delete()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if old.slot_id is null then
    return old;
  end if;

  update public.availability_slots
     set status = 'open',
         appointment_id = null
   where id = old.slot_id
     and appointment_id = old.id;

  return old;
end;
$$;

drop trigger if exists appointments_release_slot on public.appointments;
create trigger appointments_release_slot
  before delete on public.appointments
  for each row execute function public.release_slot_on_appointment_delete();

comment on function public.release_slot_on_appointment_delete() is
  'Returns a slot to the inventory when its appointment row is deleted. '
  'Without it, ON DELETE SET NULL on appointments.slot_id leaves status = '
  'booked with a null appointment_id, which availability_slots_booked_has_'
  'appointment refuses — making a patient with an appointment undeletable.';
