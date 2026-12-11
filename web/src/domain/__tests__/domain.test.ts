import { describe, expect, it } from 'vitest';
import { LedgerStore } from '../store';
import * as cmd from '../commands';
import { deletionRefund, proRata, rateCensus, renewalLoading, checkCensus } from '../rating';
import { displayStatus, portfolio } from '../analytics';
import type { Actor } from '../types';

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
