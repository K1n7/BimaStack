// Rating: plans, age bands, quotes, pro-rata, refunds and renewal pricing (UW-01 to UW-06).
import type { AgeBand, BenefitHead, CensusLine, Plan, PlanCode, Relation } from './types';

const DAY = 86_400_000;

export const PLANS: Record<PlanCode, Plan> = {
  ESS: {
    code: 'ESS', name: 'Afya Essential',
    limits: { inpatient: 500_000, outpatient: 50_000, maternity: 0, dental: 0, optical: 0 },
    waitingDays: { inpatient: 30, outpatient: 0, maternity: 0, dental: 0, optical: 0 },
    rates: {
      '0-17': { principal: 9_800, dependant: 8_200 }, '18-25': { principal: 11_400, dependant: 10_600 },
      '26-35': { principal: 13_900, dependant: 12_800 }, '36-45': { principal: 16_700, dependant: 15_300 },
      '46-55': { principal: 21_900, dependant: 20_100 }, '56-65': { principal: 31_200, dependant: 29_400 },
      '66+': { principal: 46_800, dependant: 44_000 },
    },
  },
  STD: {
    code: 'STD', name: 'Afya Standard',
    limits: { inpatient: 1_000_000, outpatient: 100_000, maternity: 100_000, dental: 15_000, optical: 15_000 },
    waitingDays: { inpatient: 30, outpatient: 0, maternity: 300, dental: 90, optical: 90 },
    rates: {
      '0-17': { principal: 14_600, dependant: 12_300 }, '18-25': { principal: 17_200, dependant: 16_100 },
      '26-35': { principal: 21_800, dependant: 20_400 }, '36-45': { principal: 25_900, dependant: 23_700 },
      '46-55': { principal: 33_400, dependant: 30_900 }, '56-65': { principal: 47_600, dependant: 44_800 },
      '66+': { principal: 71_300, dependant: 67_200 },
    },
  },
  CMP: {
    code: 'CMP', name: 'Afya Comprehensive',
    limits: { inpatient: 2_000_000, outpatient: 200_000, maternity: 150_000, dental: 30_000, optical: 30_000 },
    waitingDays: { inpatient: 30, outpatient: 0, maternity: 300, dental: 60, optical: 60 },
    rates: {
      '0-17': { principal: 21_500, dependant: 18_100 }, '18-25': { principal: 25_300, dependant: 23_700 },
      '26-35': { principal: 31_900, dependant: 29_900 }, '36-45': { principal: 37_800, dependant: 34_600 },
      '46-55': { principal: 48_900, dependant: 45_200 }, '56-65': { principal: 69_400, dependant: 65_300 },
      '66+': { principal: 104_000, dependant: 98_000 },
    },
  },
};

/** Rating rules that apply to every plan. Configuration, not code, in a production build. */
export const RULES = {
  maxPrincipalAge: 65,          // a principal joins aged 65 or under
  maxChildAge: 24,              // children are covered to their 25th birthday
  minSmeLives: 5,               // under 5 lives is Micro
  underwriterDiscountMandatePct: 10,
  maxDiscountPct: 25,
  refundRetainedPct: 15,        // the insurer keeps 15% of unexpired premium on a deletion
  credibilityK: 180,            // member-years; Z = n / (n + k)
  poolingThreshold: 400_000,    // each claim is capped here before experience rating
  targetLossRatio: 0.65,
  maxLoadingPct: 60,
  medicalExamAge: 56,           // principals aged 56 and over need a medical examination report
};

