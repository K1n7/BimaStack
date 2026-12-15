// Navigation for each of the nine users. A screen a role cannot use is not in its menu, and its route says so.
import type { RoleId } from '../domain/types';

export interface NavLink { id: string; label: string; icon: string; path: string; count?: (c: Counts) => number | undefined }
export interface Counts { failsafe: number; reversals: number; approvals: number; renewals: number; quotes: number; claimsOpen: number; flags: number; receipts: number; requests: number; duplicates: number; reviews: number; guide: number }

const L = (id: string, label: string, icon: string, path: string, count?: NavLink['count']): NavLink => ({ id, label, icon, path, count });

export const NAV: Record<RoleId, { title?: string; items: NavLink[] }[]> = {
  underwriter: [
    { items: [
      L('home', 'Home', 'home', '/home'),
      L('quotes', 'Quotes', 'receipt', '/quotes', (c) => c.quotes || undefined),
      L('policies', 'Policies', 'policy', '/policies'),
      L('members', 'Members', 'users', '/members'),
      L('duplicates', 'Possible duplicates', 'copy', '/members/duplicates', (c) => c.duplicates || undefined),
      L('endorsements', 'Endorsements', 'layers', '/endorsements', (c) => c.requests || undefined),
      L('pricing', 'Pricing', 'wallet', '/pricing'),
      L('renewals', 'Renewals', 'refresh', '/renewals', (c) => c.renewals || undefined),
      L('reversals', 'Reversals', 'clock', '/reversals'),
    ] },
    { title: 'Insight', items: [L('portfolio', 'Portfolio', 'chart', '/portfolio'), L('fraud', 'Fraud flags', 'shield', '/fraud'), L('guide', 'Underwriting guide', 'hospital', '/settings/guide')] },
  ],
  claims: [
    { items: [
      L('claims', 'Claims queue', 'claim', '/claims', (c) => c.claimsOpen || undefined),
      L('fraud', 'Fraud flags', 'shield', '/fraud', (c) => c.flags || undefined),
      L('eligibility', 'Eligibility check', 'shield-check', '/eligibility'),
      L('members', 'Members', 'users', '/members'),
      L('duplicates', 'Possible duplicates', 'copy', '/members/duplicates', (c) => c.duplicates || undefined),
      L('policies', 'Policies', 'policy', '/policies'),
      L('guide', 'Underwriting guide', 'hospital', '/settings/guide'),
    ] },
  ],
  finance: [
    { items: [
      L('receipts', 'Receipts', 'wallet', '/receipts', (c) => c.receipts || undefined),
      L('notes', 'Debit and credit notes', 'receipt', '/notes'),
      L('commission', 'Commission', 'briefcase', '/commission'),
      L('reversals', 'Reversals', 'clock', '/reversals'),
      L('policies', 'Policies', 'policy', '/policies'),
    ] },
  ],
  management: [
    { items: [
      L('home', 'Home', 'home', '/home'),
      L('approvals', 'Approvals', 'check', '/approvals', (c) => (c.approvals + c.reversals) || undefined),
      L('pricing', 'Pricing', 'wallet', '/pricing'),
      L('policies', 'Policies', 'policy', '/policies'),
      L('claims', 'Claims', 'claim', '/claims'),
    ] },
    { title: 'Insight', items: [
      L('portfolio', 'Portfolio', 'chart', '/portfolio'),
      L('renewals', 'Renewal pipeline', 'refresh', '/renewals'),
      L('duplicates', 'Possible duplicates', 'copy', '/members/duplicates', (c) => c.duplicates || undefined),
      L('audit', 'Audit log', 'terminal', '/audit'),
    ] },
    { title: 'Settings', items: [L('ai', 'AI and reviews', 'lightbulb', '/settings/ai', (c) => c.reviews || undefined), L('guide', 'Underwriting guide', 'hospital', '/settings/guide', (c) => c.guide || undefined), L('settings', 'Failsafe windows', 'sliders', '/settings/failsafe')] },
  ],
  auditor: [
    { items: [
      L('audit', 'Audit log', 'terminal', '/audit'),
      L('reversal-log', 'Reversal log', 'clock', '/reversals'),
      L('point-in-time', 'Point in time', 'calendar', '/audit/point-in-time'),
      L('ai', 'AI log', 'lightbulb', '/settings/ai'),
      L('guide', 'Underwriting guide', 'hospital', '/settings/guide'),
      L('policies', 'Policies', 'policy', '/policies'),
      L('portfolio', 'Portfolio', 'chart', '/portfolio'),
    ] },
  ],
  hr: [
    { items: [
      L('my-scheme', 'Our scheme', 'briefcase', '/my-scheme'),
      L('my-members', 'Members', 'users', '/my-scheme/members'),
      L('my-requests', 'Requests', 'layers', '/my-scheme/requests'),
      L('my-invoices', 'Invoices', 'receipt', '/my-scheme/invoices'),
    ] },
  ],
  customer: [
    { items: [
      L('my-cover', 'My cover', 'shield-check', '/my-cover'),
      L('my-claims', 'My claims', 'claim', '/my-cover/claims'),
    ] },
  ],
  provider: [
    { items: [
      L('verify', 'Verify a member', 'shield-check', '/eligibility'),
      L('submit', 'Submit a claim', 'plus-circle', '/provider/submit'),
      L('provider-claims', 'Our claims', 'claim', '/provider/claims'),
    ] },
  ],
  intermediary: [
    { items: [
      L('book', 'My book', 'briefcase', '/book'),
      L('quotes', 'Quotes', 'receipt', '/quotes'),
      L('renewals', 'Renewals due', 'refresh', '/renewals'),
      L('commission', 'Commission', 'wallet', '/commission'),
    ] },
  ],
};

export function homeFor(role: RoleId): string {
  return NAV[role][0].items[0].path;
}

/** Whether a role may open a route: its own menu, the pages under it, and a few shared detail pages. */
export function allowed(role: RoleId, path: string): boolean {
  const own = NAV[role].flatMap((s) => s.items.map((i) => i.path));
  const extra: Record<RoleId, string[]> = {
    underwriter: ['/search', '/claims'],
    claims: ['/search'],
    finance: ['/search'],
    management: ['/search', '/members', '/quotes', '/reversals', '/fraud'],
    auditor: ['/search', '/members', '/claims'],
    hr: [], customer: [], provider: [],
    intermediary: ['/policies'],
  };
  return [...own, ...extra[role]].some((p) => path === p || path.startsWith(p + '/'));
}
