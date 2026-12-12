// Portfolio analytics: one loss-ratio definition everywhere (MG-01, UW-06, AN-*).
// Loss ratio = incurred (paid + outstanding + IBNR) ÷ earned premium. IBNR comes from the book's claims
// development triangle (reserving.ts), applied scheme by scheme.
import type { State } from './ledger';
import type { AgeBand, LifecycleStatus, Member, Scheme } from './types';
import { AGE_BANDS } from './types';
import { RULES, ageAt, ageBand, annualRate } from './rating';
import { claimValue, development, ibnrFor } from './reserving';
import { LARGE_CLAIM } from './fraud';

const DAY = 86_400_000;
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
  const ibnr = ibnrFor(claims, development(state, now), now, paid);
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
  let earned = 0, incurred = 0, paid = 0, outstanding = 0, ibnr = 0, premium = 0;
  for (const s of schemes) {
    if (['reversed'].includes(s.status)) continue;
    const e = schemeExperience(state, s.id, now);
    earned += e.earned; incurred += e.incurred; paid += e.paid; outstanding += e.outstanding; ibnr += e.ibnr; premium += e.billed;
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
    earned, incurred, paid, outstanding, ibnr, premium,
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

// ---------------------------------------------------------------- provider benchmarks (AN-06)

/** A provider needs this many comparable claims before its cost index means anything. */
export const BENCHMARK_MIN_CLAIMS = 30;
/** A diagnosis needs this many claims at other providers to serve as a comparison. */
export const BENCHMARK_MIN_PEERS = 5;
/** Cost index at or above this is worth a look: 5% more than peers for the same diagnoses. */
export const BENCHMARK_COST_SIGNAL = 1.05;

export interface ProviderBenchmark {
  id: string; name: string; tier: 1 | 2 | 3; county: string;
  claims: number; members: number; billed: number;
  /** Average of each claim's bill ÷ what other providers bill for the same diagnosis; null when there are too few to compare. */
  costIndex: number | null;
  /** Claims that had a comparison at other providers. */
  compared: number;
  visitsPerMember: number;
  aboveTariff: number;
  /** Plain reasons to look closer. A signal is a question for a person, never a finding. */
  signals: string[];
}

/**
 * Each provider's cost per claim against what other providers bill for the same ICD-10 diagnoses
 * (case-mix adjusted, leaving the provider itself out of its own comparison), how often its members come
 * back, and how many of its bills exceed the agreed tariff. Rules look at one claim; this looks at a pattern.
 * The index averages claim-by-claim ratios, capped at 3, and leaves out large claims (reviewed one by one),
 * so a single big bill cannot make a provider look expensive.
 */
export function providerBenchmarks(state: State, now: number, days = 365): { rows: ProviderBenchmark[]; bookVisitsPerMember: number } {
  const from = now - days * DAY;
  const claims = Object.values(state.claims).filter((c) => c.status !== 'declined' && Date.parse(c.serviceDate) >= from && Date.parse(c.serviceDate) <= now);
  const all = new Map<string, { n: number; sum: number }>();
  const mine = new Map<string, { n: number; sum: number }>();
  const add = (m: Map<string, { n: number; sum: number }>, k: string, v: number) => { const x = m.get(k) ?? { n: 0, sum: 0 }; x.n++; x.sum += v; m.set(k, x); };
  const everyday = claims.filter((c) => c.billed < LARGE_CLAIM);
  for (const c of everyday) { add(all, c.icd10, c.billed); add(mine, `${c.providerId}|${c.icd10}`, c.billed); }
  const pairs = new Set(claims.map((c) => `${c.providerId}|${c.memberId}`)).size;
  const bookVisitsPerMember = pairs ? claims.length / pairs : 0;

  const rows = Object.values(state.providers).map((p): ProviderBenchmark => {
    const own = claims.filter((c) => c.providerId === p.id);
    let ratios = 0, compared = 0;
    for (const c of own) {
      if (c.billed >= LARGE_CLAIM) continue;
      const a = all.get(c.icd10)!, o = mine.get(`${p.id}|${c.icd10}`)!;
      const peers = a.n - o.n;
      if (peers < BENCHMARK_MIN_PEERS) continue;
      ratios += Math.min(3, c.billed / ((a.sum - o.sum) / peers)); compared++;
    }
    const members = new Set(own.map((c) => c.memberId)).size;
    const visitsPerMember = members ? own.length / members : 0;
    const aboveTariff = own.filter((c) => c.billed > c.tariff).length;
    const costIndex = compared >= BENCHMARK_MIN_CLAIMS ? ratios / compared : null;
    const signals: string[] = [];
    if (costIndex !== null && costIndex >= BENCHMARK_COST_SIGNAL)
      signals.push(`Bills ${Math.round((costIndex - 1) * 100)}% more than peers for the same diagnoses (${compared} claims).`);
    if (members >= 20 && visitsPerMember >= bookVisitsPerMember * 1.5)
      signals.push(`Members visit ${visitsPerMember.toFixed(1)} times each, against ${bookVisitsPerMember.toFixed(1)} across the book.`);
    if (aboveTariff >= 3)
      signals.push(`${aboveTariff} bills above the agreed tariff.`);
    return { id: p.id, name: p.name, tier: p.tier, county: p.county, claims: own.length, members, billed: own.reduce((x, c) => x + c.billed, 0), costIndex, compared, visitsPerMember, aboveTariff, signals };
  }).filter((r) => r.claims > 0).sort((a, b) => b.signals.length - a.signals.length || (b.costIndex ?? 0) - (a.costIndex ?? 0));
  return { rows, bookVisitsPerMember };
}

// ---------------------------------------------------------------- mid-year early warning (AN-07)

/** A scheme needs this many days of its policy year behind it before a projection means anything. */
export const WARNING_MIN_DAYS = 90;
/** A projection at or above target × this is "Act": 0.65 × 1.3 is about 85%. */
export const WARNING_ACT_MULTIPLE = 1.3;
/** At or above target × this is "Watch": about 72%. A point or two over target is noise, not a warning. */
export const WARNING_WATCH_MULTIPLE = 1.1;

/**
 * Where a scheme's loss ratio is heading by the end of its policy year. Claims so far, with IBNR, stay as they
 * are; the rest of the year is expected to run at a blend of the scheme's own loss ratio and the book's, weighted
 * by credibility (Z = member-years ÷ (member-years + k), the same weight renewals use), so a small scheme with
 * one bad month is not projected to disaster and a large one is taken at its word.
 */
export function projectLossRatio(o: { earned: number; incurred: number; annual: number; memberYears: number; bookLossRatio: number }) {
  const toDate = o.earned > 0 ? o.incurred / o.earned : 0;
  const z = o.memberYears / (o.memberYears + RULES.credibilityK);
  const restRatio = z * toDate + (1 - z) * o.bookLossRatio;
  const remaining = Math.max(0, o.annual - o.earned);
  const projectedIncurred = o.incurred + remaining * restRatio;
  return { toDate, z, restRatio, remaining, projectedIncurred, projected: o.annual > 0 ? projectedIncurred / o.annual : 0 };
}

export interface BookRates { lossRatio: number; frequency: number }

/** The book's loss ratio and claims per member-year, the yardsticks every scheme's outlook is read against. */
export function bookRates(state: State, now: number): BookRates {
  let earned = 0, incurred = 0, claims = 0, memberYears = 0;
  for (const s of Object.values(state.schemes)) {
    if (s.status === 'reversed') continue;
    const e = schemeExperience(state, s.id, now);
    earned += e.earned; incurred += e.incurred; claims += e.claimCount; memberYears += e.memberYears;
  }
  return { lossRatio: earned > 0 ? incurred / earned : RULES.targetLossRatio, frequency: memberYears > 0 ? claims / memberYears : 0 };
}

export interface Outlook {
  schemeId: string; name: string; segment: string; underwriter: string;
  daysIn: number; daysToRenewal: number;
  lossRatio: number; projected: number; z: number;
  band: 'act' | 'watch' | 'ok';
  /** Plain reasons behind the number, so the underwriter knows where to look first. */
  reasons: string[];
}

/** One live scheme's projected year-end loss ratio, or null if it is too early in the year to say. */
export function schemeOutlook(state: State, schemeId: string, now: number, book: BookRates = bookRates(state, now)): Outlook | null {
  const s = state.schemes[schemeId];
  if (!s || !['live', 'renewal'].includes(displayStatus(s, now))) return null;
  const daysIn = Math.floor((now - Date.parse(s.startDate)) / DAY);
  if (daysIn < WARNING_MIN_DAYS) return null;
  const e = schemeExperience(state, schemeId, now);
  if (e.earned <= 0) return null;
  const p = projectLossRatio({ earned: e.earned, incurred: e.incurred, annual: e.billed, memberYears: e.memberYears, bookLossRatio: book.lossRatio });
  const target = RULES.targetLossRatio;
  const band = p.projected >= target * WARNING_ACT_MULTIPLE ? 'act' : p.projected >= target * WARNING_WATCH_MULTIPLE ? 'watch' : 'ok';

  const reasons: string[] = [];
  const large = Object.values(state.claims).filter((c) => c.schemeId === schemeId && c.serviceDate >= s.startDate && claimValue(c) >= LARGE_CLAIM);
  const largeSum = large.reduce((a, c) => a + Math.min(claimValue(c), RULES.poolingThreshold), 0);
  if (large.length && e.incurred > 0 && largeSum / e.incurred >= 0.3)
    reasons.push(`${large.length} large claim${large.length > 1 ? 's' : ''} make${large.length > 1 ? '' : 's'} up ${Math.round(Math.min(1, largeSum / e.incurred) * 100)}% of incurred.`);
  const freq = e.memberYears > 0 ? e.claimCount / e.memberYears : 0;
  if (book.frequency > 0 && e.memberYears >= 5 && freq >= book.frequency * 1.3)
    reasons.push(`Claims arrive ${(freq / book.frequency).toFixed(1)} times as often per member as across the book.`);
  for (const f of antiSelection(state, schemeId).flags) reasons.push(`${f.id}: ${f.title.toLowerCase()}.`);
  if (band !== 'ok' && !reasons.length) reasons.push(`${e.claimCount} claim${e.claimCount === 1 ? '' : 's'} on ${e.lives} lives so far, with no single large claim.`);

  return { schemeId, name: s.name, segment: s.segment, underwriter: s.underwriter, daysIn, daysToRenewal: daysToExpiry(s, now), lossRatio: p.toDate, projected: p.projected, z: p.z, band, reasons };
}

/** Live schemes on track to finish their year above target, worst first: the list to work before renewal. */
export function earlyWarning(state: State, now: number): { rows: Outlook[]; book: BookRates } {
  const book = bookRates(state, now);
  const rows = Object.keys(state.schemes).map((id) => schemeOutlook(state, id, now, book))
    .filter((o): o is Outlook => !!o && o.band !== 'ok')
    .sort((a, b) => (a.band === b.band ? 0 : a.band === 'act' ? -1 : 1) || b.projected - a.projected);
  return { rows, book };
}
