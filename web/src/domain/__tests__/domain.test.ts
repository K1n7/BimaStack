import { describe, expect, it } from 'vitest';
import { LedgerStore } from '../store';
import * as cmd from '../commands';
import { deletionRefund, proRata, rateCensus, renewalLoading, checkCensus } from '../rating';
import { displayStatus, earlyWarning, portfolio, projectLossRatio, providerBenchmarks, schemeOutlook, WARNING_MIN_DAYS } from '../analytics';
import { chainLadder, development, ibnrFor, FLAT_IBNR } from '../reserving';
import type { State } from '../ledger';
import type { Actor, Claim } from '../types';

const UW: Actor = { name: 'Achieng Otieno', role: 'underwriter' };
const UW2: Actor = { name: 'Peter Kamau', role: 'underwriter' };
const MG: Actor = { name: 'Mercy Wafula', role: 'management' };
const MG2: Actor = { name: 'David Mutua', role: 'management' };
const ANCHOR = Date.now();
const make = () => new LedgerStore({ storage: null, anchor: ANCHOR });

describe('synthetic book', () => {
  it('is reproducible from its seed', () => {
    const a = make(), b = make();
    expect(Object.keys(a.state.schemes)).toEqual(Object.keys(b.state.schemes));
    expect(Object.keys(a.state.schemes).length).toBe(40);
  });
  it('has schemes in failsafe, a pending reversal and flagged claims', () => {
    const s = make();
    const p = portfolio(s.state, ANCHOR);
    expect(p.failsafe).toBeGreaterThan(3);
    expect(p.reversalsPending).toBe(1);
    expect(Object.values(s.state.claims).some((c) => c.hits.some((h) => h.rule === 'R-01'))).toBe(true);
    expect(Object.values(s.state.claims).some((c) => c.hits.some((h) => h.rule === 'R-07'))).toBe(true);
  });
});

describe('rating', () => {
  it('pro-rates from the effective date to expiry', () => {
    expect(proRata(36_500, '2026-07-01', '2026-12-31')).toEqual({ amount: 18_400, days: 184 });
  });
  it('suppresses a refund when claims exceed refundable premium (UW-03)', () => {
    expect(deletionRefund(30_000, '2026-07-01', '2026-12-31', 50_000).refund).toBe(0);
    expect(deletionRefund(36_500, '2026-07-01', '2026-12-31', 0).refund).toBe(15_640);
  });
  it('rejects a principal over the entry age', () => {
    const issues = checkCensus([{ name: 'A', relation: 'principal', sex: 'F', dob: '1950-01-01', family: 0 }], '2027-01-01');
    expect(issues[0].severity).toBe('error');
  });
  it('weights renewal experience by credibility', () => {
    const small = renewalLoading({ earned: 100_000, incurred: 130_000, memberYears: 10 });
    const large = renewalLoading({ earned: 100_000, incurred: 130_000, memberYears: 600 });
    expect(small.loadingPct).toBeLessThan(large.loadingPct);
  });
  it('rates a census by age band', () => {
    const r = rateCensus([{ name: 'A', relation: 'principal', sex: 'F', dob: '1995-01-01', family: 0 }], 'ESS', '2027-01-01', 10);
    expect(r.gross).toBe(13_900);
    expect(r.net).toBe(12_510);
  });
});

describe('quote to failsafe to fully live (UW-01, ST-02)', () => {
  it('binds a quote into failsafe and promotes it after 12 hours', () => {
    const s = make();
    const res = s.run((st, now) => cmd.createQuote(st, UW, {
      schemeName: 'Test Traders', industry: 'Trade', county: 'Nairobi', intermediaryId: 'INT-001', plan: 'STD', startDate: '2027-01-01', discountPct: 5,
      census: [
        { name: 'A One', relation: 'principal', sex: 'F', dob: '1988-02-01', family: 0 },
        { name: 'B One', relation: 'spouse', sex: 'M', dob: '1987-02-01', family: 0 },
        { name: 'C Two', relation: 'principal', sex: 'M', dob: '1979-05-01', family: 2 },
      ],
    }, now));
    expect(res.error).toBeNull();
    const qid = res.events[0].subject.id;
    expect(s.state.quotes[qid].status).toBe('quoted');
    const bound = s.run((st, now) => cmd.bindQuote(st, UW, qid, now));
    expect(bound.error).toBeNull();
    const sid = s.state.quotes[qid].schemeId!;
    expect(s.state.schemes[sid].status).toBe('failsafe');
    s.tick(Date.now() + 13 * 3_600_000);
    expect(s.state.schemes[sid].status).toBe('live');
    expect(s.log.some((e) => e.type === 'failsafe_promoted' && e.subject.id === sid)).toBe(true);
  });
  it('routes a discount above mandate to management, and the requester cannot approve (UW-07)', () => {
    const s = make();
    const pending = Object.values(s.state.approvals).find((a) => a.status === 'pending' && a.kind === 'discount')!;
    expect(s.run((st, now) => cmd.decideApproval(st, { name: pending.requestedBy, role: 'management' }, pending.id, true, '', now)).error).toMatch(/another manager/);
    expect(s.run((st, now) => cmd.decideApproval(st, MG, pending.id, true, 'Large group, fine.', now)).error).toBeNull();
    expect(s.state.quotes[pending.subjectId].status).toBe('quoted');
  });
});

