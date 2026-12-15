import { describe, expect, it } from 'vitest';
import { LedgerStore } from '../store';
import * as cmd from '../commands';
import { evaluateClaim } from '../fraud';
import { censusRepeats, distance, findDuplicates, matchesFor, nameMatch, pairId, swapped } from '../duplicates';
import { defaultDecision, readDeclarations, readProposal } from '../underwriting';
import { annualRate, ageAt, proRata } from '../rating';
import type { Actor } from '../types';

const NOW = Date.parse('2026-12-15T07:00:00Z');
const TODAY = '2026-12-15';
const make = () => new LedgerStore({ storage: null, anchor: NOW });
const achieng: Actor = { name: 'Achieng Otieno', role: 'underwriter' };
const mercy: Actor = { name: 'Mercy Wafula', role: 'management' };
const brian: Actor = { name: 'Brian Kiprono', role: 'claims' };
const member: Actor = { name: 'Member', role: 'customer' };
const faith: Actor = { name: 'Faith Njeri', role: 'finance' };
const ok = (r: { error: string | null }) => expect(r.error).toBeNull();

describe('duplicate members', () => {
  it('matches names in any order, with a typing slip, or one inside the other, but not different first names', () => {
    expect(nameMatch('Mary Otieno', 'otieno  mary')).toBe('same');
    expect(nameMatch('Wanjiku Simiyu', 'Wnajiku Simiyu')).toBe('slip');
    expect(nameMatch('Mary Otieno', 'Mary Atieno Otieno')).toBe('part');
    expect(nameMatch('Brian Otieno', 'Kevin Otieno')).toBeNull();
    expect(nameMatch('Mary Otieno', 'Mercy Otieno')).toBeNull();
    expect(distance('wanjiku', 'wnajiku')).toBe(1);
    expect(swapped('1980-12-05')).toBe('1980-05-12');
    expect(swapped('1980-12-25')).toBeNull();
  });

  it('finds the planted duplicates in the book and nothing else', () => {
    const s = make().state;
    const found = findDuplicates(s, TODAY);
    expect(found.map((p) => p.kind).sort()).toEqual(['other_scheme', 'other_scheme', 'same_scheme', 'shared_phone']);
    const [top] = found;
    expect(top).toMatchObject({ kind: 'other_scheme', reasons: ['Same name', 'Same date of birth'] });
    expect(top.score).toBeGreaterThanOrEqual(0.8);
    expect(found.find((p) => p.kind === 'other_scheme' && p.reasons.includes('Date of birth with day and month swapped'))).toBeTruthy();
    expect(found.find((p) => p.kind === 'shared_phone')!.score).toBeLessThan(0.8);
  });

  it('does not match twins: one family, one birthday, different first names', () => {
    const s = make();
    const scheme = Object.values(s.state.schemes).find((x) => x.status === 'live' && x.endDate > '2027-03-01')!;
    const p = Object.values(s.state.members).find((m) => m.schemeId === scheme.id && m.relation === 'principal')!;
    const surname = p.name.split(' ').at(-1);
    for (const first of ['Baraka', 'Zawadi']) ok(s.run((st, t) => cmd.addMember(st, achieng, scheme.id, { name: `${first} ${surname}`, sex: 'F', dob: '2020-03-03', relation: 'child', principalId: p.id, categoryId: p.categoryId, effectiveDate: TODAY }, t)));
    expect(findDuplicates(s.state, TODAY).filter((x) => x.reasons.includes('Same date of birth') && s.state.members[x.a].dob === '2020-03-03')).toEqual([]);
  });

  it('warns about a person already on cover before they are added again, and about repeats in a census', () => {
    const s = make().state;
    const m = Object.values(s.members).find((x) => x.status === 'live' && x.relation === 'principal')!;
    const hits = matchesFor(s, { name: m.name.split(' ').reverse().join(' '), dob: m.dob, sex: m.sex }, TODAY);
    expect(hits[0].member.id).toBe(m.id);
    expect(matchesFor(s, { name: 'Nobody Here', dob: '1990-01-01' }, TODAY)).toEqual([]);
    expect(censusRepeats([{ name: 'Jane Wairimu', dob: '1988-04-12' }, { name: 'Paul Wairimu', dob: '1986-09-03' }, { name: 'Wairimu Jane', dob: '1988-12-04' }]))
      .toEqual([{ first: 1, second: 3, reasons: ['Same name', 'Date of birth with day and month swapped'] }]);
  });

  it('records a person\'s decision, and leaves the pair out of the list afterwards', () => {
    const s = make();
    const pair = findDuplicates(s.state, TODAY).find((p) => p.kind === 'shared_phone')!;
    expect(s.run((st, t) => cmd.resolveDuplicate(st, faith, pair.a, pair.b, 'not_duplicate', 'x', t)).error).toMatch(/not allowed|cannot|permission/i);
    expect(s.run((st, t) => cmd.resolveDuplicate(st, brian, pair.a, pair.b, 'not_duplicate', '', t)).error).toMatch(/how you know/);
    ok(s.run((st, t) => cmd.resolveDuplicate(st, brian, pair.b, pair.a, 'not_duplicate', 'Husband and wife in two families on one phone, checked with HR', t)));
    expect(s.state.duplicateReviews[pairId(pair.a, pair.b)]).toMatchObject({ outcome: 'not_duplicate', by: 'Brian Kiprono' });
    expect(findDuplicates(s.state, TODAY).find((p) => p.id === pair.id)).toBeUndefined();
    expect(findDuplicates(s.state, TODAY, { includeDecided: true }).find((p) => p.id === pair.id)).toBeTruthy();
  });
});

