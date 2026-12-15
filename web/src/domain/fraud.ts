// Claims fraud rules (a subset of R-01 to R-23) and scoring. Rules flag and route; nothing is auto-declined.
import type { State } from './ledger';
import type { Claim, RuleHit } from './types';
import { PLANS, RULES, ageAt, daysBetween, fmt } from './rating';
import { termBlocking } from './underwriting';

export const RULE_CATALOGUE: { id: string; title: string; weight: number; action: string }[] = [
  { id: 'R-01', title: 'Exact duplicate', weight: 60, action: 'Hold; investigate' },
  { id: 'R-02', title: 'Near duplicate', weight: 25, action: 'Flag' },
  { id: 'R-03', title: 'Outside cover', weight: 50, action: 'Route as ineligible' },
  { id: 'R-04', title: 'Waiting period breach', weight: 45, action: 'Route as ineligible' },
  { id: 'R-05', title: 'Limit exceeded', weight: 15, action: 'Partial approval up to balance' },
  { id: 'R-07', title: 'Same-day multi-facility', weight: 35, action: 'Flag as possible card sharing' },
  { id: 'R-08', title: 'Visit frequency', weight: 25, action: 'Flag' },
  { id: 'R-13', title: 'Tariff exceedance', weight: 20, action: 'Reprice to tariff; flag if repeated' },
  { id: 'R-16', title: 'Early claim after entry', weight: 30, action: 'Flag (links to AS-04)' },
  { id: 'R-19', title: 'Dependant validity', weight: 40, action: 'Flag; check membership records' },
  { id: 'R-21', title: 'Stale claim', weight: 10, action: 'Route per policy terms' },
  { id: 'R-23', title: 'Reversal abuse', weight: 0, action: 'Internal review by management' },
];

const W = Object.fromEntries(RULE_CATALOGUE.map((r) => [r.id, r]));
const hit = (rule: string, reason: string): RuleHit => ({ rule, title: W[rule].title, reason, weight: W[rule].weight });

export const LARGE_CLAIM = 150_000;
export const SUBMISSION_WINDOW_DAYS = 90;

/** Remaining family balance on a benefit head, before this claim. */
export function remainingBalance(state: State, claim: Pick<Claim, 'memberId' | 'benefit' | 'id'>): { limit: number; used: number; remaining: number } {
  const m = state.members[claim.memberId];
  const scheme = state.schemes[m.schemeId];
  const plan = scheme.categories.find((c) => c.id === m.categoryId)?.plan ?? 'ESS';
  const limit = PLANS[plan].limits[claim.benefit];
  const family = new Set(Object.values(state.members).filter((x) => x.principalId === m.principalId).map((x) => x.id));
  const used = Object.values(state.claims)
    .filter((c) => c.id !== claim.id && family.has(c.memberId) && c.benefit === claim.benefit && c.serviceDate >= scheme.startDate)
    .reduce((s, c) => s + (['approved', 'partial', 'paid'].includes(c.status) ? (c.approved ?? 0) : 0), 0);
  return { limit, used, remaining: Math.max(0, limit - used) };
}