describe('reversals (ST-04, ST-05, ST-06)', () => {
  it('lets only the originator reverse inside the window', () => {
    const s = make();
    const sch = Object.values(s.state.schemes).find((x) => x.status === 'failsafe')!;
    const other = sch.failsafe!.by === UW.name ? UW2 : UW;
    expect(s.run((st, now) => cmd.reverseInFailsafe(st, other, { type: 'scheme', id: sch.id }, 'data_entry', '', now)).error).toMatch(/Only/);
    const by = { name: sch.failsafe!.by, role: 'underwriter' as const };
    expect(s.run((st, now) => cmd.reverseInFailsafe(st, by, { type: 'scheme', id: sch.id }, 'duplicate', 'Bound twice', now)).error).toBeNull();
    expect(s.state.schemes[sch.id].status).toBe('reversed');
  });
  it('moves attribution, claws back commission and re-enters failsafe', () => {
    const s = make();
    const req = Object.values(s.state.reversals).find((r) => r.status === 'pending')!;
    expect(s.run((st, now) => cmd.decideReversal(st, { name: req.requestedBy, role: 'management' }, req.id, true, 'ok', now)).error).toMatch(/another manager/);
    expect(s.run((st, now) => cmd.decideReversal(st, MG, req.id, true, 'Appointment letter predates inception.', now)).error).toBeNull();
    const sch = s.state.schemes[req.schemeId];
    expect(sch.intermediaryId).toBe('INT-002');
    expect(sch.status).toBe('failsafe');
    expect(s.state.commission.some((c) => c.kind === 'clawback' && c.schemeId === sch.id)).toBe(true);
  });
  it('expires an undecided request after 48 hours', () => {
    const s = make();
    const req = Object.values(s.state.reversals).find((r) => r.status === 'pending')!;
    s.tick(Date.parse(req.expiresAt) + 1000);
    expect(s.state.reversals[req.id].status).toBe('expired');
    expect(s.state.schemes[req.schemeId].status).toBe('live');
  });
});

describe('endorsements (UW-02, UW-03)', () => {
  it('adds a member pro rata and deletes with a refund net of claims', () => {
    const s = make();
    const sch = Object.values(s.state.schemes).find((x) => displayStatus(x, Date.now()) === 'live' && x.endDate > '2027-02-01')!;
    const r = s.run((st, now) => cmd.addMember(st, UW, sch.id, { name: 'New Person', sex: 'F', dob: '1995-03-03', relation: 'principal', categoryId: sch.categories[0].id, effectiveDate: new Date().toISOString().slice(0, 10) }, now));
    expect(r.error).toBeNull();
    const end = Object.values(s.state.endorsements).find((e) => e.id === r.events[0].subject.id)!;
    expect(end.premiumDelta).toBeGreaterThan(0);
    const p = Object.values(s.state.members).find((m) => m.schemeId === sch.id && m.relation === 'principal' && m.status === 'live')!;
    const d = s.run((st, now) => cmd.deleteMember(st, UW, p.id, new Date().toISOString().slice(0, 10), now));
    expect(d.error).toBeNull();
  });
});

describe('failsafe windows (ST-07)', () => {
  it('needs a second manager and applies to new records only', () => {
    const s = make();
    const w = { ...s.state.config.windows, member_add: 8 };
    expect(s.run((st, now) => cmd.requestConfig(st, MG, w, 'Weekend additions', now)).error).toBeNull();
    expect(s.run((st, now) => cmd.decideConfig(st, MG, true, now)).error).toMatch(/second manager/);
    expect(s.run((st, now) => cmd.decideConfig(st, MG2, true, now)).error).toBeNull();
    expect(s.state.config.windows.member_add).toBe(8);
    expect(s.state.config.version).toBe(2);
  });
});

