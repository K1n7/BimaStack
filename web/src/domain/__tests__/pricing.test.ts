import { describe, expect, it } from 'vitest';
import { LedgerStore } from '../store';
import * as cmd from '../commands';
import { RULES, aPct, rateCensus } from '../rating';
import { daysToExpiry } from '../analytics';
import type { Actor } from '../types';

const NOW = Date.parse('2026-12-15T07:00:00Z');
const make = () => new LedgerStore({ storage: null, anchor: NOW });
const achieng: Actor = { name: 'Achieng Otieno', role: 'underwriter' };
const peter: Actor = { name: 'Peter Kamau', role: 'underwriter' };
const mercy: Actor = { name: 'Mercy Wafula', role: 'management' };
const ok = (r: { error: string | null }) => expect(r.error).toBeNull();
const openQuote = (s: LedgerStore) => Object.values(s.state.quotes).find((q) => q.status === 'quoted')!;

describe('the seeded book', () => {
  it('only holds a quote as pending while a discount request waits for management', () => {
    const s = make();
    for (const q of Object.values(s.state.quotes).filter((x) => x.status === 'pending')) {
      expect(q.approvalId).toBeTruthy();
      expect(s.state.approvals[q.approvalId!]).toMatchObject({ status: 'pending', subjectId: q.id });
    }
  });
});

describe('repricing a quote', () => {
  it('applies a loading and a discount within the underwriter mandate straight away', () => {
    const s = make();
    const q = openQuote(s);
    ok(s.run((st, t) => cmd.adjustQuotePricing(st, achieng, q.id, 20, 5, 'Heavy manual work; agreed volume discount', t)));
    const after = s.state.quotes[q.id];
    expect(after).toMatchObject({ status: 'quoted', loadingPct: 20, discountPct: 5, premium: rateCensus(q.census, q.plan, q.startDate, 5, 20).net });
    expect(s.events.at(-1)!.type).toBe('pricing_adjusted');
  });

  it('sends a discount above the mandate to management, who can approve it from the quote', () => {
    const s = make();
    const q = openQuote(s);
    ok(s.run((st, t) => cmd.adjustQuotePricing(st, achieng, q.id, 0, 15, 'Competing quote at 15% off', t)));
    const pending = s.state.quotes[q.id];
    expect(pending.status).toBe('pending');
    const a = s.state.approvals[pending.approvalId!];
    expect(a).toMatchObject({ kind: 'discount', subjectType: 'quote', status: 'pending', requestedBy: 'Achieng Otieno' });
    expect(s.run((st, t) => cmd.bindQuote(st, achieng, q.id, t)).error).toContain('waiting');
    ok(s.run((st, t) => cmd.decideApproval(st, mercy, a.id, true, '', t)));
    expect(s.state.quotes[q.id]).toMatchObject({ status: 'quoted', discountPct: 15 });
    ok(s.run((st, t) => cmd.bindQuote(st, achieng, q.id, t)));
  });

  it('replaces an undecided request instead of leaving two', () => {
    const s = make();
    const q = openQuote(s);
    ok(s.run((st, t) => cmd.adjustQuotePricing(st, achieng, q.id, 0, 15, 'First ask', t)));
    const first = s.state.quotes[q.id].approvalId!;
    ok(s.run((st, t) => cmd.adjustQuotePricing(st, achieng, q.id, 0, 12, 'Client accepted 12%', t)));
    expect(s.state.approvals[first].status).toBe('withdrawn');
    expect(Object.values(s.state.approvals).filter((a) => a.subjectId === q.id && a.status === 'pending')).toHaveLength(1);
  });

  it('lets management apply up to the maximum discount, and nobody beyond it', () => {
    const s = make();
    const q = openQuote(s);
    ok(s.run((st, t) => cmd.adjustQuotePricing(st, mercy, q.id, 0, RULES.maxDiscountPct, 'Strategic account', t)));
    expect(s.state.quotes[q.id]).toMatchObject({ status: 'quoted', discountPct: RULES.maxDiscountPct });
    expect(s.run((st, t) => cmd.adjustQuotePricing(st, mercy, q.id, 0, RULES.maxDiscountPct + 1, 'Too far', t)).error).toContain('between 0 and');
    expect(s.run((st, t) => cmd.adjustQuotePricing(st, mercy, q.id, RULES.maxLoadingPct + 1, 0, 'Too far', t)).error).toContain('between 0 and');
    expect(s.run((st, t) => cmd.adjustQuotePricing(st, mercy, q.id, 10, 0, '  ', t)).error).toContain('reason');
  });

  it('approves the seeded request that was stuck, the one raised when the quote was created', () => {
    const s = make();
    const a = Object.values(s.state.approvals).find((x) => x.kind === 'discount' && x.status === 'pending')!;
    ok(s.run((st, t) => cmd.decideApproval(st, mercy, a.id, true, '', t)));
    expect(s.state.quotes[a.subjectId].status).toBe('quoted');
  });
});

