import type { PublicPerson, Role } from '../types';

export const ALL_TABS = ['Scorecard', 'Overview', 'Revenue Channels', 'Discounts', 'Reviews & Ratings', '3rd Party Delivery', 'Loyalty', 'Marketing', 'Catering', 'Location'] as const;

/** Tabs a role may see. The Admin tab is added for admins only. */
export function tabsFor(role: Role): string[] {
  if (role === 'admin') return [...ALL_TABS, 'Admin'];
  if (role === 'location') return [...ALL_TABS];   // a restaurant login's Marketing tab shows only its own loyalty campaigns (never the Apollo / outreach data); its Scorecard shows its own score and rank
  return [...ALL_TABS, 'Admin'];   // the owner's Admin tab has People & access (owners and managers) and Budget only
}

/**
 * Locations a person may see, in the configured order.
 * `visible` = locations that are not hidden. Admin and Client see all of them; Location sees only theirs.
 */
export function allowedLocations(p: Pick<PublicPerson, 'role' | 'locations'>, visible: string[]): string[] {
  if (p.role !== 'location') return visible;
  const mine = new Set(p.locations);
  return visible.filter((l) => mine.has(l));
}

export function isAdmin(p: { role: Role } | null | undefined): boolean {
  return !!p && p.role === 'admin';
}
