// Portfolio analytics: one loss-ratio definition everywhere (MG-01, UW-06, AN-*).
// Loss ratio = incurred (paid + outstanding + IBNR) ÷ earned premium.
import type { State } from './ledger';
import type { AgeBand, LifecycleStatus, Member, Scheme } from './types';
import { AGE_BANDS } from './types';
import { RULES, ageAt, ageBand, annualRate } from './rating';

const DAY = 86_400_000;
/** IBNR as a share of paid claims: a placeholder until claims triangles exist. */
export const IBNR_FACTOR = 0.08;

const OPEN: Claim['status'][] = ['received', 'in_review', 'investigation'];
type Claim = State['claims'][string];

/** What a user should see: renewal due and expired are derived from dates, not stored. */
export function displayStatus(s: Scheme, now: number): LifecycleStatus {
  if (s.status !== 'live') return s.status;
  const end = Date.parse(s.endDate + 'T23:59:59Z');
  if (end < now) return 'expired';
  if (end - now <= 60 * DAY) return 'renewal';
  return 'live';
}

export function daysToExpiry(s: Scheme, now: number) {
  return Math.ceil((Date.parse(s.endDate + 'T23:59:59Z') - now) / DAY);
}

export function onCover(m: Member) {
  return !['cancelled', 'reversed', 'lapsed', 'expired'].includes(m.status) && !(m.endDate && m.status !== 'failsafe');
}

export function schemeExperience(state: State, schemeId: string, now: number) {
  const s = state.schemes[schemeId];
  const start = Date.parse(s.startDate), end = Date.parse(s.endDate) + DAY;
  const elapsed = Math.max(0, Math.min(now, end) - start);
  const share = Math.min(1, elapsed / (end - start));
  const billed = Object.values(state.notes).filter((n) => n.schemeId === schemeId && n.date >= s.startDate)
    .reduce((a, n) => a + (n.kind === 'debit' ? n.amount : -n.amount), 0);
  const earned = Math.max(0, billed * share);
  const claims = Object.values(state.claims).filter((c) => c.schemeId === schemeId && c.serviceDate >= s.startDate);
  const cap = (n: number) => Math.min(n, RULES.poolingThreshold);
  const paid = claims.filter((c) => ['approved', 'partial', 'paid'].includes(c.status)).reduce((a, c) => a + cap(c.approved ?? 0), 0);
  const outstanding = claims.filter((c) => OPEN.includes(c.status)).reduce((a, c) => a + cap(Math.min(c.billed, c.tariff)), 0);
  const ibnr = Math.round(paid * IBNR_FACTOR);
  const incurred = paid + outstanding + ibnr;
  const lives = Object.values(state.members).filter((m) => m.schemeId === schemeId && onCover(m)).length;
  const memberYears = lives * elapsed / (365 * DAY);
  return { billed, earned: Math.round(earned), paid, outstanding, ibnr, incurred, lossRatio: earned > 0 ? incurred / earned : 0, lives, memberYears, claimCount: claims.length };
}

export function schemeAnnualPremium(state: State, schemeId: string) {
  const s = state.schemes[schemeId];
  return Object.values(state.notes).filter((n) => n.schemeId === schemeId && n.date >= s.startDate).reduce((a, n) => a + (n.kind === 'debit' ? n.amount : -n.amount), 0);
}

export function portfolio(state: State, now: number, filter: (s: Scheme) => boolean = () => true) {
  const schemes = Object.values(state.schemes).filter(filter);
  const status = (s: Scheme) => displayStatus(s, now);
  let earned = 0, incurred = 0, paid = 0, outstanding = 0, premium = 0;
  for (const s of schemes) {
    if (['reversed'].includes(s.status)) continue;
    const e = schemeExperience(state, s.id, now);
    earned += e.earned; incurred += e.incurred; paid += e.paid; outstanding += e.outstanding; premium += e.billed;
  }
  const quotes = Object.values(state.quotes);
  return {
    live: schemes.filter((s) => ['live', 'renewal'].includes(status(s))).length,
    failsafe: schemes.filter((s) => s.status === 'failsafe').length
      + Object.values(state.endorsements).filter((e) => e.status === 'failsafe' && schemes.some((s) => s.id === e.schemeId)).length,
    renewals: schemes.filter((s) => status(s) === 'renewal').length,
    pending: quotes.filter((q) => q.status === 'pending').length,
    quoted: quotes.filter((q) => q.status === 'quoted').length,
    reversalsPending: Object.values(state.reversals).filter((r) => r.status === 'pending').length,
    lossRatio: earned > 0 ? incurred / earned : 0,
    earned, incurred, paid, outstanding, premium,
    lives: Object.values(state.members).filter((m) => onCover(m) && schemes.some((s) => s.id === m.schemeId)).length,
  };
}

