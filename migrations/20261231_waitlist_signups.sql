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
  created_at             timestamptz NOT NULL DEFAULT now(),
  confirmed_at           timestamptz,
  locale                 text NOT NULL DEFAULT 'he',
  source                 text,
  CONSTRAINT waitlist_signups_email_normalized
    CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  CONSTRAINT waitlist_signups_source_len
    CHECK (source IS NULL OR char_length(source) <= 120)
);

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

-- Server-only access via service_role. RLS enabled with zero public policies.
ALTER TABLE public.waitlist_signups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.waitlist_signups FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.waitlist_signups TO service_role;