export function evaluateClaim(state: State, claim: Claim): { hits: RuleHit[]; score: number; band: 'low' | 'medium' | 'high' } {
  const hits: RuleHit[] = [];
  const m = state.members[claim.memberId];
  const scheme = state.schemes[claim.schemeId];
  const others = Object.values(state.claims).filter((c) => c.id !== claim.id && c.memberId === claim.memberId);

  if (others.some((c) => c.providerId === claim.providerId && c.serviceDate === claim.serviceDate && c.billed === claim.billed) ||
      Object.values(state.claims).some((c) => c.id !== claim.id && c.providerId === claim.providerId && c.invoiceNo === claim.invoiceNo))
    hits.push(hit('R-01', 'Same member, provider, service date and amount as an earlier claim.'));
  else if (others.some((c) => c.providerId !== claim.providerId && c.benefit === claim.benefit && Math.abs(daysBetween(c.serviceDate, claim.serviceDate)) <= 1 && c.icd10 === claim.icd10))
    hits.push(hit('R-02', 'Same diagnosis at a different provider within a day.'));

  if (claim.serviceDate < m.startDate || (m.endDate && claim.serviceDate > m.endDate) || claim.serviceDate > scheme.endDate)
    hits.push(hit('R-03', `Service on ${claim.serviceDate} is outside the member's cover (${m.startDate} to ${m.endDate ?? scheme.endDate}).`));

  // UW-08: a condition declared on joining may be excluded, or waiting, for this member alone.
  const term = termBlocking(m.terms, claim.icd10, claim.serviceDate);
  if (term?.action === 'exclude') hits.push(hit('R-03', `${term.name} is excluded for this member (declared on joining: “${term.source}”).`));
  if (term?.action === 'wait') hits.push(hit('R-04', `${term.name} is not covered for this member until ${term.until} (declared on joining: “${term.source}”).`));

  const plan = scheme.categories.find((c) => c.id === m.categoryId)?.plan ?? 'ESS';
  const wait = PLANS[plan].waitingDays[claim.benefit];
  if (wait > 0 && daysBetween(m.entryDate, claim.serviceDate) < wait)
    hits.push(hit('R-04', `${wait}-day waiting period on ${claim.benefit} runs from ${m.entryDate}; service was on day ${daysBetween(m.entryDate, claim.serviceDate)}.`));

  const bal = remainingBalance(state, claim);
  if (bal.limit > 0 && Math.min(claim.billed, claim.tariff) > bal.remaining)
    hits.push(hit('R-05', `Claim of KES ${fmt(Math.min(claim.billed, claim.tariff))} is above the KES ${fmt(bal.remaining)} left on ${claim.benefit}.`));

  const sameDay = others.filter((c) => c.serviceDate === claim.serviceDate && c.providerId !== claim.providerId);
  const prov = state.providers[claim.providerId];
  if (sameDay.some((c) => state.providers[c.providerId]?.county !== prov?.county))
    hits.push(hit('R-07', `Seen at ${prov?.name} and at a facility in another county on the same day.`));

  if (claim.benefit === 'outpatient') {
    const visits = others.filter((c) => c.benefit === 'outpatient' && Math.abs(daysBetween(c.serviceDate, claim.serviceDate)) <= 30).length + 1;
    if (visits > 6) hits.push(hit('R-08', `${visits} outpatient visits by this member within 30 days; the threshold is 6.`));
  }

  if (claim.billed > claim.tariff * 1.1)
    hits.push(hit('R-13', `Billed KES ${fmt(claim.billed)} against an agreed tariff of KES ${fmt(claim.tariff)} (${Math.round((claim.billed / claim.tariff - 1) * 100)}% over).`));

  if (claim.billed >= LARGE_CLAIM && m.entryDate > scheme.startDate && daysBetween(m.entryDate, claim.serviceDate) <= 30)
    hits.push(hit('R-16', `Large claim ${daysBetween(m.entryDate, claim.serviceDate)} days after a mid-term addition.`));

  if (m.relation === 'child' && ageAt(m.dob, claim.serviceDate) > RULES.maxChildAge)
    hits.push(hit('R-19', `Child dependant is ${ageAt(m.dob, claim.serviceDate)}; children are covered to ${RULES.maxChildAge}.`));

  if (daysBetween(claim.serviceDate, claim.submittedAt.slice(0, 10)) > SUBMISSION_WINDOW_DAYS)
    hits.push(hit('R-21', `Submitted ${daysBetween(claim.serviceDate, claim.submittedAt.slice(0, 10))} days after service; the window is ${SUBMISSION_WINDOW_DAYS}.`));

  const score = Math.min(100, hits.reduce((s, h) => s + h.weight, 0));
  return { hits, score, band: scoreBand(score) };
}

export function scoreBand(score: number): 'low' | 'medium' | 'high' {
  return score >= 50 ? 'high' : score >= 20 ? 'medium' : 'low';
}

/** R-23: a user's reversals in 30 days against their peers. The guidebook uses the peer 90th percentile;
 *  with a handful of users the demo compares against three times the peer median instead. */
export function reversalAbuse(state: State, now: number) {
  const since = now - 30 * 86_400_000;
  const counts = new Map<string, number>();
  for (const r of Object.values(state.reversals)) {
    if (Date.parse(r.requestedAt) < since) continue;
    counts.set(r.requestedBy, (counts.get(r.requestedBy) ?? 0) + 1);
  }
  return [...counts.entries()].map(([user, n]) => {
    const peers = [...counts.entries()].filter(([u]) => u !== user).map(([, v]) => v).sort((a, b) => a - b);
    const median = peers.length ? peers[Math.floor(peers.length / 2)] : 0;
    return { user, n, peerMedian: median, flagged: n >= 3 && n > 3 * Math.max(1, median) };
  }).sort((a, b) => b.n - a.n);
}
