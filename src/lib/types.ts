/** Shared types for the WBR app. Pure data, safe to import from browser and server code. */

/** The five access roles. Capabilities live in `auth/roles.ts`. */
export type Role = 'kutlerri_admin' | 'super_admin' | 'corporate_admin' | 'franchise_mgr' | 'general_mgr';

/**
 * The legacy 3-way "view tier" the ported dashboard modules (src/dashboard/*) read as `BOOT.user.role`.
 * Roles map down to a tier in boot.ts so those parity-guarded modules never change: admin = sees everything,
 * client = all locations with a limited admin panel, location = only assigned stores.
 */
export type ViewTier = 'admin' | 'client' | 'location';

export interface Person {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Only used for the location-scoped roles (franchise_mgr / general_mgr): the locations this person may see. */
  locations: string[];
  salt: string;
  hash: string;
  /** Encrypted copy of the password so an admin can look it up (absent for people set before this existed). */
  pw?: string;
}

/** What the browser is allowed to know about a person (never salt/hash). */
export interface PublicPerson {
  id: string;
  email: string;
  name: string;
  role: Role;
  locations: string[];
}

export interface LocationConfig {
  name: string;
  hidden: boolean;
  /** Review/delivery platforms this location has, e.g. ['Google','Uber Eats','DoorDash','Yelp']. */
  platforms: string[];
  /** Other spellings that appear in uploads (e.g. Spring is "Klein" in the review sheets). */
  aliases: string[];
}

export interface MappingLine {
  /** Fixed id, shared with the PMIX budget line list. Never changes, even when the line is renamed. Added automatically on save. */
  id?: string;
  name: string;
  /** Raw Toast dining-option names merged into this line. */
  options: string[];
}
export interface MappingCategory {
  name: string;
  color: string;
  lines: MappingLine[];
}
export interface Mapping {
  categories: MappingCategory[];
}

export type FormatOp = '<' | '<=' | '>' | '>=' | '=' | 'between';
export interface FormatRule {
  op: FormatOp;
  v: number;
  v2?: number;
  /** green | amber | red | purple | grey, or a #rrggbb colour. */
  color: string;
}
export interface FormatConfig {
  table: string;
  column: string;
  axis: 'column' | 'row';
  mode: 'pill' | 'cell' | 'text';
  rules: FormatRule[];
}

/** What the admin says about each restaurant on a delivery app: DoorDash badges, and Uber Eats "Top Eats". A restaurant with no entry has none. */
export const DD_STATUSES = ['Most Loved', 'Almost There', 'Need Work', 'Poor'] as const;
export const UE_STATUSES = ['Top Eats'] as const;
export interface DeliveryStatus { ue: Record<string, string>; dd: Record<string, string> }

/**
 * The owner's budget, one record shared with the PMIX dashboard (public.app_settings, key "budget").
 * Typed per fiscal period (P01..P12) or calendar month (01..12), per restaurant and line:
 *   fiscal | monthly -> year -> P01..P12 | 01..12 -> restaurant -> line id -> dollars
 */
export type BudgetLineMap = Record<string, number>;
export type BudgetLocMap = Record<string, BudgetLineMap>;
export type BudgetColMap = Record<string, BudgetLocMap>;
export type BudgetYearMap = Record<string, BudgetColMap>;
export type BudgetMode = 'fiscal' | 'monthly';
export interface BudgetConfig { fiscal: BudgetYearMap; monthly: BudgetYearMap }

export const PERIODS = ['weekly', 'ptd', 'mtd', 'quarterly', 'ytd'] as const;
export type PeriodKey = (typeof PERIODS)[number];
export type Kind = 'actual' | 'ly' | 'lw';   // lw = last week (the Weekly-LW tab)

/** One Toast row: [dining option, sales category (null on the dining-option subtotal row), net sales]. */
export type ToastRow = [string, string | null, number, number?, number?, number?, number?];   // net sales, then discount amount (net sales already has it taken out), gross sales, refund amount, order count

export type ReviewRow = [string, string, string, number, number, number, number, number];
export interface ReviewsData {
  /** [platform, location, weekStartISO, n5, n4, n3, n2, n1] */
  so7_90: ReviewRow[];
  so30: ReviewRow[];
}
export interface LoyaltyLocation {
  sales: number | null;
  salesVar: number | null;
  /** last year's sales, from the optional "AppFront Location-LY" tab */
  salesLY?: number | null;
  activeUsers: number;
  activeMembers: number;
  totalUsers: number;
  totalMembers: number;
  loyaltyPct: number;
  newMembers: number;
  newApp: number;
  newWeb: number;
}
export interface LoyaltyData {
  locations: Record<string, LoyaltyLocation>;
  campaigns: { name: string; generated: number; redeemed: number; discount: number; sales: number }[];
  /** the same campaigns per location (the "<Location>-AppFront Campagin" tabs) */
  locCampaigns?: Record<string, { name: string; generated: number; redeemed: number; discount: number; sales: number }[]>;
}
export interface ApolloRow {
  name: string;
  sent: number;
  delivered: number;
  bounced: number;
  spamBlocked: number;
  unsubscribed: number;
  opened: number;
  replied: number;
}
export interface MarketingData {
  apollo: Record<'7' | '30', ApolloRow[]>;
}

/** One Uber Eats ad campaign for one shop, from the "UE ADS" tab. Rates are in percent. newCustomers is null when the tab has no such column. */
export interface UeAdRow {
  campaign: string;
  location: string;
  sales: number;
  spend: number;
  roas: number | null;
  impressions: number;
  clicks: number;
  ctr: number | null;
  orders: number;
  conv: number | null;
  cpo: number | null;
  newCustomers: number | null;
}

/** Everything stored for one reporting week. Sections other than toast may be absent. */
export interface WeekData {
  weekStart: string; // ISO Monday
  uploadedAt: string;
  workbook?: string;
  /** toast[period][kind][location] = raw rows. 'All Locations' is the overall sheet. */
  toast: Partial<Record<PeriodKey, Partial<Record<Kind, Record<string, ToastRow[]>>>>>;
  reviews?: ReviewsData;
  loyalty?: LoyaltyData;
  marketing?: MarketingData;
  ueAds?: UeAdRow[];
  /** Opus audit score (0-100) per location: the latest audit of each location in the "Audit" tab. */
  audit?: Record<string, number>;
  /** 30-day guest retention per location (the "30 days guest retention" tab): repeat buyers and active members of the 30 days. */
  retention?: Record<string, { repeat: number; active: number }>;
  /** Scorecard inputs per location (the "Scorecard" tab), all in percent: 30-day retention rate, loyalty signup rate, loyalty transaction penetration. */
  scoreInputs?: Record<string, { retention?: number; signup?: number; penetration?: number }>;
  /** Discounts per location ("discount-<location>" tabs; "All Locations" = the "discount-overall" tab): [dining option, discount name, amount, count]. */
  discounts?: Record<string, [string, string, number, number][]>;
  /** Not built from the workbook yet: carried from the reference HTML. */
  tpd?: unknown;
  catering?: unknown;
}

export interface WeekIndexEntry {
  weekStart: string;
  uploadedAt: string;
  sections: string[];
}

export const ALL = 'All Locations';
