-- Users table for the WBR dashboard login and admin panel.
-- Target: database gyro_toast_pipeline (the same Postgres the shared budget uses), schema public.
--
-- role (the app's five access roles; capabilities live in src/lib/auth/roles.ts):
--   kutlerri_admin   -> everything, incl. editing mappings and viewing stored passwords (internal @kutlerri.ai)
--   super_admin      -> manage users, edit budget and locations/data; cannot edit mappings or view passwords
--   corporate_admin  -> admin panel, budget only
--   franchise_mgr    -> location-scoped, only the stores listed in "locations"
--   general_mgr      -> location-scoped, only the stores listed in "locations"
--
-- Passwords: a salted scrypt hash (password_salt + password_hash) is what logins are checked against.
-- password_sealed is an optional reversible copy (AES-256-GCM) so an admin can look a password up; it is
-- only written when PASSWORD_VAULT_KEY is set, and is null otherwise. See src/lib/auth/password.ts.
--
-- The application creates this table on first use (src/lib/auth/peopleStore.ts) with the same shape; this
-- file is the canonical DDL and is safe to run by hand against a fresh database.

CREATE TABLE IF NOT EXISTS public.users_wbr (
  id               uuid        PRIMARY KEY,                  -- supplied by the app (crypto.randomUUID)
  name             text        NOT NULL,
  email            text        NOT NULL,
  password_salt    text        NOT NULL,
  password_hash    text        NOT NULL,
  password_sealed  text,                                     -- reversible copy; null when no vault key
  locations        text[]      NOT NULL DEFAULT '{}',        -- only used for franchise_mgr / general_mgr: the stores they may see
  role             text        NOT NULL CHECK (role IN ('kutlerri_admin', 'super_admin', 'corporate_admin', 'franchise_mgr', 'general_mgr')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_update      timestamptz NOT NULL DEFAULT now(),
  last_login       timestamptz,                              -- null until the first sign-in
  CONSTRAINT users_wbr_location_has_store CHECK (role NOT IN ('franchise_mgr', 'general_mgr') OR cardinality(locations) > 0)
);

-- one account per email, ignoring upper/lower case
CREATE UNIQUE INDEX IF NOT EXISTS users_wbr_email_lower_uq ON public.users_wbr (lower(email));
