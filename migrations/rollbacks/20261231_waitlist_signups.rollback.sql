-- Rollback of 20261231_waitlist_signups.sql.
-- Export confirmed rows first if you need to preserve the waitlist.
DROP FUNCTION IF EXISTS public.waitlist_claim_pending_send(uuid, text, timestamptz, timestamptz, timestamptz, timestamptz);
DROP FUNCTION IF EXISTS public.waitlist_claim_daily_email_slot(date, integer);
DROP TABLE IF EXISTS public.waitlist_daily_email_counts;
DROP INDEX IF EXISTS public.waitlist_signups_last_email_sent_idx;
DROP TABLE IF EXISTS public.waitlist_signups;
