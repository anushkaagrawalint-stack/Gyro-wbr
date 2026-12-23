-- One-time password-reset codes for the /forgot flow.
-- The raw 6-digit code is never stored: only sha256(code | pepper), where the pepper is
-- PASSWORD_VAULT_KEY (or SESSION_SECRET). A row is single-use (used_at), short-lived
-- (expires_at, 10 minutes) and capped at a few wrong guesses (attempts).
-- resetStore.ts creates this on first use; this file is the canonical DDL.
CREATE TABLE IF NOT EXISTS public.password_resets (
  id          uuid        PRIMARY KEY,
  user_id     uuid        NOT NULL,
  email       text        NOT NULL,
  code_hash   text        NOT NULL,
  expires_at  timestamptz NOT NULL,
  attempts    integer     NOT NULL DEFAULT 0,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Throttle lookups (requests per user in a window, and the newest active code) read by this index.
CREATE INDEX IF NOT EXISTS password_resets_user_created_idx
  ON public.password_resets (user_id, created_at DESC);