export function ageAt(dob: string, onDate: string): number {
  const b = new Date(dob + 'T00:00:00Z'), d = new Date(onDate + 'T00:00:00Z');
  let age = d.getUTCFullYear() - b.getUTCFullYear();
  const m = d.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && d.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

export function ageBand(age: number): AgeBand {
  if (age <= 17) return '0-17';
  if (age <= 25) return '18-25';
  if (age <= 35) return '26-35';
  if (age <= 45) return '36-45';
  if (age <= 55) return '46-55';
  if (age <= 65) return '56-65';
  return '66+';
}

export function annualRate(plan: PlanCode, relation: Relation, age: number): number {
  const r = PLANS[plan].rates[ageBand(age)];
  return relation === 'principal' ? r.principal : r.dependant;
}

export interface CensusIssue { index: number; severity: 'error' | 'warning'; message: string }

/** Checks a census against the age rules before it can be rated. */
export function checkCensus(census: CensusLine[], startDate: string): CensusIssue[] {
  const issues: CensusIssue[] = [];
  census.forEach((c, i) => {
    const age = ageAt(c.dob, startDate);
    if (!c.name.trim()) issues.push({ index: i, severity: 'error', message: 'Name is missing.' });
    if (Number.isNaN(age) || age < 0) issues.push({ index: i, severity: 'error', message: 'Date of birth is not valid.' });
    else if (c.relation === 'principal' && age > RULES.maxPrincipalAge)
      issues.push({ index: i, severity: 'error', message: `Principal is ${age}; the entry age limit is ${RULES.maxPrincipalAge}.` });
    else if (c.relation === 'principal' && age < 18)
      issues.push({ index: i, severity: 'error', message: 'A principal must be 18 or over.' });
    else if (c.relation === 'child' && age > RULES.maxChildAge)
      issues.push({ index: i, severity: 'error', message: `Child is ${age}; children are covered to age ${RULES.maxChildAge}.` });
    else if (c.relation === 'principal' && age >= RULES.medicalExamAge)
      issues.push({ index: i, severity: 'warning', message: `Aged ${age}: a medical examination report is needed before binding.` });
    if (c.relation !== 'principal' && !census[c.family]) issues.push({ index: i, severity: 'error', message: 'Dependant has no principal.' });
  });
  return issues;
}

export interface QuoteBreakdown {
  lines: { band: AgeBand; principals: number; dependants: number; premium: number }[];
  gross: number;
  discount: number;
  loading: number;
  net: number;
  lives: number;
  principals: number;
}

export function rateCensus(census: CensusLine[], plan: PlanCode, startDate: string, discountPct = 0, loadingPct = 0): QuoteBreakdown {
  const map = new Map<AgeBand, { principals: number; dependants: number; premium: number }>();
  for (const c of census) {
    const age = ageAt(c.dob, startDate);
    const band = ageBand(Math.max(0, age));
    const row = map.get(band) ?? { principals: 0, dependants: 0, premium: 0 };
    if (c.relation === 'principal') row.principals++; else row.dependants++;
    row.premium += annualRate(plan, c.relation, Math.max(0, age));
    map.set(band, row);
  }
  const lines = [...map.entries()].map(([band, v]) => ({ band, ...v }))
    .sort((a, b) => a.band.localeCompare(b.band, 'en', { numeric: true }));
  const gross = lines.reduce((s, l) => s + l.premium, 0);
  const loading = round(gross * loadingPct / 100);
  const discount = round((gross + loading) * discountPct / 100);
  return {
    lines, gross, discount, loading, net: gross + loading - discount,
    lives: census.length, principals: census.filter((c) => c.relation === 'principal').length,
  };
}

export const round = (n: number) => Math.round(n);

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
}

/** UW-02: premium from the effective date to expiry, on a 365-day year. */
export function proRata(annual: number, effective: string, endDate: string): { amount: number; days: number } {
  const days = Math.max(0, daysBetween(effective, endDate) + 1);
  return { amount: round(annual * days / 365), days };
}

/**
 * UW-03: refund on a mid-term deletion. Unexpired premium, less the retained share,
 * less claims already paid for the member. Never below zero.
 */
export function deletionRefund(annual: number, effective: string, endDate: string, claimsPaid: number) {
  const unexpired = proRata(annual, effective, endDate);
  const retained = round(unexpired.amount * RULES.refundRetainedPct / 100);
  const beforeClaims = unexpired.amount - retained;
  const refund = Math.max(0, beforeClaims - claimsPaid);
  const basis = refund === 0 && claimsPaid > 0
    ? `Refund suppressed: claims paid (KES ${fmt(claimsPaid)}) exceed the refundable premium (KES ${fmt(beforeClaims)}).`
    : `${unexpired.days} unexpired days of KES ${fmt(annual)} = KES ${fmt(unexpired.amount)}, less ${RULES.refundRetainedPct}% retained (KES ${fmt(retained)}), less claims paid (KES ${fmt(claimsPaid)}).`;
  return { unexpired: unexpired.amount, days: unexpired.days, retained, claimsPaid, refund, basis };
}

/** UW-06: credibility-weighted renewal loading. */
export function renewalLoading(opts: { earned: number; incurred: number; memberYears: number }) {
  const { earned, incurred, memberYears } = opts;
  const lossRatio = earned > 0 ? incurred / earned : 0;
  const z = memberYears / (memberYears + RULES.credibilityK);
  const experienceFactor = lossRatio / RULES.targetLossRatio;
  const credibleFactor = z * experienceFactor + (1 - z) * 1;
  const loadingPct = Math.max(-15, Math.min(RULES.maxLoadingPct, Math.round((credibleFactor - 1) * 100)));
  return {
    lossRatio, z, experienceFactor, loadingPct,
    basis: `Loss ratio ${(lossRatio * 100).toFixed(1)}% against a ${RULES.targetLossRatio * 100}% target, weighted by credibility Z = ${memberYears.toFixed(1)} ÷ (${memberYears.toFixed(1)} + ${RULES.credibilityK}) = ${z.toFixed(2)}.`,
  };
}

export const fmt = (n: number) => Math.round(n).toLocaleString('en-KE');
/** "a 10%" but "an 8%", "an 11%", "an 18%", "an 80%": the article goes by how the number is said. */
export const aPct = (n: number) => `${/^8/.test(String(n)) || n === 11 || n === 18 ? 'an' : 'a'} ${n}%`;

export function benefitLabel(b: BenefitHead): string {
  return { inpatient: 'Inpatient', outpatient: 'Outpatient', maternity: 'Maternity', dental: 'Dental', optical: 'Optical' }[b];
}