describe('repricing an endorsement', () => {
  const addOne = (s: LedgerStore) => {
    const scheme = Object.values(s.state.schemes).find((x) => x.status === 'live' && x.endDate > '2027-02-01')!;
    ok(s.run((st, t) => cmd.addMember(st, achieng, scheme.id, { name: 'Wanjiru Test', sex: 'F', dob: '1985-05-05', relation: 'principal', categoryId: scheme.categories[0].id, effectiveDate: '2026-12-15', declared: 'Hypertension' }, t)));
    const e = Object.values(s.state.endorsements).filter((x) => x.schemeId === scheme.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return { e, note: () => Object.values(s.state.notes).find((n) => n.sourceId === e.id)! };
  };

  it('loads an addition and updates its unpaid debit note', () => {
    const s = make();
    const { e, note } = addOne(s);
    const base = e.premiumDelta;
    ok(s.run((st, t) => cmd.adjustEndorsementPricing(st, achieng, e.id, 25, 0, 'Declared hypertension', t)));
    expect(note().amount).toBe(Math.round(base * 1.25));
    expect(s.state.endorsements[e.id].pricing).toMatchObject({ basePremium: base, loadingPct: 25 });
    // Repricing again starts from the original premium, not the loaded one.
    ok(s.run((st, t) => cmd.adjustEndorsementPricing(st, achieng, e.id, 10, 0, 'Reviewed with medical notes', t)));
    expect(note().amount).toBe(Math.round(base * 1.1));
  });

  it('sends a large discount for approval, and applies the mandate if management says no', () => {
    const s = make();
    const { e, note } = addOne(s);
    const base = e.premiumDelta;
    ok(s.run((st, t) => cmd.adjustEndorsementPricing(st, achieng, e.id, 0, 20, 'Goodwill after a service failure', t)));
    expect(note().amount).toBe(base);                                     // unchanged until decided
    const a = s.state.approvals[s.state.endorsements[e.id].approvalId!];
    expect(a).toMatchObject({ kind: 'discount', subjectType: 'endorsement', status: 'pending' });
    ok(s.run((st, t) => cmd.decideApproval(st, mercy, a.id, false, 'Ten percent is enough here', t)));
    expect(note().amount).toBe(Math.round(base * (1 - RULES.underwriterDiscountMandatePct / 100)));
  });

  it('refuses refunds and notes that are already part-paid', () => {
    const s = make();
    const { e } = addOne(s);
    const n = Object.values(s.state.notes).find((x) => x.sourceId === e.id)!;
    s.state.notes[n.id] = { ...n, paid: 100 };
    expect(s.run((st, t) => cmd.adjustEndorsementPricing(st, achieng, e.id, 10, 0, 'Late loading', t)).error).toContain('part-paid');
    const refund = Object.values(s.state.endorsements).find((x) => x.premiumDelta < 0);
    if (refund) expect(s.run((st, t) => cmd.adjustEndorsementPricing(st, achieng, refund.id, 10, 0, 'x', t)).error).toContain('add premium');
  });
});

describe('renewal discounts above the mandate', () => {
  it('can be requested, approved and then used to renew', () => {
    const s = make();
    const scheme = Object.values(s.state.schemes).find((x) => x.status === 'live' && !x.renewedTo && daysToExpiry(x, NOW) >= 0 && daysToExpiry(x, NOW) <= 60)!;
    const p = cmd.renewalProposal(s.state, scheme.id, NOW);
    expect(s.run((st, t) => cmd.renewScheme(st, peter, scheme.id, p.rec.loadingPct, 15, '', t)).error).toContain('Send it to management');
    ok(s.run((st, t) => cmd.requestRenewalDiscount(st, peter, scheme.id, p.rec.loadingPct, 15, 'Retention: broker has a cheaper offer', t)));
    const a = Object.values(s.state.approvals).find((x) => x.kind === 'renewal_discount' && x.subjectId === scheme.id)!;
    ok(s.run((st, t) => cmd.decideApproval(st, mercy, a.id, true, 'Keep the account', t)));
    ok(s.run((st, t) => cmd.renewScheme(st, peter, scheme.id, p.rec.loadingPct, 15, '', t)));
    expect(s.state.schemes[scheme.id].discountPct).toBe(15);
    expect(s.events.find((e) => e.type === 'renewal_bound' && e.subject.id === scheme.id)!.mandate).toContain('Mercy Wafula');
  });
});

describe('management approving with different terms', () => {
  const pendingRequest = (s: LedgerStore, subjectId: string) => Object.values(s.state.approvals).find((x) => x.subjectId === subjectId && x.status === 'pending')!;

  it('approves a quote discount with another loading, and the quote is repriced at the approved terms', () => {
    const s = make();
    const q = openQuote(s);
    ok(s.run((st, t) => cmd.adjustQuotePricing(st, achieng, q.id, 0, 15, 'Competing quote at 15% off', t)));
    const a = pendingRequest(s, q.id);
    expect(cmd.requestedTerms(s.state, a)).toEqual({ loadingPct: 0, discountPct: 15 });
    expect(cmd.premiumAtTerms(s.state, a, { loadingPct: 20, discountPct: 15 }, NOW)).toBe(rateCensus(q.census, q.plan, q.startDate, 15, 20).net);
    // Changing the terms needs a note the underwriter can read.
    expect(s.run((st, t) => cmd.decideApproval(st, mercy, a.id, true, '', t, { loadingPct: 20, discountPct: 15 })).error).toMatch(/say why/);
    ok(s.run((st, t) => cmd.decideApproval(st, mercy, a.id, true, 'Heavy manual work: load it before discounting', t, { loadingPct: 20, discountPct: 15 })));
    expect(s.state.quotes[q.id]).toMatchObject({ status: 'quoted', loadingPct: 20, discountPct: 15, premium: rateCensus(q.census, q.plan, q.startDate, 15, 20).net });
    expect(s.state.approvals[a.id]).toMatchObject({ status: 'approved', terms: { loadingPct: 20, discountPct: 15 } });
    const ev = s.events.at(-1)!;
    expect(ev.summary).toMatch(/^Approved with changes: .* Approved at 20% loading and 15% discount, not the 0% loading and 15% discount asked for\./);
    expect(ev.changes).toEqual([{ field: 'loading', before: '0% asked', after: '20% approved' }, { field: 'discount', before: '15% asked', after: '15% approved' }]);
    ok(s.run((st, t) => cmd.bindQuote(st, achieng, q.id, t)));
  });

  it('keeps approved terms inside the rule book, and only on pricing requests', () => {
    const s = make();
    const q = openQuote(s);
    ok(s.run((st, t) => cmd.adjustQuotePricing(st, achieng, q.id, 0, 15, 'Competing quote', t)));
    const a = pendingRequest(s, q.id);
    expect(s.run((st, t) => cmd.decideApproval(st, mercy, a.id, true, 'Too risky', t, { loadingPct: 61, discountPct: 15 })).error).toMatch(/Loading must be between 0 and 60%/);
    expect(s.run((st, t) => cmd.decideApproval(st, mercy, a.id, true, 'Go further', t, { loadingPct: 0, discountPct: 26 })).error).toMatch(/Discount must be between 0 and 25%/);
    const refund = Object.values(s.state.approvals).find((x) => x.kind === 'refund' && x.status === 'pending');
    if (refund) expect(s.run((st, t) => cmd.decideApproval(st, mercy, refund.id, true, 'x', t, { loadingPct: 5, discountPct: 0 })).error).toMatch(/Only a loading or discount request/);
  });

  it('says "a" or "an" before a percentage the way it is spoken', () => {
    expect([8, 10, 11, 15, 18, 25, 80].map(aPct)).toEqual(['an 8%', 'a 10%', 'an 11%', 'a 15%', 'an 18%', 'a 25%', 'an 80%']);
  });

  it('takes the quote\'s own terms as the request for older requests that carry none', () => {
    const s = make();
    const a = s.state.approvals['APR-26-0006'];
    const q = s.state.quotes[a.subjectId];
    expect(cmd.requestedTerms(s.state, a)).toEqual({ loadingPct: q.loadingPct, discountPct: q.discountPct });
    ok(s.run((st, t) => cmd.decideApproval(st, mercy, a.id, true, 'Agree the discount if we load for the bakery ovens', t, { loadingPct: 10, discountPct: 12 })));
    expect(s.state.quotes[q.id]).toMatchObject({ status: 'quoted', loadingPct: 10, discountPct: 12 });
    // The decided request keeps what was asked, so the quote can say what changed.
    expect(s.state.approvals[a.id]).toMatchObject({ payload: { loadingPct: q.loadingPct, discountPct: q.discountPct }, terms: { loadingPct: 10, discountPct: 12 } });
  });

  it('reprices an endorsement at the terms management approved', () => {
    const s = make();
    const e = Object.values(s.state.endorsements).find((x) => x.premiumDelta > 0 && !['reversed', 'cancelled'].includes(x.status)
      && Object.values(s.state.notes).some((n) => n.sourceId === x.id && n.kind === 'debit' && n.paid === 0))!;
    const base = e.premiumDelta;
    ok(s.run((st, t) => cmd.adjustEndorsementPricing(st, achieng, e.id, 0, 20, 'Long-standing client', t)));
    const a = pendingRequest(s, e.id);
    ok(s.run((st, t) => cmd.decideApproval(st, mercy, a.id, true, 'Declared condition: load it, and trim the discount', t, { loadingPct: 25, discountPct: 15 })));
    const note = Object.values(s.state.notes).find((n) => n.sourceId === e.id && n.kind === 'debit')!;
    expect(note.amount).toBe(Math.round(base * 1.25 * 0.85));
    expect(s.state.endorsements[e.id].pricing).toMatchObject({ basePremium: base, loadingPct: 25, discountPct: 15 });
    expect(s.state.endorsements[e.id].basis).toContain('terms set by Mercy Wafula');
  });

  it('holds a renewal to the loading management set, and to the discount it approved', () => {
    const s = make();
    const scheme = Object.values(s.state.schemes).find((x) => x.status === 'live' && !x.renewedTo && daysToExpiry(x, NOW) >= 0 && daysToExpiry(x, NOW) <= 60)!;
    const p = cmd.renewalProposal(s.state, scheme.id, NOW);
    ok(s.run((st, t) => cmd.requestRenewalDiscount(st, peter, scheme.id, p.rec.loadingPct, 15, 'Retention', t)));
    const a = pendingRequest(s, scheme.id);
    const floor = p.rec.loadingPct + 10;
    ok(s.run((st, t) => cmd.decideApproval(st, mercy, a.id, true, 'Claims are rising: keep them but load it', t, { loadingPct: floor, discountPct: 12 })));
    expect(s.events.at(-1)!.summary).toContain(`renew at up to a 12% discount with at least ${aPct(floor)} loading`);
    expect(s.run((st, t) => cmd.renewScheme(st, peter, scheme.id, floor, 15, '', t)).error).toContain('Send it to management');
    expect(s.run((st, t) => cmd.renewScheme(st, peter, scheme.id, floor - 1, 12, 'Client pushed back', t)).error).toContain(`at least ${aPct(floor)} loading`);
    ok(s.run((st, t) => cmd.renewScheme(st, peter, scheme.id, floor, 12, '', t)));
    expect(s.state.schemes[scheme.id]).toMatchObject({ loadingPct: floor, discountPct: 12 });
    expect(s.events.find((e) => e.type === 'renewal_bound' && e.subject.id === scheme.id)!.reason).toBe(`Loading set by Mercy Wafula on approval ${a.id}`);
  });
});
