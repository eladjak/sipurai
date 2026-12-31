-- Rollback of 20261231_waitlist_signups.sql.
-- Export confirmed rows first if you need to preserve the waitlist.
DROP INDEX IF EXISTS public.waitlist_signups_last_email_sent_idx;
DROP TABLE IF EXISTS public.waitlist_signups;