describe('declared conditions on a new member', () => {
  const setup = () => {
    const s = make();
    const scheme = Object.values(s.state.schemes).find((x) => x.status === 'live' && x.endDate > '2027-06-01' && x.loadingPct === 0 && x.discountPct === 0)!;
    return { s, scheme };
  };

  it('applies the decided terms: a loading on the debit, a waiting period the claims rules respect', () => {
    const { s, scheme } = setup();
    const findings = readDeclarations('Hypertension on amlodipine. Sickle cell disease.');
    const decisions = findings.map(defaultDecision);
    const input = { name: 'Neema Chebet', sex: 'F' as const, dob: '1990-06-06', relation: 'principal' as const, categoryId: scheme.categories[0].id, effectiveDate: TODAY, declaration: { findings, decisions } };
    ok(s.run((st, t) => cmd.addMember(st, achieng, scheme.id, input, t)));
    const m = Object.values(s.state.members).find((x) => x.name === 'Neema Chebet')!;
    expect(m.declaredConditions).toEqual(['Hypertension', 'Sickle cell disease']);
    expect(m.terms!.map((t) => [t.code, t.action, t.loadingPct ?? t.until])).toEqual([['HTN', 'load', 10], ['SCD', 'wait', '2027-12-15']]);
    const plan = scheme.categories[0].plan;
    const base = proRata(annualRate(plan, 'principal', ageAt('1990-06-06', TODAY)), TODAY, scheme.endDate).amount;
    const end = Object.values(s.state.endorsements).find((e) => e.memberIds.includes(m.id))!;
    expect(end.premiumDelta).toBe(Math.round(base * 1.1));
    expect(end.pricing).toMatchObject({ basePremium: base, loadingPct: 10 });
    // A sickle cell claim inside the waiting period is caught by the claims rules.
    const claim = { ...Object.values(s.state.claims)[0], id: 'CLM-TEST', memberId: m.id, schemeId: scheme.id, icd10: 'D57.1', serviceDate: '2027-02-01', submittedAt: '2027-02-02T08:00:00Z', invoiceNo: 'T-1' };
    expect(evaluateClaim(s.state, claim).hits.map((h) => h.rule)).toContain('R-04');
  });

  it('will not add a member while a referred condition has no decision', () => {
    const { s, scheme } = setup();
    const findings = readDeclarations('Kidney disease, on dialysis');
    const r = s.run((st, t) => cmd.addMember(st, achieng, scheme.id, { name: 'Test Person', sex: 'M', dob: '1980-01-01', relation: 'principal', categoryId: scheme.categories[0].id, effectiveDate: TODAY, declaration: { findings, decisions: [null] } }, t));
    expect(r.error).toMatch(/Kidney disease: Choose terms/);
  });

  it('records when the underwriter departs from the guide', () => {
    const { s, scheme } = setup();
    const findings = readDeclarations('Asthma');
    ok(s.run((st, t) => cmd.addMember(st, achieng, scheme.id, { name: 'Imani Wekesa', sex: 'F', dob: '1995-02-02', relation: 'principal', categoryId: scheme.categories[0].id, effectiveDate: TODAY, declaration: { findings, decisions: [{ action: 'standard' }] } }, t)));
    const ev = s.events.find((e) => e.type === 'member_added' && e.summary.includes('Imani Wekesa'))!;
    expect(ev.changes).toEqual([{ field: 'Asthma', before: 'guide: Load 5%', after: 'standard terms' }]);
  });
});

