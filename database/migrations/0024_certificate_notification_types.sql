-- =============================================================================
-- 0024 — notification types for medical certificates
--
-- WHY THIS IS A FILE OF ITS OWN
--   `alter type ... add value` may run inside a transaction on PostgreSQL 12+,
--   but the value it adds cannot be USED until that transaction commits.
--   scripts/db-push.mjs runs one transaction per file, so putting these three
--   labels in the same file as the functions that insert them would fail with
--   "unsafe use of new value of enum type". Splitting the file is the fix, and
--   it is the only reason this file exists.
-- =============================================================================

do $$
declare
  v_label text;
begin
  foreach v_label in array array[
    'certificate_requested',
    'certificate_issued',
    'certificate_rejected'
  ]
  loop
    if not exists (
      select 1
        from pg_enum e
        join pg_type t on t.oid = e.enumtypid
       where t.typname = 'notification_type'
         and e.enumlabel = v_label
    ) then
      execute format('alter type public.notification_type add value %L', v_label);
    end if;
  end loop;
end $$;
