-- Sipurai Beta Waitlist (double opt-in, hard-delete unsubscribe).
-- NOT APPLIED automatically by this branch.
-- Apply manually on Sipurai's Supabase database AFTER a verified backup.
-- Rollback: migrations/rollbacks/20261231_waitlist_signups.rollback.sql
--
-- Privacy contract:
--   * Stores parent email only (no raw IP, no name, no phone, no child details).
--   * Tokens are stored as SHA-256 hex digests only (never plaintext).
--   * Unsubscribe permanently deletes the row (no unsubscribed status/column).
--   * Pending rows unconfirmed after 30 days should be purged periodically:
--       DELETE FROM public.waitlist_signups
--       WHERE status = 'pending' AND created_at < now() - interval '30 days';

CREATE TABLE IF NOT EXISTS public.waitlist_signups (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                  text NOT NULL,
  status                 text NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending', 'confirmed')),
  confirm_token_hash     text,
  confirm_expires_at     timestamptz,
  unsubscribe_token_hash text NOT NULL,
  last_email_sent_at     timestamptz,
  sending_started_at     timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  confirmed_at           timestamptz,
  locale                 text NOT NULL DEFAULT 'he',
  source                 text,
  CONSTRAINT waitlist_signups_email_normalized
    CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  CONSTRAINT waitlist_signups_source_len
    CHECK (source IS NULL OR char_length(source) <= 120)
);

ALTER TABLE public.waitlist_signups
  ADD COLUMN IF NOT EXISTS sending_started_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_email_uidx
  ON public.waitlist_signups (email);

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_confirm_token_uidx
  ON public.waitlist_signups (confirm_token_hash)
  WHERE confirm_token_hash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_unsubscribe_token_uidx
  ON public.waitlist_signups (unsubscribe_token_hash);

CREATE INDEX IF NOT EXISTS waitlist_signups_status_created_idx
  ON public.waitlist_signups (status, created_at);

CREATE INDEX IF NOT EXISTS waitlist_signups_last_email_sent_idx
  ON public.waitlist_signups (last_email_sent_at)
  WHERE last_email_sent_at IS NOT NULL;

-- Atomic daily send counter (counts every outbound send attempt, including resends).
CREATE TABLE IF NOT EXISTS public.waitlist_daily_email_counts (
  day_utc    date PRIMARY KEY,
  sent_count integer NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Atomically claim one daily email slot before calling Resend.
CREATE OR REPLACE FUNCTION public.waitlist_claim_daily_email_slot(
  p_day date,
  p_cap integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_new_count integer;
BEGIN
  IF p_cap IS NULL OR p_cap < 1 THEN
    RETURN false;
  END IF;

  INSERT INTO public.waitlist_daily_email_counts (day_utc, sent_count, updated_at)
  VALUES (p_day, 1, now())
  ON CONFLICT (day_utc) DO UPDATE
    SET sent_count = public.waitlist_daily_email_counts.sent_count + 1,
        updated_at = now()
    WHERE public.waitlist_daily_email_counts.sent_count < p_cap
  RETURNING sent_count INTO v_new_count;

  RETURN v_new_count IS NOT NULL;
END;
$$;

-- Atomically claim an in-flight resend for a pending row and rotate its confirm token.
CREATE OR REPLACE FUNCTION public.waitlist_claim_pending_send(
  p_id uuid,
  p_confirm_token_hash text,
  p_confirm_expires_at timestamptz,
  p_now timestamptz,
  p_cooldown_cutoff timestamptz,
  p_lock_cutoff timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_updated integer;
BEGIN
  UPDATE public.waitlist_signups
     SET confirm_token_hash = p_confirm_token_hash,
         confirm_expires_at = p_confirm_expires_at,
         sending_started_at = p_now
   WHERE id = p_id
     AND status = 'pending'
     AND (sending_started_at IS NULL OR sending_started_at <= p_lock_cutoff)
     AND (
       last_email_sent_at IS NULL
       OR last_email_sent_at <= p_cooldown_cutoff
       OR confirm_expires_at IS NULL
       OR confirm_expires_at <= p_now
     );

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$$;

-- Server-only access via service_role. RLS enabled with zero public policies.
ALTER TABLE public.waitlist_signups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.waitlist_signups FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.waitlist_signups TO service_role;

ALTER TABLE public.waitlist_daily_email_counts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.waitlist_daily_email_counts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.waitlist_daily_email_counts TO service_role;

REVOKE ALL ON FUNCTION public.waitlist_claim_daily_email_slot(date, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_claim_daily_email_slot(date, integer) TO service_role;

REVOKE ALL ON FUNCTION public.waitlist_claim_pending_send(uuid, text, timestamptz, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_claim_pending_send(uuid, text, timestamptz, timestamptz, timestamptz, timestamptz) TO service_role;