describe('claims development and IBNR', () => {
  const NOW = Date.parse('2026-06-30T12:00:00Z');
  const D = 86_400_000;
  const day = (ago: number) => new Date(NOW - ago * D).toISOString().slice(0, 10);
  const at = (ago: number) => new Date(NOW - ago * D).toISOString();
  let n = 0;
  const claim = (served: number, submitted: number, approved: number): Claim => ({
    id: `CLM-${++n}`, schemeId: 'S', memberId: 'M', providerId: 'P', benefit: 'outpatient', serviceDate: day(served), submittedAt: at(submitted),
    icd10: 'J06.9', diagnosis: 'URTI', billed: approved, tariff: approved, invoiceNo: `INV-${n}`, status: 'paid', approved, hits: [], score: 0,
  });
  // Three 30-day origin periods, worked by hand:
  //   65 days ago: 100 by period end, 20 more in the next period, nothing after.
  //   35 days ago: 200 by period end, 30 more in the next period.
  //   10 days ago: 150 so far.
  // Factor 0 to 1 = (230 + 120) / (200 + 100) = 7/6; factor 1 to 2 = 120 / 120 = 1.
  // IBNR = 150 x (7/6 - 1) = 25, and the older periods are complete.
  const claims = [
    claim(65, 61, 100), claim(65, 40, 20),
    claim(35, 31, 200), claim(35, 5, 30),
    claim(10, 2, 150),
    claim(10, 1, 200_000),   // large: carried at its own value, not developed
    claim(3, -2, 5_000),     // arrives after the valuation moment: not reported yet
  ];

  it('builds the triangle and chain-ladder factors', () => {
    const t = chainLadder(claims, NOW);
    expect(t.factors[0]).toBeCloseTo(7 / 6, 10);
    expect(t.factors[1]).toBe(1);
    expect(t.toUltimate[0]).toBeCloseTo(7 / 6, 10);
    const latest = t.rows[t.rows.length - 1];
    expect(latest.cumulative[0]).toBe(150);
    expect(latest.cumulative[1]).toBeNull();
    expect(latest.large).toBe(200_000);
    expect(t.ibnr).toBe(25);
    expect(t.reported).toBe(200_500);
    expect(t.ultimate).toBe(200_525);
  });

  it('gives a scheme its share using the book factors', () => {
    const dev = { ...chainLadder(claims, NOW), method: 'chain-ladder' as const };
    expect(ibnrFor(claims, dev, NOW, 0)).toBe(25);
    expect(ibnrFor(claims.slice(0, 4), dev, NOW, 0)).toBe(0);
  });

  it('falls back to a flat share of paid claims when the book is too thin', () => {
    const state = { claims: Object.fromEntries(claims.map((c) => [c.id, c])) } as unknown as State;
    const dev = development(state, NOW);
    expect(dev.method).toBe('flat');
    expect(ibnrFor(claims, dev, NOW, 10_000)).toBe(Math.round(10_000 * FLAT_IBNR));
  });

  it('runs chain-ladder on the synthetic book, and scheme IBNR adds up to the book', () => {
    const s = make();
    const dev = development(s.state, ANCHOR);
    expect(dev.method).toBe('chain-ladder');
    expect(dev.factors[0]).toBeGreaterThan(1);
    expect(dev.ibnr).toBeGreaterThan(0);
    const p = portfolio(s.state, ANCHOR);
    expect(Math.abs(p.ibnr - dev.ibnr)).toBeLessThanOrEqual(dev.ibnr * 0.05);
  });
});

describe('provider benchmarks', () => {
  it('finds the provider that bills more for the same diagnoses, and leaves the rest alone', () => {
    const s = make();
    const { rows } = providerBenchmarks(s.state, ANCHOR);
    const ziwa = rows.find((r) => r.id === 'PRV-107')!;
    expect(ziwa.costIndex!).toBeGreaterThan(1.07);
    expect(ziwa.signals.some((x) => x.includes('more than peers'))).toBe(true);
    for (const r of rows.filter((x) => x.id !== 'PRV-107' && x.costIndex !== null)) expect(Math.abs(r.costIndex! - 1)).toBeLessThan(0.06);
    expect(rows.find((r) => r.id === 'PRV-105')!.costIndex).toBeNull();   // the only dental clinic has no peers
  });
});

describe('mid-year early warning', () => {
  it('projects the rest of the year at a credibility blend of the scheme and the book', () => {
    // Half the year earned at 120%; 180 member-years gives Z = 180 / (180 + 180) = 0.5.
    // Rest of year at 0.5 x 120% + 0.5 x 60% = 90%, so (60 + 50 x 0.9) / 100 = 105%.
    const p = projectLossRatio({ earned: 50, incurred: 60, annual: 100, memberYears: 180, bookLossRatio: 0.6 });
    expect(p.z).toBeCloseTo(0.5, 10);
    expect(p.restRatio).toBeCloseTo(0.9, 10);
    expect(p.projected).toBeCloseTo(1.05, 10);
  });

  it('lists schemes on track to miss target, worst first, each with a reason', () => {
    const s = make();
    const { rows } = earlyWarning(s.state, ANCHOR);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].band).toBe('act');
    const firstWatch = rows.findIndex((r) => r.band === 'watch');
    if (firstWatch >= 0) expect(rows.slice(firstWatch).every((r) => r.band === 'watch')).toBe(true);
    for (const r of rows) {
      expect(r.daysIn).toBeGreaterThanOrEqual(WARNING_MIN_DAYS);
      expect(r.projected).toBeGreaterThan(0.65);
      expect(r.reasons.length).toBeGreaterThan(0);
    }
  });

  it('says nothing about a scheme too early in its year', () => {
    const s = make();
    const young = Object.values(s.state.schemes).find((x) => x.status === 'live' && (ANCHOR - Date.parse(x.startDate)) / 86_400_000 < WARNING_MIN_DAYS);
    if (young) expect(schemeOutlook(s.state, young.id, ANCHOR)).toBeNull();
  });
});
