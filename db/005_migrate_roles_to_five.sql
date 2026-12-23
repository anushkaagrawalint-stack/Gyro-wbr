-- Migrate an EXISTING users_wbr table from the old 3-role scheme (admin/client/location) to the
-- five access roles. Fresh databases are created correctly by db/001 and peopleStore.ts; run this
-- only where the table already exists with the old CHECK constraints.
--
-- Mapping: the single Kutlerri Admin email -> kutlerri_admin, everyone else -> super_admin.
-- (Adjust the WHERE email below if your Kutlerri Admin is not admin@kutlerri.ai.)

BEGIN;

-- Old constraints reference the old role names; drop before remapping.
ALTER TABLE public.users_wbr DROP CONSTRAINT IF EXISTS users_wbr_role_check;
ALTER TABLE public.users_wbr DROP CONSTRAINT IF EXISTS users_wbr_location_has_store;

-- Remap existing rows.
UPDATE public.users_wbr SET role = 'kutlerri_admin' WHERE lower(email) = lower('admin@kutlerri.ai');
UPDATE public.users_wbr SET role = 'super_admin', locations = '{}' WHERE role IN ('admin', 'client', 'location');

-- Re-add the constraints with the new vocabulary.
ALTER TABLE public.users_wbr ADD CONSTRAINT users_wbr_role_check
  CHECK (role IN ('kutlerri_admin', 'super_admin', 'corporate_admin', 'franchise_mgr', 'general_mgr'));
ALTER TABLE public.users_wbr ADD CONSTRAINT users_wbr_location_has_store
  CHECK (role NOT IN ('franchise_mgr', 'general_mgr') OR cardinality(locations) > 0);

COMMIT;
