import type { Role, ViewTier } from '../types';

/**
 * The five access roles and what each may do. One `canX(role)` helper per capability, plus the
 * assignment guards. Every rule here is enforced server-side (in the API routes and people.ts);
 * the UI uses the same helpers to hide what a person cannot do, but UI hiding is never the security.
 *
 *   Capability            Kutlerri  Super  Corporate  Franchise  General
 *   Open admin panel         Y     Y(budget/  Y(budget)    N         N
 *                                   users)
 *   Manage users             Y        Y        N         N         N
 *   Edit mappings            Y        N        N         N         N
 *   Edit budget              Y        Y        Y         N         N
 *   Edit locations/data      Y        N        N         N         N
 *   View stored passwords    Y        N        N         N         N
 *   Location-scoped          N        N        N         Y         Y
 *
 * Super Admin and below only ever see Budget and Users in the admin panel; every other
 * screen (weeks, catering, delivery apps, mapping, locations, formatting) is Kutlerri Admin only.
 */
export const ROLES: Role[] = ['kutlerri_admin', 'super_admin', 'corporate_admin', 'franchise_mgr', 'general_mgr'];

export const ROLE_LABEL: Record<Role, string> = {
  kutlerri_admin: 'Kutlerri Admin',
  super_admin: 'Super Admin',
  corporate_admin: 'Corporate Admin',
  franchise_mgr: 'Franchise Manager',
  general_mgr: 'General Manager',
};

/** How a role maps to the dashboard's legacy view tier (what the ported src/dashboard/* modules read). */
export function tierOf(role: Role): ViewTier {
  if (role === 'kutlerri_admin' || role === 'super_admin') return 'admin';
  if (role === 'corporate_admin') return 'client';
  return 'location'; // franchise_mgr, general_mgr
}

// --- capabilities ---
export const isLocationScoped = (r: Role): boolean => r === 'franchise_mgr' || r === 'general_mgr';
export const canOpenAdmin = (r: Role): boolean => !isLocationScoped(r);
export const canManageUsers = (r: Role): boolean => r === 'kutlerri_admin' || r === 'super_admin';
/** Weeks, catering, delivery apps, formatting - the general data/config screens. Kutlerri Admin only. */
export const canManageData = (r: Role): boolean => r === 'kutlerri_admin';
export const canEditLocations = (r: Role): boolean => r === 'kutlerri_admin';
export const canEditMappings = (r: Role): boolean => r === 'kutlerri_admin';
export const canEditBudget = (r: Role): boolean => r === 'kutlerri_admin' || r === 'super_admin' || r === 'corporate_admin';
export const canViewPasswords = (r: Role): boolean => r === 'kutlerri_admin';

// --- assignment guards ---
/** Which roles an actor may give to someone else. Nobody mints a Kutlerri Admin through the panel. */
export function assignableRoles(actor: Role): Role[] {
  if (actor === 'kutlerri_admin') return ['super_admin', 'corporate_admin', 'franchise_mgr', 'general_mgr'];
  if (actor === 'super_admin') return ['corporate_admin', 'franchise_mgr', 'general_mgr']; // can only assign below itself
  return [];
}

/** May the actor edit (or delete) a person who currently holds `target`? */
export function canEditUser(actor: Role, target: Role): boolean {
  if (!canManageUsers(actor)) return false;
  if (actor === 'kutlerri_admin') return true; // a Kutlerri Admin may act on every account, including other Kutlerri Admins
  // a Super Admin manages the lower roles only - never a Kutlerri Admin or another Super Admin
  return target !== 'kutlerri_admin' && target !== 'super_admin';
}
export const canDeleteUser = canEditUser; // same rule for delete

/** The role an existing (migrated) account should hold: the one designated Kutlerri Admin email -> Kutlerri Admin, everyone else -> Super Admin. */
export function roleForMigratedEmail(email: string, kutlerriAdminEmail: string): Role {
  return email.trim().toLowerCase() === kutlerriAdminEmail.trim().toLowerCase() ? 'kutlerri_admin' : 'super_admin';
}