export function lossRatioBy(state: State, now: number, key: (s: Scheme) => string) {
  const groups = new Map<string, { earned: number; incurred: number; schemes: number; premium: number }>();
  for (const s of Object.values(state.schemes)) {
    if (s.status === 'reversed') continue;
    const e = schemeExperience(state, s.id, now);
    const g = groups.get(key(s)) ?? { earned: 0, incurred: 0, schemes: 0, premium: 0 };
    g.earned += e.earned; g.incurred += e.incurred; g.schemes++; g.premium += e.billed;
    groups.set(key(s), g);
  }
  return [...groups.entries()].map(([name, g]) => ({ name, ...g, lossRatio: g.earned ? g.incurred / g.earned : 0 })).sort((a, b) => b.premium - a.premium);
}

/** AN-03: a scheme's members by age band, at a chosen date. Groups under 5 are suppressed outside the scheme view. */
export function ageBandTable(state: State, schemeId: string, onDate: string) {
  const s = state.schemes[schemeId];
  const rows = new Map<AgeBand, { principals: number; dependants: number; premium: number; claims: number }>();
  AGE_BANDS.forEach((b) => rows.set(b, { principals: 0, dependants: 0, premium: 0, claims: 0 }));
  const members = Object.values(state.members).filter((m) => m.schemeId === schemeId && onCover(m));
  for (const m of members) {
    const age = Math.max(0, ageAt(m.dob, onDate));
    const r = rows.get(ageBand(age))!;
    if (m.relation === 'principal') r.principals++; else r.dependants++;
    const plan = s.categories.find((c) => c.id === m.categoryId)?.plan ?? 'ESS';
    r.premium += Math.round(annualRate(plan, m.relation, age) * (1 + s.loadingPct / 100) * (1 - s.discountPct / 100));
  }
  for (const c of Object.values(state.claims)) {
    if (c.schemeId !== schemeId || !['approved', 'partial', 'paid'].includes(c.status)) continue;
    const m = state.members[c.memberId];
    rows.get(ageBand(Math.max(0, ageAt(m.dob, onDate))))!.claims += c.approved ?? 0;
  }
  const total = [...rows.values()].reduce((a, r) => a + r.premium, 0);
  return AGE_BANDS.map((band) => ({ band, ...rows.get(band)!, share: total ? rows.get(band)!.premium / total : 0 })).filter((r) => r.principals + r.dependants > 0);
}

/** AS-01 and AS-04 on one scheme: dependants per principal, and early large claims after a mid-term addition. */
export function antiSelection(state: State, schemeId: string) {
  const s = state.schemes[schemeId];
  const ms = Object.values(state.members).filter((m) => m.schemeId === schemeId && onCover(m));
  const principals = ms.filter((m) => m.relation === 'principal').length;
  const ratio = principals ? (ms.length - principals) / principals : 0;
  const flags: { id: string; title: string; detail: string }[] = [];
  if (ratio > 2.4) flags.push({ id: 'AS-01', title: 'High dependant ratio', detail: `${ratio.toFixed(1)} dependants per principal, above the book's 90th percentile of 2.4.` });
  for (const m of ms) {
    if (m.entryDate <= s.startDate) continue;
    const big = Object.values(state.claims).find((c) => c.memberId === m.id && c.billed >= 150_000 && (Date.parse(c.serviceDate) - Date.parse(m.entryDate)) / DAY <= 90);
    if (big) flags.push({ id: 'AS-04', title: 'Early large claim after addition', detail: `${m.name} joined on ${m.entryDate} and claimed KES ${big.billed.toLocaleString('en-KE')} on ${big.serviceDate}.` });
  }
  return { ratio, flags };
}

export function monthlyClaims(state: State, now: number, months = 12) {
  const labels: string[] = [], paid: number[] = [], count: number[] = [];
  const d = new Date(now);
  for (let i = months - 1; i >= 0; i--) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    const key = m.toISOString().slice(0, 7);
    labels.push(m.toLocaleString('en-KE', { month: 'short', timeZone: 'UTC' }));
    const cs = Object.values(state.claims).filter((c) => c.serviceDate.startsWith(key));
    paid.push(cs.filter((c) => ['approved', 'partial', 'paid'].includes(c.status)).reduce((a, c) => a + (c.approved ?? 0), 0));
    count.push(cs.length);
  }
  return { labels, paid, count };
}
