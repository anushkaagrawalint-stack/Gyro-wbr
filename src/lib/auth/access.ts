import type { PublicPerson, Role } from '../types';
import { canManageUsers, canOpenAdmin, isLocationScoped } from './roles';

export const ALL_TABS = ['Scorecard', 'Overview', 'Revenue Channels', 'Discounts', 'Reviews & Ratings', '3rd Party Delivery', 'Loyalty', 'Marketing', 'Catering', 'Location'] as const;

/** Tabs a role may see. The Admin tab is added for anyone who can open the admin panel. */
export function tabsFor(role: Role): string[] {
  return canOpenAdmin(role) ? [...ALL_TABS, 'Admin'] : [...ALL_TABS];
}

/**
 * Locations a person may see, in the configured order.
 * `visible` = locations that are not hidden. Everyone sees all of them except the location-scoped
 * roles (Franchise / General Manager), who see only their assigned stores.
 */
export function allowedLocations(p: Pick<PublicPerson, 'role' | 'locations'>, visible: string[]): string[] {
  if (!isLocationScoped(p.role)) return visible;
  const mine = new Set(p.locations);
  return visible.filter((l) => mine.has(l));
}

/** A person who manages users (Kutlerri or Super Admin). */
export function isAdmin(p: { role: Role } | null | undefined): boolean {
  return !!p && canManageUsers(p.role);
}