describe('declared conditions on a new quote', () => {
  it('weights the loading by book rate, and carries each term to the member when the quote is bound', () => {
    const s = make();
    const form = 'Name of company: Test Bakers\n1. Jane Wairimu - asthma\n2. Paul Wairimu: high blood pressure, controlled';
    const reading = readProposal(form, Object.values(s.state.intermediaries), 2026);
    const census = [
      { name: 'Jane Wairimu', relation: 'principal' as const, sex: 'F' as const, dob: '1988-04-12', family: 0 },
      { name: 'Paul Wairimu', relation: 'spouse' as const, sex: 'M' as const, dob: '1986-09-03', family: 0 },
      ...Array.from({ length: 6 }, (_, i) => ({ name: `Staff Member${i}`, relation: 'principal' as const, sex: 'M' as const, dob: '1990-01-0' + (i + 1), family: i + 2 })),
    ];
    const decl = cmd.quoteDeclarations({ findings: reading.findings, decisions: reading.findings.map(defaultDecision) }, census, 'STD', '2027-01-01', 'Achieng Otieno', 'x');
    expect(decl.loadingPct).toBeGreaterThan(0);
    expect(decl.loadingPct).toBeLessThan(15);
    ok(s.run((st, t) => cmd.createQuote(st, achieng, { schemeName: 'Test Bakers', industry: 'Manufacturing', county: 'Nairobi', intermediaryId: 'INT-000', plan: 'STD', startDate: '2027-01-01', census, discountPct: 0, declarations: { findings: reading.findings, decisions: reading.findings.map(defaultDecision) } }, t)));
    const q = Object.values(s.state.quotes).find((x) => x.schemeName === 'Test Bakers')!;
    expect(q.loadingPct).toBe(decl.loadingPct);
    expect(q.declarations!.findings.map((f) => [f.person, f.code])).toEqual([['Jane Wairimu', 'AST'], ['Paul Wairimu', 'HTN']]);
    ok(s.run((st, t) => cmd.bindQuote(st, achieng, q.id, t)));
    const paul = Object.values(s.state.members).find((m) => m.name === 'Paul Wairimu' && m.schemeId === s.state.quotes[q.id].schemeId)!;
    expect(paul.terms).toEqual([expect.objectContaining({ code: 'HTN', action: 'load', loadingPct: 10, source: 'high blood pressure' })]);
    expect(paul.declaredConditions).toEqual(['Hypertension']);
  });
});

describe('the AI log and human review', () => {
  it('records a suggestion and what the person did with it', () => {
    const s = make();
    ok(s.run((st, t) => cmd.recordAiSuggestion(st, achieng, { feature: 'declaration_reading', model: 'test', input: 'Declaration, 40 characters', output: 'Asthma, from “pumu”' }, t)));
    const rec = cmd.latestAiRecord(s.state, 'Achieng Otieno');
    expect(rec).toMatchObject({ outcome: 'pending', feature: 'declaration_reading' });
    expect(s.run((st, t) => cmd.resolveAiSuggestion(st, brian, rec.id, 'accepted', '', t)).error).toMatch(/Only the person who asked/);
    ok(s.run((st, t) => cmd.resolveAiSuggestion(st, achieng, rec.id, 'accepted', 'Kept as read', t)));
    expect(s.state.aiRecords[rec.id]).toMatchObject({ outcome: 'accepted', outcomeBy: 'Achieng Otieno', detail: 'Kept as read' });
    expect(s.run((st, t) => cmd.resolveAiSuggestion(st, achieng, rec.id, 'rejected', '', t)).error).toMatch(/already recorded/);
  });

  it('lets a member ask for a person to review, once at a time, and management answer', () => {
    const s = make();
    const seeded = Object.values(s.state.reviews)[0];
    expect(seeded).toMatchObject({ status: 'open', role: 'customer' });
    expect(s.run((st, t) => cmd.requestReview(st, member, seeded.subject, 'Please look again at this one.', t)).error).toMatch(/already open/);
    const claim = Object.values(s.state.claims).find((c) => c.id !== seeded.subject.id)!;
    expect(s.run((st, t) => cmd.requestReview(st, member, { type: 'claim', id: claim.id, label: 'x' }, 'why', t)).error).toMatch(/sentence or two/);
    expect(s.run((st, t) => cmd.requestReview(st, achieng, { type: 'claim', id: claim.id, label: 'x' }, 'Please look again at this one.', t)).error).toBeTruthy();
    ok(s.run((st, t) => cmd.requestReview(st, member, { type: 'claim', id: claim.id, label: 'x' }, 'Please look again at this one.', t)));
    expect(s.run((st, t) => cmd.closeReview(st, mercy, seeded.id, 'upheld', '', t)).error).toMatch(/answer the person will see/);
    ok(s.run((st, t) => cmd.closeReview(st, mercy, seeded.id, 'upheld', 'The visit was for a condition outside the plan; the decision stands.', t)));
    expect(s.state.reviews[seeded.id]).toMatchObject({ status: 'closed', outcome: 'upheld', closedBy: 'Mercy Wafula' });
  });

  it('seeds the log with each kind of outcome', () => {
    const outcomes = Object.values(make().state.aiRecords).map((r) => r.outcome).sort();
    expect(outcomes).toEqual(['accepted', 'edited', 'edited', 'rejected']);
  });
});
