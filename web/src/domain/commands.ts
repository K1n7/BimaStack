// Commands check a request against the rules and return the events to append. They never change state themselves.
import type { CommissionEntry, LedgerEvent, Put, State } from './ledger';
import type {
  Actor, Approval, BenefitHead, CensusLine, Claim, DebitNote, Endorsement, Failsafe, FailsafeKind,
  ImpactLine, LifecycleStatus, Member, PlanCode, Quote, ReasonCode, Relation, ReversalRequest, Scheme, Segment, Sex, PricingTerms,
  MemberTerm, QuoteDeclarations, AiRecord, AiFeature, ReviewRequest, GuideEntry,
} from './types';
import { format, type IdKind } from './ids';
import { PLANS, RULES, aPct, ageAt, annualRate, checkCensus, deletionRefund, fmt, proRata, rateCensus, renewalLoading, daysBetween } from './rating';
import { REVERSAL_EXPIRY_HOURS, WINDOW_LABEL } from './failsafe';
import { CLAIMS_AUTHORITY_LIMIT, REFUND_APPROVAL_THRESHOLD, can } from './permissions';
import { evaluateClaim } from './fraud';
import { schemePremiumOf, SYSTEM } from './synthetic';
import { schemeExperience } from './analytics';
import { declarationsLoading, diffGuide, tidyEntry, termsFrom, termsLoading, termText, validateGuide, type Decision, type Finding } from './underwriting';
import { pairId } from './duplicates';

export type NewEvent = Omit<LedgerEvent, 'seq' | 'id' | 'at'> & { at?: string };

export class RuleError extends Error {}
const fail = (msg: string): never => { throw new RuleError(msg); };

const HOUR = 3_600_000;
const DAY = 86_400_000;

export const REASONS: Record<ReasonCode, string> = {
  wrong_intermediary: 'Wrong intermediary', wrong_plan: 'Wrong plan or benefit', data_entry: 'Data entry error',
  duplicate: 'Duplicate', client_request: 'Client request', underwriting_error: 'Underwriting error', suspected_fraud: 'Suspected fraud',
};

/** Helper that hands out ids for one command and records the counters it used. */
class Ctx {
  counters: Record<string, number> = {};
  constructor(public state: State, public actor: Actor, public now: number) {}
  get iso() { return new Date(this.now).toISOString(); }
  get today() { return this.iso.slice(0, 10); }
  id(kind: IdKind, segment?: string) {
    const n = (this.counters[kind] ?? this.state.counters[kind] ?? 0) + 1;
    this.counters[kind] = n;
    return format(kind, n, this.iso, segment);
  }
  failsafe(kind: FailsafeKind): Failsafe {
    const hours = this.state.config.windows[kind];
    return { kind, startedAt: this.iso, endsAt: new Date(this.now + hours * HOUR).toISOString(), by: this.actor.name };
  }
  withCounters(events: NewEvent[]): NewEvent[] {
    if (events.length) events[0].patch = { ...(events[0].patch ?? {}), counters: { ...(events[0].patch?.counters ?? {}), ...this.counters } };
    return events;
  }
}

function need(actor: Actor, action: Parameters<typeof can>[1]) {
  if (!can(actor.role, action)) fail('Your role cannot do this.');
}

const planName = (p: PlanCode) => PLANS[p].name;
const membersOf = (s: State, schemeId: string) => Object.values(s.members).filter((m) => m.schemeId === schemeId);
const familyOf = (s: State, principalId: string) => Object.values(s.members).filter((m) => m.principalId === principalId);

/** Money or clinical activity attached to a record: it then needs management to reverse, even in failsafe. */
export function activityOn(s: State, target: { type: string; id: string }): string[] {
  const out: string[] = [];
  let schemeId = '', memberIds: string[] = [];
  if (target.type === 'scheme') { schemeId = target.id; memberIds = membersOf(s, target.id).map((m) => m.id); }
  if (target.type === 'endorsement') { const e = s.endorsements[target.id]; schemeId = ''; memberIds = e.memberIds; }
  if (target.type === 'member') memberIds = [target.id];
  const claims = Object.values(s.claims).filter((c) => memberIds.includes(c.memberId) && ['approved', 'partial', 'paid'].includes(c.status));
  if (claims.length) out.push(`${claims.length} approved or paid claim${claims.length > 1 ? 's' : ''}`);
  if (schemeId) {
    const paid = Object.values(s.notes).filter((n) => n.schemeId === schemeId && n.paid > 0);
    if (paid.length) out.push('an allocated receipt');
    if (s.commission.some((c) => c.schemeId === schemeId && c.kind === 'earned')) out.push('commission recorded');
  }
  if (target.type === 'endorsement') {
    const note = Object.values(s.notes).find((n) => n.sourceId === target.id);
    if (note && note.paid > 0) out.push('an allocated receipt');
  }
  return out;
}

// ---------------------------------------------------------------- quotes (UW-01, UW-07)

export interface QuoteInput {
  schemeName: string; segment?: Segment; industry: string; county: string; intermediaryId: string;
  plan: PlanCode; startDate: string; census: CensusLine[]; discountPct: number; loadingPct?: number;
  /** UW-08: conditions read from the proposal form, each with a person's decision. */
  declarations?: DeclarationInput;
}

/** Findings from a declaration and the decision a person made on each; the rules turn them into terms. */
export interface DeclarationInput { findings: Finding[]; decisions: (Decision | null)[]; aiRecordId?: string }

/** A quote's declarations as decided terms, with the scheme loading they add, weighted by book rate. */
export function quoteDeclarations(d: DeclarationInput, census: CensusLine[], plan: PlanCode, startDate: string, by: string, at: string, guide?: State['guide']): QuoteDeclarations {
  const terms = termsFrom(d.findings, d.decisions, startDate, by, at, d.aiRecordId, guide?.entries, guide?.version);
  const findings = terms.map((t, i) => ({
    person: d.findings[i].person ?? '', code: t.code, name: t.name, icd10: t.icd10, action: t.action, source: t.source,
    ...(t.loadingPct ? { loadingPct: t.loadingPct } : {}), ...(t.action === 'wait' ? { months: d.decisions[i]!.months } : {}), ...(t.guide ? { guide: t.guide } : {}),
  }));
  const rates = census.map((l) => ({ name: l.name, rate: annualRate(plan, l.relation, Math.max(0, ageAt(l.dob, startDate))) }));
  return { findings, loadingPct: declarationsLoading(findings, rates), ...(guide ? { guideVersion: guide.version } : {}), by, at, ...(d.aiRecordId ? { aiRecordId: d.aiRecordId } : {}) };
}

export function createQuote(state: State, actor: Actor, input: QuoteInput, now: number): NewEvent[] {
  need(actor, 'quote.create');
  const c = new Ctx(state, actor, now);
  if (!input.schemeName.trim()) fail('Give the scheme a name.');
  if (!input.census.length) fail('Add at least one member to the census.');
  const errors = checkCensus(input.census, input.startDate).filter((i) => i.severity === 'error');
  if (errors.length) fail(`The census has ${errors.length} error${errors.length > 1 ? 's' : ''} to fix first.`);
  if (input.discountPct < 0 || input.discountPct > RULES.maxDiscountPct) fail(`Discount must be between 0 and ${RULES.maxDiscountPct}%.`);
  const principals = input.census.filter((x) => x.relation === 'principal').length;
  const segment: Segment = input.segment ?? (principals < RULES.minSmeLives ? 'Micro' : 'SME');
  let declarations: QuoteDeclarations | undefined;
  if (input.declarations?.findings.length) {
    try { declarations = quoteDeclarations(input.declarations, input.census, input.plan, input.startDate, actor.name, c.iso, state.guide); }
    catch (e) { fail(e instanceof Error ? e.message : 'A declared condition needs a decision.'); }
  }
  const loadingPct = Math.round(((input.loadingPct ?? 0) + (declarations?.loadingPct ?? 0)) * 10) / 10;
  if (loadingPct < 0 || loadingPct > RULES.maxLoadingPct) fail(`Loading must be between 0 and ${RULES.maxLoadingPct}%.`);
  const r = rateCensus(input.census, input.plan, input.startDate, input.discountPct, loadingPct);
  const quote: Quote = {
    id: c.id('quote', segment === 'Micro' ? 'MIC' : 'SME'), schemeName: input.schemeName.trim(), segment, industry: input.industry, county: input.county,
    intermediaryId: input.intermediaryId, plan: input.plan, startDate: input.startDate, census: input.census,
    discountPct: input.discountPct, loadingPct, premium: r.net, status: 'quoted', createdBy: actor.name, createdAt: c.iso,
    ...(declarations ? { declarations } : {}),
  };
  // Intermediaries quote within band only: any discount from them is a referral (IN-01).
  const mandate = actor.role === 'intermediary' ? 0 : RULES.underwriterDiscountMandatePct;
  const events: NewEvent[] = [];
  const put: Put = { quotes: [quote] };
  if (input.discountPct > mandate || (actor.role === 'intermediary' && (input.loadingPct ?? 0) !== 0)) {
    const a: Approval = {
      id: c.id('approval'), kind: 'discount', subjectId: quote.id,
      summary: `${input.discountPct}% discount on ${quote.schemeName}, above the ${mandate}% ${actor.role === 'intermediary' ? 'intermediary band' : 'underwriter mandate'}.`,
      amount: r.discount, requestedBy: actor.name, requestedAt: c.iso, status: 'pending',
    };
    quote.status = 'pending'; quote.approvalId = a.id; put.approvals = [a];
  }
  events.push({
    actor, type: 'quote_created', subject: { type: 'quote', id: quote.id, label: quote.schemeName },
    summary: `Quoted ${quote.schemeName}: ${input.census.length} lives on ${planName(input.plan)}, KES ${fmt(r.net)} a year${input.discountPct ? ` after ${aPct(input.discountPct)} discount` : ''}${declarations ? `; ${declarations.findings.length} declared condition${declarations.findings.length === 1 ? '' : 's'} add${declarations.findings.length === 1 ? 's' : ''} a ${declarations.loadingPct}% loading` : ''}.`,
    put, mandate: `${mandate}% discount authority`,
  });
  if (quote.approvalId) events.push({ actor, type: 'approval_requested', subject: { type: 'approval', id: quote.approvalId, label: quote.schemeName }, summary: `Asked management to approve ${aPct(input.discountPct)} discount on ${quote.schemeName}.` });
  return c.withCounters(events);
}

/** The loading and discount a pricing request asked for. Older quote requests carry none, so the quote's own terms stand in. */
export function requestedTerms(state: State, a: Approval): PricingTerms | null {
  if (a.kind !== 'discount' && a.kind !== 'renewal_discount') return null;
  const p = a.payload as Partial<PricingTerms> | undefined;
  if (p && typeof p.loadingPct === 'number' && typeof p.discountPct === 'number') return { loadingPct: p.loadingPct, discountPct: p.discountPct };
  const q = (a.subjectType ?? 'quote') === 'quote' ? state.quotes[a.subjectId] : undefined;
  return q ? { loadingPct: q.loadingPct, discountPct: q.discountPct } : null;
}

/** What the record would cost at the given terms: the quote's annual premium, the endorsement's debit, or the renewal premium. */
export function premiumAtTerms(state: State, a: Approval, t: PricingTerms, now: number): number | null {
  const at = (base: number) => Math.round(base * (1 + t.loadingPct / 100) * (1 - t.discountPct / 100));
  if (a.kind === 'renewal_discount') return state.schemes[a.subjectId] ? at(renewalProposal(state, a.subjectId, now).base) : null;
  if (a.kind !== 'discount') return null;
  if (a.subjectType === 'endorsement') { const e = state.endorsements[a.subjectId]; return e ? at(e.pricing?.basePremium ?? e.premiumDelta) : null; }
  const q = state.quotes[a.subjectId];
  return q ? rateCensus(q.census, q.plan, q.startDate, t.discountPct, t.loadingPct).net : null;
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const termsText = (t: PricingTerms) => `${t.loadingPct}% loading and ${t.discountPct}% discount`;

/**
 * Approves or rejects a request. On a pricing request, management may approve different terms from those asked
 * for (another loading, or a different discount up to the maximum); the approved terms are what apply, and the
 * change needs a note so the underwriter knows why.
 */
export function decideApproval(state: State, actor: Actor, id: string, approve: boolean, note: string, now: number, terms?: PricingTerms): NewEvent[] {
  need(actor, 'approval.decide');
  const c = new Ctx(state, actor, now);
  const a = state.approvals[id] ?? fail('That approval no longer exists.');
  if (a.status !== 'pending') fail('This request has already been decided.');
  if (a.requestedBy === actor.name) fail('You raised this request, so another manager has to decide it.');
  if (!approve && !note.trim()) fail('Give a reason for the rejection.');
  const asked = requestedTerms(state, a);
  const final = approve && asked ? (terms ?? asked) : null;
  const changed = !!final && !!asked && (final.loadingPct !== asked.loadingPct || final.discountPct !== asked.discountPct);
  if (terms && !asked) fail('Only a loading or discount request can be approved with different terms.');
  if (final) checkTerms(final.loadingPct, final.discountPct, 'approval');
  if (changed && !note.trim()) fail('You changed the terms, so say why in the note. The underwriter sees it.');
  const decided: Approval = {
    ...a, status: approve ? 'approved' : 'rejected', decidedBy: actor.name, decidedAt: c.iso, decisionNote: note.trim(), ...(final ? { terms: final } : {}),
    ...(asked ? { payload: { ...a.payload, loadingPct: asked.loadingPct, discountPct: asked.discountPct } } : {}),
  };
  const put: Put = { approvals: [decided] };
  let summary = `${approve ? (changed ? 'Approved with changes' : 'Approved') : 'Rejected'}: ${a.summary}`;
  if (changed) summary += ` Approved at ${termsText(final!)}, not the ${termsText(asked!)} asked for.`;
  const changes = changed ? [
    { field: 'loading', before: `${asked!.loadingPct}% asked`, after: `${final!.loadingPct}% approved` },
    { field: 'discount', before: `${asked!.discountPct}% asked`, after: `${final!.discountPct}% approved` },
  ] : undefined;
  if (a.kind === 'discount' && (a.subjectType ?? 'quote') === 'quote') {
    const q = state.quotes[a.subjectId];
    if (q) {
      if (approve) {
        const r = rateCensus(q.census, q.plan, q.startDate, final!.discountPct, final!.loadingPct);
        put.quotes = [{ ...q, status: 'quoted', loadingPct: final!.loadingPct, discountPct: final!.discountPct, premium: r.net }];
        if (changed) summary += ` The quote is now KES ${fmt(r.net)} a year.`;
      } else {
        const disc = Math.min(q.discountPct, RULES.underwriterDiscountMandatePct);
        const r = rateCensus(q.census, q.plan, q.startDate, disc, q.loadingPct);
        put.quotes = [{ ...q, status: 'quoted', discountPct: disc, premium: r.net }];
        summary += ` The quote was repriced at ${aPct(disc)} discount.`;
      }
    }
  }
  if (a.kind === 'discount' && a.subjectType === 'endorsement') {
    const e = state.endorsements[a.subjectId];
    const why = (a.payload as { reason?: string } | undefined)?.reason ?? '';
    if (e && asked) {
      const load = approve ? final!.loadingPct : asked.loadingPct;
      const disc = approve ? final!.discountPct : Math.min(asked.discountPct, RULES.underwriterDiscountMandatePct);
      const priced = priceEndorsement(state, e, load, disc, changed ? `${why}; terms set by ${actor.name}: ${note.trim()}` : why, a.requestedBy, c.iso);
      put.endorsements = [priced.endorsement];
      put.notes = [priced.note];
      summary += ` Debit note ${priced.note.id} is now KES ${fmt(priced.note.amount)}${approve ? '' : ` at ${aPct(disc)} discount`}.`;
    }
  }
  if (a.kind === 'renewal_discount' && asked) {
    summary += approve
      ? ` ${a.requestedBy} can now renew at up to ${aPct(final!.discountPct)} discount${final!.loadingPct ? ` with at least ${aPct(final!.loadingPct)} loading` : ''}.`
      : ` The renewal stays within the ${RULES.underwriterDiscountMandatePct}% mandate.`;
  }
  if (a.kind === 'refund' && approve) {
    const e = state.endorsements[a.subjectId];
    const note2: DebitNote = { id: c.id('credit'), schemeId: e.schemeId, kind: 'credit', amount: a.amount ?? 0, date: c.today, dueDate: c.today, reason: `Refund for ${e.id}`, sourceId: e.id, paid: 0 };
    put.notes = [note2];
    summary += ` Credit note ${note2.id} issued.`;
  }
  if (a.kind === 'member_request') put.approvals = [{ ...decided, status: approve ? 'approved' : 'rejected' }];
  return c.withCounters([{ actor, type: 'approval_decided', subject: { type: 'approval', id, label: a.summary }, summary, reason: note.trim() || undefined, put, mandate: 'Management', ...(changes ? { changes } : {}) }]);
}

// ---------------------------------------------------------------- pricing adjustments (UW-07)

/** The largest discount a role may give without asking: underwriters their mandate, management the rule book's maximum. */
export function discountAuthority(actor: Actor): number {
  return actor.role === 'management' ? RULES.maxDiscountPct : actor.role === 'intermediary' ? 0 : RULES.underwriterDiscountMandatePct;
}

function checkTerms(loadingPct: number, discountPct: number, reason: string) {
  if (!Number.isFinite(loadingPct) || loadingPct < 0 || loadingPct > RULES.maxLoadingPct) fail(`Loading must be between 0 and ${RULES.maxLoadingPct}%.`);
  if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > RULES.maxDiscountPct) fail(`Discount must be between 0 and ${RULES.maxDiscountPct}%.`);
  if (!reason.trim()) fail('Record the reason for the loading or discount.');
}

/** A request for the same record that nobody has decided yet is replaced, not left hanging. */
function withdrawPending(state: State, subjectId: string, iso: string): Approval[] {
  return Object.values(state.approvals).filter((a) => a.subjectId === subjectId && a.status === 'pending' && (a.kind === 'discount' || a.kind === 'renewal_discount'))
    .map((a) => ({ ...a, status: 'withdrawn' as const, decidedAt: iso, decisionNote: 'Replaced by a newer pricing request.' }));
}

/** Prices an endorsement's debit from its original premium, and updates its unpaid debit note to match. */
function priceEndorsement(state: State, e: Endorsement, loadingPct: number, discountPct: number, reason: string, by: string, iso: string) {
  const note = Object.values(state.notes).find((n) => n.sourceId === e.id && n.kind === 'debit') ?? fail(`${e.id} has no debit note to adjust.`);
  if (note.paid > 0) fail(`Debit note ${note.id} is already part-paid. Adjust the premium with a separate endorsement instead.`);
  const basePremium = e.pricing?.basePremium ?? e.premiumDelta;
  const amount = Math.round(basePremium * (1 + loadingPct / 100) * (1 - discountPct / 100));
  const terms = [loadingPct ? `${loadingPct}% loading` : '', discountPct ? `${discountPct}% discount` : ''].filter(Boolean).join(' and ') || 'no loading or discount';
  const basis = `${e.basis.replace(/ Adjusted: .*$/, '')} Adjusted: ${terms} on KES ${fmt(basePremium)}, so KES ${fmt(amount)} (${reason.trim()}).`;
  return {
    endorsement: { ...e, premiumDelta: amount, basis, approvalId: undefined, pricing: { basePremium, loadingPct, discountPct, reason: reason.trim(), by, at: iso } },
    note: { ...note, amount },
  };
}

export function adjustQuotePricing(state: State, actor: Actor, quoteId: string, loadingPct: number, discountPct: number, reason: string, now: number): NewEvent[] {
  need(actor, 'pricing.adjust');
  const c = new Ctx(state, actor, now);
  const q = state.quotes[quoteId] ?? fail('Quote not found.');
  if (!['quoted', 'pending'].includes(q.status)) fail(`A ${q.status} quote cannot be repriced.`);
  checkTerms(loadingPct, discountPct, reason);
  if (loadingPct === q.loadingPct && discountPct === q.discountPct && q.status === 'quoted') fail('Those are already the terms on this quote.');
  const r = rateCensus(q.census, q.plan, q.startDate, discountPct, loadingPct);
  const authority = discountAuthority(actor);
  const needsApproval = discountPct > authority;
  const approval: Approval | undefined = needsApproval ? {
    id: c.id('approval'), kind: 'discount', subjectType: 'quote', subjectId: q.id,
    summary: `${discountPct}% discount on ${q.schemeName}, above the ${authority}% underwriter mandate.`,
    amount: r.discount, requestedBy: actor.name, requestedAt: c.iso, status: 'pending', payload: { loadingPct, discountPct, reason: reason.trim() },
  } : undefined;
  const updated: Quote = { ...q, loadingPct, discountPct, premium: r.net, status: needsApproval ? 'pending' : 'quoted', approvalId: approval?.id };
  const events: NewEvent[] = [{
    actor, type: 'pricing_adjusted', subject: { type: 'quote', id: q.id, label: q.schemeName },
    summary: `Repriced quote ${q.id} for ${q.schemeName}: ${loadingPct}% loading, ${discountPct}% discount, KES ${fmt(r.net)} a year${needsApproval ? ', sent to management for the discount' : ''}.`,
    reason: reason.trim(), mandate: actor.role === 'management' ? 'Management' : `${authority}% discount authority`,
    changes: [{ field: 'loading', before: `${q.loadingPct}%`, after: `${loadingPct}%` }, { field: 'discount', before: `${q.discountPct}%`, after: `${discountPct}%` }, { field: 'premium', before: `KES ${fmt(q.premium)}`, after: `KES ${fmt(r.net)}` }],
    put: { quotes: [updated], approvals: [...withdrawPending(state, q.id, c.iso), ...(approval ? [approval] : [])] },
  }];
  if (approval) events.push({ actor, type: 'approval_requested', subject: { type: 'approval', id: approval.id, label: q.schemeName }, summary: `Asked management to approve ${aPct(discountPct)} discount on ${q.schemeName}.` });
  return c.withCounters(events);
}

export function adjustEndorsementPricing(state: State, actor: Actor, endorsementId: string, loadingPct: number, discountPct: number, reason: string, now: number): NewEvent[] {
  need(actor, 'pricing.adjust');
  const c = new Ctx(state, actor, now);
  const e = state.endorsements[endorsementId] ?? fail('Endorsement not found.');
  const s = state.schemes[e.schemeId];
  if (['reversed', 'cancelled'].includes(e.status)) fail(`A ${e.status} endorsement cannot be repriced.`);
  if ((e.pricing?.basePremium ?? e.premiumDelta) <= 0) fail('Only endorsements that add premium can be loaded or discounted.');
  checkTerms(loadingPct, discountPct, reason);
  const authority = discountAuthority(actor);
  if (discountPct > authority) {
    const preview = priceEndorsement(state, e, loadingPct, discountPct, reason, actor.name, c.iso);
    const approval: Approval = {
      id: c.id('approval'), kind: 'discount', subjectType: 'endorsement', subjectId: e.id,
      summary: `${discountPct}% discount on endorsement ${e.id} for ${s.name}, above the ${authority}% underwriter mandate.`,
      amount: (e.pricing?.basePremium ?? e.premiumDelta) - preview.note.amount, requestedBy: actor.name, requestedAt: c.iso, status: 'pending',
      payload: { loadingPct, discountPct, reason: reason.trim() },
    };
    return c.withCounters([
      { actor, type: 'approval_requested', subject: { type: 'approval', id: approval.id, label: s.name }, schemeId: s.id,
        summary: `Asked management to approve ${aPct(discountPct)} discount on endorsement ${e.id} for ${s.name}.`, reason: reason.trim(),
        put: { approvals: [...withdrawPending(state, e.id, c.iso), approval], endorsements: [{ ...e, approvalId: approval.id }] } },
    ]);
  }
  const priced = priceEndorsement(state, e, loadingPct, discountPct, reason, actor.name, c.iso);
  return c.withCounters([{
    actor, type: 'pricing_adjusted', subject: { type: 'endorsement', id: e.id, label: s.name }, schemeId: s.id,
    summary: `Repriced endorsement ${e.id} for ${s.name}: ${loadingPct}% loading, ${discountPct}% discount; debit note ${priced.note.id} is now KES ${fmt(priced.note.amount)}.`,
    reason: reason.trim(), mandate: actor.role === 'management' ? 'Management' : `${authority}% discount authority`,
    changes: [{ field: 'debit', before: `KES ${fmt(e.premiumDelta)}`, after: `KES ${fmt(priced.note.amount)}` }],
    put: { endorsements: [priced.endorsement], notes: [priced.note], approvals: withdrawPending(state, e.id, c.iso) },
  }]);
}

/** The newest approved renewal discount for a scheme that covers the discount asked for, if any. */
export function approvedRenewalDiscount(state: State, schemeId: string, discountPct: number): Approval | undefined {
  return Object.values(state.approvals)
    .filter((a) => a.kind === 'renewal_discount' && a.subjectId === schemeId && a.status === 'approved' && (a.terms?.discountPct ?? (a.payload as { discountPct?: number } | undefined)?.discountPct ?? 0) >= discountPct)
    .sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''))[0];
}

export function requestRenewalDiscount(state: State, actor: Actor, schemeId: string, loadingPct: number, discountPct: number, reason: string, now: number): NewEvent[] {
  need(actor, 'renew');
  const c = new Ctx(state, actor, now);
  const s = state.schemes[schemeId] ?? fail('Scheme not found.');
  if (s.renewedTo) fail('This scheme has already been renewed.');
  checkTerms(loadingPct, discountPct, reason);
  if (discountPct <= RULES.underwriterDiscountMandatePct) fail(`${cap(aPct(discountPct))} discount is within your mandate: renew directly.`);
  const approval: Approval = {
    id: c.id('approval'), kind: 'renewal_discount', subjectType: 'scheme', subjectId: s.id,
    summary: `${discountPct}% renewal discount on ${s.name}, above the ${RULES.underwriterDiscountMandatePct}% underwriter mandate.`,
    requestedBy: actor.name, requestedAt: c.iso, status: 'pending', payload: { loadingPct, discountPct, reason: reason.trim() },
  };
  return c.withCounters([{
    actor, type: 'approval_requested', subject: { type: 'approval', id: approval.id, label: s.name }, schemeId: s.id,
    summary: `Asked management to approve ${aPct(discountPct)} renewal discount on ${s.name}.`, reason: reason.trim(),
    put: { approvals: [...withdrawPending(state, s.id, c.iso), approval] },
  }]);
}

// ---------------------------------------------------------------- binding (ST-02)

export function bindQuote(state: State, actor: Actor, quoteId: string, now: number): NewEvent[] {
  need(actor, 'quote.bind');
  const c = new Ctx(state, actor, now);
  const q = state.quotes[quoteId] ?? fail('Quote not found.');
  if (q.status === 'pending') fail('This quote is waiting for a discount approval.');
  if (q.status === 'bound') fail('This quote is already bound.');
  const errs = checkCensus(q.census, q.startDate).filter((x) => x.severity === 'error');
  if (errs.length) fail('The census has errors; fix them on a new quote.');
  const segCode = q.segment === 'Micro' ? 'MIC' : 'SME';
  const fs = c.failsafe('scheme_bound');
  const end = new Date(Date.parse(q.startDate) + 364 * DAY).toISOString().slice(0, 10);
  const scheme: Scheme = {
    id: c.id('policy', segCode), quoteId: q.id, name: q.schemeName, segment: q.segment, industry: q.industry, county: q.county,
    intermediaryId: q.intermediaryId, underwriter: actor.name, categories: [{ id: 'CAT-A', name: 'All staff', plan: q.plan }],
    startDate: q.startDate, endDate: end, status: 'failsafe', failsafe: fs, discountPct: q.discountPct, loadingPct: q.loadingPct,
  };
  const ids: string[] = [];
  const members: Member[] = q.census.map((line) => {
    const id = c.id('member'); ids.push(id);
    return { id, schemeId: scheme.id, principalId: '', relation: line.relation, name: line.name, sex: line.sex, dob: line.dob, categoryId: 'CAT-A', entryDate: q.startDate, startDate: q.startDate, status: 'failsafe' as LifecycleStatus, failsafe: fs, declaredConditions: [] };
  });
  members.forEach((m, i) => { m.principalId = ids[q.census[i].family]; });
  // UW-08: each declared condition goes to the member it names, with its terms counted from the start date.
  const key = (n: string) => n.toLowerCase().replace(/\s+/g, ' ').trim();
  for (const f of q.declarations?.findings ?? []) {
    const m = members.find((x) => key(x.name) === key(f.person));
    if (!m) continue;
    m.declaredConditions = [...new Set([...m.declaredConditions, f.name])];
    const until = f.action === 'wait' && f.months ? new Date(Date.UTC(+q.startDate.slice(0, 4), +q.startDate.slice(5, 7) - 1 + f.months, +q.startDate.slice(8, 10))).toISOString().slice(0, 10) : undefined;
    m.terms = [...(m.terms ?? []), {
      code: f.code, name: f.name, icd10: f.icd10, action: f.action, ...(f.loadingPct ? { loadingPct: f.loadingPct } : {}), ...(until ? { until } : {}),
      source: f.source, ...(f.guide ? { guide: f.guide } : {}), ...(q.declarations!.guideVersion ? { guideVersion: q.declarations!.guideVersion } : {}),
      by: q.declarations!.by, at: q.declarations!.at, ...(q.declarations!.aiRecordId ? { aiRecordId: q.declarations!.aiRecordId } : {}),
    }];
  }
  const premium = schemePremiumOf(scheme, members);
  const dn: DebitNote = { id: c.id('debit'), schemeId: scheme.id, kind: 'debit', amount: premium, date: c.today, dueDate: new Date(now + 30 * DAY).toISOString().slice(0, 10), reason: 'New business: annual premium', sourceId: q.id, paid: 0 };
  return c.withCounters([
    {
      actor, type: 'scheme_bound', subject: { type: 'scheme', id: scheme.id, label: scheme.name }, schemeId: scheme.id,
      summary: `Bound ${scheme.name} from ${q.id}: ${members.length} lives, KES ${fmt(premium)} a year, cover from ${q.startDate}.`,
      put: { schemes: [scheme], members, notes: [dn], quotes: [{ ...q, status: 'bound', schemeId: scheme.id }] },
      changes: [{ field: 'status', before: 'Quoted', after: 'Live · failsafe' }],
    },
    { actor, type: 'failsafe_started', subject: { type: 'scheme', id: scheme.id, label: scheme.name }, schemeId: scheme.id, summary: `${scheme.name} is live in failsafe until ${fs.endsAt}.` },
  ]);
}

// ---------------------------------------------------------------- endorsements (UW-02, UW-03, UW-04, ST-03)

export interface AddMemberInput { name: string; sex: Sex; dob: string; relation: Relation; principalId?: string; categoryId: string; effectiveDate: string; declared?: string; declaration?: DeclarationInput }

export function addMember(state: State, actor: Actor, schemeId: string, input: AddMemberInput, now: number): NewEvent[] {
  need(actor, 'endorse');
  const c = new Ctx(state, actor, now);
  const s = state.schemes[schemeId] ?? fail('Scheme not found.');
  if (!['live', 'failsafe'].includes(s.status)) fail('Members can only be added to a scheme on cover.');
  if (!input.name.trim()) fail('Enter the member’s name.');
  if (input.effectiveDate < s.startDate || input.effectiveDate > s.endDate) fail(`The effective date must fall between ${s.startDate} and ${s.endDate}.`);
  const issues = checkCensus([{ name: input.name, relation: input.relation, sex: input.sex, dob: input.dob, family: 0 }], input.effectiveDate)
    .filter((i) => i.severity === 'error' && !i.message.startsWith('Dependant has no principal'));
  if (issues.length) fail(issues[0].message);
  if (input.relation !== 'principal' && !input.principalId) fail('Choose the principal this dependant belongs to.');
  const principal = input.principalId ? state.members[input.principalId] : undefined;
  // UW-08: decided terms for any conditions declared on joining. The guide proposes; a person has decided each.
  let terms: MemberTerm[] = [];
  if (input.declaration?.findings.length) {
    try { terms = termsFrom(input.declaration.findings, input.declaration.decisions, input.effectiveDate, actor.name, c.iso, input.declaration.aiRecordId, state.guide.entries, state.guide.version); }
    catch (e) { fail(e instanceof Error ? e.message : 'A declared condition needs a decision.'); }
  }
  const memberLoading = termsLoading(terms);
  const fs = c.failsafe('member_add');
  const id = c.id('member');
  const member: Member = {
    id, schemeId, principalId: input.relation === 'principal' ? id : input.principalId!, relation: input.relation, name: input.name.trim(),
    sex: input.sex, dob: input.dob, categoryId: principal?.categoryId ?? input.categoryId, entryDate: input.effectiveDate,
    startDate: input.effectiveDate, status: 'failsafe', failsafe: fs,
    declaredConditions: [...new Set([...(input.declared ? [input.declared] : []), ...terms.map((t) => t.name)])],
    ...(terms.length ? { terms } : {}),
  };
  const plan = s.categories.find((x) => x.id === member.categoryId)!.plan;
  const annual = Math.round(annualRate(plan, member.relation, ageAt(member.dob, input.effectiveDate)) * (1 + s.loadingPct / 100) * (1 - s.discountPct / 100));
  const pr = proRata(annual, input.effectiveDate, s.endDate);
  const amount = Math.round(pr.amount * (1 + memberLoading / 100));
  const declaredText = terms.map((t) => `${t.name}: ${termText(t)}`).join('; ');
  const end: Endorsement = {
    id: c.id('endorsement'), schemeId, type: 'member_add', memberIds: [id], effectiveDate: input.effectiveDate, premiumDelta: amount,
    basis: `${pr.days} days from ${input.effectiveDate} to ${s.endDate} of KES ${fmt(annual)} a year, pro rata.${memberLoading ? ` Declared conditions add a ${memberLoading}% loading, so KES ${fmt(amount)}.` : ''}`,
    status: 'failsafe', failsafe: fs, createdBy: actor.name, createdAt: c.iso, details: { member: member.name, relation: member.relation },
    ...(memberLoading ? { pricing: { basePremium: pr.amount, loadingPct: memberLoading, discountPct: 0, reason: `Declared on joining: ${declaredText}`, by: actor.name, at: c.iso } } : {}),
  };
  const dn: DebitNote = { id: c.id('debit'), schemeId, kind: 'debit', amount, date: c.today, dueDate: new Date(now + 30 * DAY).toISOString().slice(0, 10), reason: `Member addition ${end.id}`, sourceId: end.id, paid: 0 };
  return c.withCounters([
    { actor, type: 'member_added', subject: { type: 'endorsement', id: end.id, label: s.name }, schemeId, summary: `Added ${member.name} (${member.relation}) to ${s.name} from ${input.effectiveDate}; debit note ${dn.id} for KES ${fmt(amount)}.${terms.length ? ` Declared: ${declaredText}.` : ''}`, put: { members: [member], endorsements: [end], notes: [dn] },
      ...(terms.some((t) => t.guide) ? { changes: terms.filter((t) => t.guide).map((t) => ({ field: t.name, before: `guide: ${t.guide}`, after: termText(t) })) } : {}) },
    { actor, type: 'failsafe_started', subject: { type: 'endorsement', id: end.id, label: s.name }, schemeId, summary: `${end.id} is live in failsafe until ${fs.endsAt}.` },
  ]);
}

export function deleteMember(state: State, actor: Actor, memberId: string, effectiveDate: string, now: number): NewEvent[] {
  need(actor, 'endorse');
  const c = new Ctx(state, actor, now);
  const m = state.members[memberId] ?? fail('Member not found.');
  const s = state.schemes[m.schemeId];
  if (['cancelled', 'reversed', 'lapsed'].includes(m.status)) fail('This member is already off cover.');
  if (effectiveDate < m.startDate || effectiveDate > s.endDate) fail(`The effective date must fall between ${m.startDate} and ${s.endDate}.`);
  const leaving = m.relation === 'principal' ? familyOf(state, m.id).filter((x) => !['cancelled', 'reversed'].includes(x.status)) : [m];
  const fs = c.failsafe('member_delete');
  let refund = 0, claimsPaid = 0;
  const bases: string[] = [];
  for (const x of leaving) {
    const plan = s.categories.find((k) => k.id === x.categoryId)!.plan;
    const annual = Math.round(annualRate(plan, x.relation, ageAt(x.dob, s.startDate)) * (1 + s.loadingPct / 100) * (1 - s.discountPct / 100));
    const paid = Object.values(state.claims).filter((k) => k.memberId === x.id && ['approved', 'partial', 'paid'].includes(k.status)).reduce((a, k) => a + (k.approved ?? 0), 0);
    const r = deletionRefund(annual, effectiveDate, s.endDate, paid);
    refund += r.refund; claimsPaid += paid;
    bases.push(`${x.name}: ${r.basis}`);
  }
  const updated = leaving.map((x) => ({ ...x, endDate: effectiveDate, status: 'failsafe' as LifecycleStatus, failsafe: fs }));
  const end: Endorsement = {
    id: c.id('endorsement'), schemeId: s.id, type: 'member_delete', memberIds: leaving.map((x) => x.id), effectiveDate, premiumDelta: -refund,
    basis: bases.join(' '), status: 'failsafe', failsafe: fs, createdBy: actor.name, createdAt: c.iso,
    details: { member: m.name, leaving: String(leaving.length), claimsPaid: String(claimsPaid) },
  };
  const put: Put = { members: updated, endorsements: [end] };
  const events: NewEvent[] = [];
  let tail = refund === 0 ? 'no refund is due.' : '';
  if (refund > REFUND_APPROVAL_THRESHOLD) {
    const a: Approval = { id: c.id('approval'), kind: 'refund', subjectId: end.id, summary: `Refund of KES ${fmt(refund)} on ${s.name} for ${m.name}, above the KES ${fmt(REFUND_APPROVAL_THRESHOLD)} threshold.`, amount: refund, requestedBy: actor.name, requestedAt: c.iso, status: 'pending' };
    put.approvals = [a];
    tail = `refund of KES ${fmt(refund)} sent for management approval.`;
  } else if (refund > 0) {
    const cn: DebitNote = { id: c.id('credit'), schemeId: s.id, kind: 'credit', amount: refund, date: c.today, dueDate: c.today, reason: `Member deletion ${end.id}`, sourceId: end.id, paid: 0 };
    put.notes = [cn];
    tail = `credit note ${cn.id} for KES ${fmt(refund)}.`;
  }
  events.push({ actor, type: 'member_deleted', subject: { type: 'endorsement', id: end.id, label: s.name }, schemeId: s.id, summary: `Removed ${m.name}${leaving.length > 1 ? ` and ${leaving.length - 1} dependant${leaving.length > 2 ? 's' : ''}` : ''} from ${s.name} from ${effectiveDate}; ${tail}`, put });
  events.push({ actor, type: 'failsafe_started', subject: { type: 'endorsement', id: end.id, label: s.name }, schemeId: s.id, summary: `${end.id} is live in failsafe until ${fs.endsAt}.` });
  return c.withCounters(events);
}

export function moveCategory(state: State, actor: Actor, principalId: string, toCategoryId: string, effectiveDate: string, now: number): NewEvent[] {
  need(actor, 'endorse');
  const c = new Ctx(state, actor, now);
  const p = state.members[principalId] ?? fail('Member not found.');
  const s = state.schemes[p.schemeId];
  if (p.categoryId === toCategoryId) fail('The member is already in that category.');
  const from = s.categories.find((k) => k.id === p.categoryId)!, to = s.categories.find((k) => k.id === toCategoryId) ?? fail('Category not found.');
  if (effectiveDate < s.startDate || effectiveDate > s.endDate) fail(`The effective date must fall between ${s.startDate} and ${s.endDate}.`);
  const fam = familyOf(state, p.id).filter((x) => !['cancelled', 'reversed'].includes(x.status));
  const fs = c.failsafe('category_move');
  let delta = 0;
  for (const x of fam) {
    const age = ageAt(x.dob, s.startDate);
    const diff = annualRate(to.plan, x.relation, age) - annualRate(from.plan, x.relation, age);
    delta += proRata(Math.round(diff * (1 + s.loadingPct / 100) * (1 - s.discountPct / 100)), effectiveDate, s.endDate).amount;
  }
  const end: Endorsement = {
    id: c.id('endorsement'), schemeId: s.id, type: 'category_move', memberIds: fam.map((x) => x.id), effectiveDate, premiumDelta: delta,
    basis: `Rate difference between ${planName(from.plan)} and ${planName(to.plan)} for ${fam.length} ${fam.length > 1 ? 'lives' : 'life'}, pro rata from ${effectiveDate}. Benefits already used carry over; the waiting clock does not reset.`,
    status: 'failsafe', failsafe: fs, createdBy: actor.name, createdAt: c.iso, details: { member: p.name, from: from.name, to: to.name },
  };
  const note: DebitNote = { id: c.id(delta >= 0 ? 'debit' : 'credit'), schemeId: s.id, kind: delta >= 0 ? 'debit' : 'credit', amount: Math.abs(delta), date: c.today, dueDate: new Date(now + 30 * DAY).toISOString().slice(0, 10), reason: `Category move ${end.id}`, sourceId: end.id, paid: 0 };
  return c.withCounters([
    { actor, type: 'category_moved', subject: { type: 'endorsement', id: end.id, label: s.name }, schemeId: s.id, summary: `Moved ${p.name}'s family from ${from.name} to ${to.name} on ${s.name} from ${effectiveDate}; ${delta >= 0 ? 'debit' : 'credit'} KES ${fmt(Math.abs(delta))}.`, put: { members: fam.map((x) => ({ ...x, categoryId: to.id })), endorsements: [end], notes: [note] }, changes: [{ field: 'category', before: from.name, after: to.name }] },
    { actor, type: 'failsafe_started', subject: { type: 'endorsement', id: end.id, label: s.name }, schemeId: s.id, summary: `${end.id} is live in failsafe until ${fs.endsAt}.` },
  ]);
}

/** Adds a Management category on another plan, so a category move has somewhere to go. */
export function addCategory(state: State, actor: Actor, schemeId: string, name: string, plan: PlanCode, now: number): NewEvent[] {
  need(actor, 'endorse');
  const c = new Ctx(state, actor, now);
  const s = state.schemes[schemeId];
  if (s.categories.some((k) => k.plan === plan)) fail(`${s.name} already has a category on ${planName(plan)}.`);
  const cat = { id: `CAT-${String.fromCharCode(65 + s.categories.length)}`, name: name.trim() || planName(plan), plan };
  return c.withCounters([{ actor, type: 'status_changed', subject: { type: 'scheme', id: s.id, label: s.name }, schemeId: s.id, summary: `Added the ${cat.name} category on ${planName(plan)} to ${s.name}.`, put: { schemes: [{ ...s, categories: [...s.categories, cat] }] }, changes: [{ field: 'categories', before: s.categories.map((k) => k.name).join(', '), after: [...s.categories, cat].map((k) => k.name).join(', ') }] }]);
}

// ---------------------------------------------------------------- renewal (UW-06)

export function renewalProposal(state: State, schemeId: string, now: number) {
  const s = state.schemes[schemeId];
  const exp = schemeExperience(state, schemeId, now);
  const rec = renewalLoading({ earned: exp.earned, incurred: exp.incurred, memberYears: exp.memberYears });
  const nextStart = new Date(Date.parse(s.endDate) + DAY).toISOString().slice(0, 10);
  const live = membersOf(state, schemeId).filter((m) => ['live', 'failsafe'].includes(m.status) && !m.endDate);
  const base = schemePremiumOf({ ...s, loadingPct: 0, discountPct: 0 }, live, nextStart);
  return { exp, rec, nextStart, base, lives: live.length };
}

export function renewScheme(state: State, actor: Actor, schemeId: string, loadingPct: number, discountPct: number, overrideReason: string, now: number): NewEvent[] {
  need(actor, 'renew');
  const c = new Ctx(state, actor, now);
  const s = state.schemes[schemeId] ?? fail('Scheme not found.');
  if (s.renewedTo) fail('This scheme has already been renewed.');
  const p = renewalProposal(state, schemeId, now);
  const approved = discountPct > RULES.underwriterDiscountMandatePct ? approvedRenewalDiscount(state, schemeId, discountPct) : undefined;
  if (discountPct > RULES.underwriterDiscountMandatePct && !approved) fail(`${cap(aPct(discountPct))} discount is above the ${RULES.underwriterDiscountMandatePct}% mandate. Send it to management for approval first.`);
  const floor = approved?.terms?.loadingPct ?? 0;
  if (approved && loadingPct < floor) fail(`${approved.decidedBy} approved this discount with at least ${aPct(floor)} loading.`);
  // A loading management set on approval is its own reason; any other change from the suggestion needs one.
  const setByManagement = !!approved?.terms && loadingPct === floor;
  if (loadingPct !== p.rec.loadingPct && !setByManagement && !overrideReason.trim()) fail('You changed the suggested loading, so record the reason.');
  if (loadingPct > RULES.maxLoadingPct) fail(`Loading is capped at ${RULES.maxLoadingPct}%.`);
  const fs = c.failsafe('renewal');
  const end = new Date(Date.parse(p.nextStart) + 364 * DAY).toISOString().slice(0, 10);
  const renewed: Scheme = { ...s, startDate: p.nextStart, endDate: end, loadingPct, discountPct, status: 'failsafe', failsafe: fs, underwriter: actor.name, renewedTo: undefined };
  const live = membersOf(state, schemeId).filter((m) => ['live', 'failsafe'].includes(m.status) && !m.endDate);
  const premium = schemePremiumOf(renewed, live, p.nextStart);
  const dn: DebitNote = { id: c.id('debit'), schemeId, kind: 'debit', amount: premium, date: c.today, dueDate: p.nextStart, reason: `Renewal from ${p.nextStart}`, paid: 0 };
  return c.withCounters([
    {
      actor, type: 'renewal_bound', subject: { type: 'scheme', id: s.id, label: s.name }, schemeId,
      summary: `Renewed ${s.name} from ${p.nextStart} at KES ${fmt(premium)} with ${aPct(loadingPct)} loading${discountPct ? ` and ${discountPct}% discount` : ''}.`,
      reason: overrideReason.trim() || (setByManagement && loadingPct !== p.rec.loadingPct ? `Loading set by ${approved!.decidedBy} on approval ${approved!.id}` : undefined),
      mandate: approved ? `Discount approved by ${approved.decidedBy} (${approved.id})` : `${RULES.underwriterDiscountMandatePct}% discount authority`,
      changes: [{ field: 'loading', before: `${s.loadingPct}%`, after: `${loadingPct}%` }, { field: 'suggested loading', before: '', after: `${p.rec.loadingPct}%` }, { field: 'period', before: `${s.startDate} to ${s.endDate}`, after: `${p.nextStart} to ${end}` }],
      put: { schemes: [renewed], notes: [dn], members: live.map((m) => ({ ...m, startDate: m.startDate })) },
    },
    { actor, type: 'failsafe_started', subject: { type: 'scheme', id: s.id, label: s.name }, schemeId, summary: `${s.name}'s renewal is in failsafe until ${fs.endsAt}.` },
  ]);
}

// ---------------------------------------------------------------- failsafe corrections and reversals (ST-04, ST-05, ST-06)

type Target = { type: 'scheme' | 'endorsement' | 'member'; id: string };

function targetRecord(state: State, t: Target): { status: LifecycleStatus; failsafe?: Failsafe; schemeId: string; label: string; createdBy: string } {
  if (t.type === 'scheme') { const s = state.schemes[t.id] ?? fail('Scheme not found.'); return { status: s.status, failsafe: s.failsafe, schemeId: s.id, label: s.name, createdBy: s.failsafe?.by ?? s.underwriter }; }
  if (t.type === 'endorsement') { const e = state.endorsements[t.id] ?? fail('Endorsement not found.'); return { status: e.status, failsafe: e.failsafe, schemeId: e.schemeId, label: `${e.id} on ${state.schemes[e.schemeId].name}`, createdBy: e.createdBy }; }
  const m = state.members[t.id] ?? fail('Member not found.');
  return { status: m.status, failsafe: m.failsafe, schemeId: m.schemeId, label: m.name, createdBy: m.failsafe?.by ?? '' };
}

/** Who may correct or reverse inside the window: the originator or management, and only with no money or clinical activity attached. */
export function canActInFailsafe(state: State, actor: Actor, t: Target, now: number): { ok: boolean; why?: string } {
  const r = targetRecord(state, t);
  if (r.status !== 'failsafe' || !r.failsafe || Date.parse(r.failsafe.endsAt) <= now) return { ok: false, why: 'The failsafe window has closed, so a reversal needs management approval.' };
  if (!(actor.name === r.createdBy || actor.role === 'management')) return { ok: false, why: `Only ${r.createdBy} or management can change this inside its window.` };
  const act = activityOn(state, t);
  if (act.length) return { ok: false, why: `It already carries ${act.join(' and ')}, so management has to decide.` };
  return { ok: true };
}

/** Undo the effect of a record with compensating writes. Used for a reversal in failsafe and an approved reversal. */
function undo(state: State, c: Ctx, t: Target, reason: string): { put: Put; summary: string } {
  const put: Put = {};
  if (t.type === 'scheme') {
    const s = state.schemes[t.id];
    put.schemes = [{ ...s, status: 'reversed', failsafe: undefined }];
    put.members = membersOf(state, s.id).map((m) => ({ ...m, status: 'reversed' as LifecycleStatus, failsafe: undefined }));
    const open = Object.values(state.notes).filter((n) => n.schemeId === s.id && n.kind === 'debit');
    const owed = open.reduce((a, n) => a + n.amount, 0) - Object.values(state.notes).filter((n) => n.schemeId === s.id && n.kind === 'credit').reduce((a, n) => a + n.amount, 0);
    if (owed > 0) put.notes = [{ id: c.id('credit'), schemeId: s.id, kind: 'credit', amount: owed, date: c.today, dueDate: c.today, reason: `Reversal of ${s.id}: ${reason}`, paid: 0 }];
    return { put, summary: `Reversed ${s.name}; cover, members and premium are undone${owed > 0 ? ` with credit note for KES ${fmt(owed)}` : ''}.` };
  }
  if (t.type === 'endorsement') {
    const e = state.endorsements[t.id];
    put.endorsements = [{ ...e, status: 'reversed', failsafe: undefined }];
    if (e.type === 'member_add') put.members = e.memberIds.map((id) => ({ ...state.members[id], status: 'reversed' as LifecycleStatus, failsafe: undefined }));
    if (e.type === 'member_delete') put.members = e.memberIds.map((id) => ({ ...state.members[id], status: 'live' as LifecycleStatus, endDate: undefined, failsafe: undefined }));
    if (e.type === 'category_move') {
      const from = Object.values(state.schemes[e.schemeId].categories).find((k) => k.name === e.details?.from);
      if (from) put.members = e.memberIds.map((id) => ({ ...state.members[id], categoryId: from.id }));
    }
    if (e.premiumDelta !== 0) {
      const kind = e.premiumDelta > 0 ? 'credit' : 'debit';
      put.notes = [{ id: c.id(kind), schemeId: e.schemeId, kind, amount: Math.abs(e.premiumDelta), date: c.today, dueDate: c.today, reason: `Reversal of ${e.id}: ${reason}`, sourceId: e.id, paid: 0 }];
    }
    return { put, summary: `Reversed ${e.id} on ${state.schemes[e.schemeId].name}; its premium effect is offset.` };
  }
  const m = state.members[t.id];
  put.members = [{ ...m, status: 'reversed', failsafe: undefined }];
  return { put, summary: `Reversed ${m.name}.` };
}

export function reverseInFailsafe(state: State, actor: Actor, t: Target, reason: ReasonCode, note: string, now: number): NewEvent[] {
  const c = new Ctx(state, actor, now);
  const gate = canActInFailsafe(state, actor, t, now);
  if (!gate.ok) fail(gate.why!);
  const r = targetRecord(state, t);
  const u = undo(state, c, t, REASONS[reason]);
  return c.withCounters([{
    actor, type: 'reversal_executed', subject: { type: t.type, id: t.id, label: r.label }, schemeId: r.schemeId, reason, summary: `${u.summary} Done inside the failsafe window; no approval needed.`,
    put: u.put, changes: [{ field: 'status', before: 'Live · failsafe', after: 'Reversed' }], mandate: actor.role === 'management' ? 'Supervisor' : 'Originator in failsafe',
  }, { actor, type: 'status_changed', subject: { type: t.type, id: t.id, label: r.label }, schemeId: r.schemeId, summary: `${r.label}: Live · failsafe → Reversed. ${note.trim()}`.trim() }]);
}

export interface Correction { intermediaryId?: string; discountPct?: number; name?: string; dob?: string }

export function correctInFailsafe(state: State, actor: Actor, t: Target, fix: Correction, reason: ReasonCode, now: number): NewEvent[] {
  need(actor, 'failsafe.correct');
  const c = new Ctx(state, actor, now);
  const gate = canActInFailsafe(state, actor, t, now);
  if (!gate.ok) fail(gate.why!);
  const changes: { field: string; before: string; after: string }[] = [];
  const put: Put = {};
  if (t.type === 'scheme') {
    const s = state.schemes[t.id];
    const next = { ...s };
    if (fix.intermediaryId && fix.intermediaryId !== s.intermediaryId) { changes.push({ field: 'intermediary', before: state.intermediaries[s.intermediaryId].name, after: state.intermediaries[fix.intermediaryId].name }); next.intermediaryId = fix.intermediaryId; }
    if (fix.discountPct !== undefined && fix.discountPct !== s.discountPct) {
      if (fix.discountPct > RULES.underwriterDiscountMandatePct) fail(`A discount above ${RULES.underwriterDiscountMandatePct}% needs management approval.`);
      changes.push({ field: 'discount', before: `${s.discountPct}%`, after: `${fix.discountPct}%` }); next.discountPct = fix.discountPct;
      const prem = schemePremiumOf(next, membersOf(state, s.id));
      const dn = Object.values(state.notes).find((n) => n.schemeId === s.id && n.kind === 'debit' && n.reason.startsWith('New business'));
      if (dn) { changes.push({ field: 'annual premium', before: fmt(dn.amount), after: fmt(prem) }); put.notes = [{ ...dn, amount: prem }]; }
    }
    if (!changes.length) fail('Nothing changed.');
    put.schemes = [next];
  } else if (t.type === 'member' || t.type === 'endorsement') {
    const m = state.members[t.type === 'member' ? t.id : state.endorsements[t.id].memberIds[0]];
    const next = { ...m };
    if (fix.name && fix.name !== m.name) { changes.push({ field: 'name', before: m.name, after: fix.name }); next.name = fix.name; }
    if (fix.dob && fix.dob !== m.dob) { changes.push({ field: 'date of birth', before: m.dob, after: fix.dob }); next.dob = fix.dob; }
    if (!changes.length) fail('Nothing changed.');
    put.members = [next];
  }
  const r = targetRecord(state, t);
  return c.withCounters([{
    actor, type: 'failsafe_corrected', subject: { type: t.type, id: t.id, label: r.label }, schemeId: r.schemeId, reason,
    summary: `Corrected ${r.label} inside its failsafe window: ${changes.map((x) => `${x.field} ${x.before} → ${x.after}`).join('; ')}.`,
    changes, put, mandate: 'Originator in failsafe',
  }]);
}

export interface ReversalInput { target: Target; reason: ReasonCode; note: string; evidence?: string; correctIntermediaryId?: string }

export function reversalImpact(state: State, input: ReversalInput): ImpactLine[] {
  const t = input.target;
  if (t.type === 'scheme') {
    const s = state.schemes[t.id];
    const premium = Object.values(state.notes).filter((n) => n.schemeId === s.id && n.kind === 'debit').reduce((a, n) => a + n.amount, 0);
    if (input.reason === 'wrong_intermediary') {
      const to = input.correctIntermediaryId ? state.intermediaries[input.correctIntermediaryId] : undefined;
      const from = state.intermediaries[s.intermediaryId];
      const paid = state.commission.filter((x) => x.schemeId === s.id && x.intermediaryId === from.id).reduce((a, x) => a + x.amount, 0);
      const received = Object.values(state.notes).filter((n) => n.schemeId === s.id).reduce((a, n) => a + n.paid, 0);
      return [
        { label: 'Intermediary', before: from.name, after: to?.name ?? 'Choose one' },
        { label: `Commission to claw back from ${from.name}`, before: fmt(paid), after: '0', amount: -paid },
        { label: `Commission due to ${to?.name ?? 'the new intermediary'}`, before: '0', after: fmt(Math.round(received * (to?.commissionPct ?? 0) / 100)), amount: Math.round(received * (to?.commissionPct ?? 0) / 100) },
        { label: 'Premium and cover', before: 'No change', after: 'No change' },
        { label: 'Status afterwards', before: 'Live · fully live', after: 'Live · failsafe for 12 hours' },
      ];
    }
    const lives = membersOf(state, s.id).filter((m) => !['cancelled', 'reversed'].includes(m.status)).length;
    const claims = Object.values(state.claims).filter((c) => c.schemeId === s.id);
    const paid = claims.filter((c) => ['approved', 'partial', 'paid'].includes(c.status)).reduce((a, c) => a + (c.approved ?? 0), 0);
    return [
      { label: 'Cover', before: `${lives} lives on cover`, after: 'Off cover' },
      { label: 'Premium billed', before: fmt(premium), after: '0', amount: -premium },
      { label: 'Claims already paid', before: fmt(paid), after: 'Recovery to be pursued', amount: paid ? -paid : undefined },
      { label: 'Status afterwards', before: 'Live · fully live', after: 'Reversed' },
    ];
  }
  if (t.type === 'endorsement') {
    const e = state.endorsements[t.id];
    return [
      { label: 'Endorsement', before: `${e.type.replace('_', ' ')} on ${e.effectiveDate}`, after: 'Undone' },
      { label: e.premiumDelta >= 0 ? 'Debit to offset' : 'Refund to recover', before: fmt(Math.abs(e.premiumDelta)), after: '0', amount: -e.premiumDelta },
      { label: 'Status afterwards', before: 'Live · fully live', after: 'Reversed' },
    ];
  }
  return [{ label: 'Member', before: 'On cover', after: 'Reversed' }];
}

export function requestReversal(state: State, actor: Actor, input: ReversalInput, now: number): NewEvent[] {
  need(actor, 'reversal.request');
  const c = new Ctx(state, actor, now);
  const r = targetRecord(state, input.target);
  if (['reversed', 'reversal', 'cancelled', 'lapsed'].includes(r.status)) fail('This record cannot be reversed in its current status.');
  if (Object.values(state.reversals).some((x) => x.status === 'pending' && x.target.id === input.target.id)) fail('A reversal is already waiting on this record.');
  if (!input.note.trim()) fail('Say what went wrong in a sentence.');
  if (input.reason === 'wrong_intermediary') {
    if (input.target.type !== 'scheme') fail('Intermediary changes apply to a scheme.');
    if (!input.correctIntermediaryId) fail('Choose the correct intermediary.');
    if (input.correctIntermediaryId === state.schemes[input.target.id].intermediaryId) fail('That is already the intermediary on this scheme.');
  }
  const req: ReversalRequest = {
    id: c.id('reversal'), target: input.target, schemeId: r.schemeId, reason: input.reason, note: input.note.trim(), evidence: input.evidence,
    correctIntermediaryId: input.correctIntermediaryId, requestedBy: actor.name, requestedAt: c.iso,
    expiresAt: new Date(now + REVERSAL_EXPIRY_HOURS * HOUR).toISOString(), status: 'pending', impact: reversalImpact(state, input), priorStatus: r.status,
  };
  const put: Put = { reversals: [req] };
  if (input.target.type === 'scheme') put.schemes = [{ ...state.schemes[input.target.id], status: 'reversal' }];
  if (input.target.type === 'endorsement') put.endorsements = [{ ...state.endorsements[input.target.id], status: 'reversal' }];
  return c.withCounters([
    { actor, type: 'reversal_requested', subject: { type: input.target.type, id: input.target.id, label: r.label }, schemeId: r.schemeId, reason: input.reason, summary: `Requested a reversal of ${r.label}: ${REASONS[input.reason].toLowerCase()}.${input.evidence ? ` Evidence: ${input.evidence}.` : ''}`, put },
    { actor, type: 'status_changed', subject: { type: input.target.type, id: input.target.id, label: r.label }, schemeId: r.schemeId, summary: `${r.label}: → Reversal pending.`, changes: [{ field: 'status', before: r.status, after: 'reversal' }] },
  ]);
}

export function decideReversal(state: State, actor: Actor, id: string, approve: boolean, note: string, now: number): NewEvent[] {
  need(actor, 'reversal.decide');
  const c = new Ctx(state, actor, now);
  const req = state.reversals[id] ?? fail('Request not found.');
  if (req.status !== 'pending') fail('This request has already been decided.');
  if (req.requestedBy === actor.name) fail('You raised this request, so another manager has to decide it.');
  if (!note.trim()) fail('Give a reason for your decision.');
  const r = targetRecord(state, req.target);
  const decided: ReversalRequest = { ...req, status: approve ? 'approved' : 'rejected', decidedBy: actor.name, decidedAt: c.iso, decisionNote: note.trim() };
  const events: NewEvent[] = [{
    actor, type: 'reversal_decided', subject: { type: req.target.type, id: req.target.id, label: r.label }, schemeId: req.schemeId, reason: req.reason,
    summary: `${approve ? 'Approved' : 'Rejected'} ${req.id} on ${r.label}, requested by ${req.requestedBy}: ${note.trim()}`, put: { reversals: [decided] }, mandate: 'Management',
  }];
  if (!approve) {
    const put: Put = {};
    if (req.target.type === 'scheme') put.schemes = [{ ...state.schemes[req.target.id], status: req.priorStatus ?? 'live' }];
    if (req.target.type === 'endorsement') put.endorsements = [{ ...state.endorsements[req.target.id], status: req.priorStatus ?? 'live' }];
    events.push({ actor, type: 'status_changed', subject: { type: req.target.type, id: req.target.id, label: r.label }, schemeId: req.schemeId, summary: `${r.label}: Reversal pending → ${req.priorStatus === 'failsafe' ? 'Live · failsafe' : 'Live · fully live'}.`, put });
    return c.withCounters(events);
  }
  if (req.reason === 'wrong_intermediary' && req.target.type === 'scheme' && req.correctIntermediaryId) {
    const s = state.schemes[req.target.id];
    const from = state.intermediaries[s.intermediaryId], to = state.intermediaries[req.correctIntermediaryId];
    const paid = state.commission.filter((x) => x.schemeId === s.id && x.intermediaryId === from.id).reduce((a, x) => a + x.amount, 0);
    const received = Object.values(state.notes).filter((n) => n.schemeId === s.id).reduce((a, n) => a + n.paid, 0);
    const due = Math.round(received * to.commissionPct / 100);
    const commission: CommissionEntry[] = [];
    if (paid) commission.push({ id: c.id('commission'), intermediaryId: from.id, schemeId: s.id, date: c.today, amount: -paid, kind: 'clawback', note: `Clawback: ${s.name} attributed to ${to.name} (${req.id})` });
    if (due) commission.push({ id: c.id('commission'), intermediaryId: to.id, schemeId: s.id, date: c.today, amount: due, kind: 'reattributed', note: `Reattributed from ${from.name} (${req.id})` });
    const fs = c.failsafe('attribution');
    events.push({
      actor, type: 'attribution_changed', subject: { type: 'scheme', id: s.id, label: s.name }, schemeId: s.id, reason: req.reason,
      summary: `${s.name} moved from ${from.name} to ${to.name}; KES ${fmt(paid)} clawed back and KES ${fmt(due)} attributed. Members stay on cover.`,
      changes: [{ field: 'intermediary', before: from.name, after: to.name }],
      put: { schemes: [{ ...s, intermediaryId: to.id, status: 'failsafe', failsafe: fs }] }, patch: { commission },
    });
    events.push({ actor, type: 'reversal_executed', subject: { type: 'scheme', id: s.id, label: s.name }, schemeId: s.id, summary: `Executed ${req.id} with compensating events.` });
    events.push({ actor, type: 'failsafe_started', subject: { type: 'scheme', id: s.id, label: s.name }, schemeId: s.id, summary: `${s.name} re-entered failsafe until ${fs.endsAt}.` });
    return c.withCounters(events);
  }
  const u = undo(state, c, req.target, REASONS[req.reason]);
  events.push({ actor, type: 'reversal_executed', subject: { type: req.target.type, id: req.target.id, label: r.label }, schemeId: req.schemeId, reason: req.reason, summary: `Executed ${req.id}: ${u.summary}`, put: u.put, changes: [{ field: 'status', before: 'Reversal pending', after: 'Reversed' }] });
  return c.withCounters(events);
}

// ---------------------------------------------------------------- system sweep: promotion and expiry

export function sweep(state: State, now: number): NewEvent[] {
  const events: NewEvent[] = [];
  const due = (f?: Failsafe) => f && Date.parse(f.endsAt) <= now;
  const at = (f: Failsafe) => f.endsAt;
  for (const s of Object.values(state.schemes)) if (s.status === 'failsafe' && due(s.failsafe)) {
    const ms = membersOf(state, s.id).filter((m) => m.status === 'failsafe' && m.failsafe?.kind === s.failsafe!.kind && m.failsafe.endsAt === s.failsafe!.endsAt);
    events.push({ at: at(s.failsafe!), actor: SYSTEM, type: 'failsafe_promoted', subject: { type: 'scheme', id: s.id, label: s.name }, schemeId: s.id, summary: `${s.name} turned fully live when its ${WINDOW_LABEL[s.failsafe!.kind].toLowerCase()} window ended.`, put: { schemes: [{ ...s, status: 'live', failsafe: undefined }], members: ms.map((m) => ({ ...m, status: 'live' as LifecycleStatus, failsafe: undefined })) }, changes: [{ field: 'status', before: 'Live · failsafe', after: 'Live · fully live' }] });
  }
  for (const e of Object.values(state.endorsements)) if (e.status === 'failsafe' && due(e.failsafe)) {
    const ms = e.memberIds.map((id) => state.members[id]).filter((m) => m.status === 'failsafe');
    const after: LifecycleStatus = e.type === 'member_delete' ? 'cancelled' : 'live';
    events.push({ at: at(e.failsafe!), actor: SYSTEM, type: 'failsafe_promoted', subject: { type: 'endorsement', id: e.id, label: state.schemes[e.schemeId].name }, schemeId: e.schemeId, summary: `${e.id} on ${state.schemes[e.schemeId].name} turned fully live.`, put: { endorsements: [{ ...e, status: 'live', failsafe: undefined }], members: ms.map((m) => ({ ...m, status: after, failsafe: undefined })) } });
  }
  const touched = new Set(events.flatMap((e) => (e.put?.members ?? []).map((m) => m.id)));
  for (const m of Object.values(state.members)) if (m.status === 'failsafe' && due(m.failsafe) && !touched.has(m.id)) {
    events.push({ at: at(m.failsafe!), actor: SYSTEM, type: 'failsafe_promoted', subject: { type: 'member', id: m.id, label: m.name }, schemeId: m.schemeId, summary: `${m.name} turned fully live.`, put: { members: [{ ...m, status: m.endDate ? 'cancelled' : 'live', failsafe: undefined }] } });
  }
  for (const r of Object.values(state.reversals)) if (r.status === 'pending' && Date.parse(r.expiresAt) <= now) {
    const put: Put = { reversals: [{ ...r, status: 'expired' }] };
    if (r.target.type === 'scheme') put.schemes = [{ ...state.schemes[r.target.id], status: r.priorStatus ?? 'live' }];
    if (r.target.type === 'endorsement') put.endorsements = [{ ...state.endorsements[r.target.id], status: r.priorStatus ?? 'live' }];
    events.push({ at: r.expiresAt, actor: SYSTEM, type: 'reversal_expired', subject: { type: r.target.type, id: r.target.id }, schemeId: r.schemeId, summary: `${r.id} expired undecided after ${REVERSAL_EXPIRY_HOURS} hours; the record keeps its status.`, put });
  }
  return events.sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
}

// ---------------------------------------------------------------- failsafe configuration (ST-07)

export function requestConfig(state: State, actor: Actor, windows: Record<FailsafeKind, number>, reason: string, now: number): NewEvent[] {
  need(actor, 'config.request');
  if (state.pendingConfig) fail('A change is already waiting for a second manager.');
  if (!reason.trim()) fail('Say why the windows should change.');
  if (Object.values(windows).some((h) => !(h >= 1 && h <= 72))) fail('Each window must be between 1 and 72 hours.');
  const changed = (Object.keys(windows) as FailsafeKind[]).filter((k) => windows[k] !== state.config.windows[k]);
  if (!changed.length) fail('No window changed.');
  return [{ actor, type: 'failsafe_config_requested', subject: { type: 'config', id: 'failsafe', label: 'Failsafe windows' }, summary: `Proposed new failsafe windows: ${changed.map((k) => `${WINDOW_LABEL[k]} ${state.config.windows[k]}h → ${windows[k]}h`).join('; ')}.`, reason: reason.trim(), patch: { pendingConfig: { windows, requestedBy: actor.name, requestedAt: new Date(now).toISOString(), reason: reason.trim() } } }];
}

export function decideConfig(state: State, actor: Actor, approve: boolean, now: number): NewEvent[] {
  need(actor, 'config.approve');
  const p = state.pendingConfig ?? fail('Nothing is waiting.');
  if (p.requestedBy === actor.name) fail('A second manager has to approve a change you proposed.');
  const changed = (Object.keys(p.windows) as FailsafeKind[]).filter((k) => p.windows[k] !== state.config.windows[k]);
  if (!approve) return [{ actor, type: 'failsafe_config_changed', subject: { type: 'config', id: 'failsafe', label: 'Failsafe windows' }, summary: `Rejected the proposed window change from ${p.requestedBy}.`, patch: { pendingConfig: null } }];
  const cfg = { windows: p.windows, effectiveFrom: new Date(now).toISOString().slice(0, 10), version: state.config.version + 1 };
  return [{
    actor, type: 'failsafe_config_changed', subject: { type: 'config', id: 'failsafe', label: 'Failsafe windows' }, reason: p.reason, mandate: 'Second manager',
    summary: `Failsafe windows version ${cfg.version}, proposed by ${p.requestedBy} and approved by ${actor.name}. New records only; records already in a window keep theirs.`,
    changes: changed.map((k) => ({ field: WINDOW_LABEL[k], before: `${state.config.windows[k]} h`, after: `${p.windows[k]} h` })), patch: { config: cfg, pendingConfig: null },
  }];
}

// ---------------------------------------------------------------- the underwriting guide (UW-09)

const GUIDE_SUBJECT = { type: 'config', id: 'guide', label: 'Underwriting guide' };

/** One manager proposes a new version of the guide; it waits for a second. Terms already set keep their version. */
export function requestGuideChange(state: State, actor: Actor, entries: GuideEntry[], reason: string, now: number): NewEvent[] {
  need(actor, 'config.request');
  if (state.pendingGuide) fail('A change to the guide is already waiting for a second manager.');
  if (!reason.trim()) fail('Say why the guide should change.');
  const tidy = entries.map(tidyEntry);
  const problem = validateGuide(tidy);
  if (problem) fail(problem);
  const summary = diffGuide(state.guide.entries, tidy);
  if (!summary.length) fail('Nothing in the guide changed.');
  return [{
    actor, type: 'guide_change_requested', subject: GUIDE_SUBJECT, reason: reason.trim(),
    summary: `Proposed underwriting guide version ${state.guide.version + 1}: ${summary.length} change${summary.length === 1 ? '' : 's'}.`,
    changes: summary.map((line, i) => ({ field: `Change ${i + 1}`, before: '', after: line })),
    patch: { pendingGuide: { entries: tidy, requestedBy: actor.name, requestedAt: new Date(now).toISOString(), reason: reason.trim(), summary } },
  }];
}

/** A second manager approves or rejects the proposed guide. The person who proposed it may withdraw it instead. */
export function decideGuideChange(state: State, actor: Actor, decision: 'approve' | 'reject' | 'withdraw', note: string, now: number): NewEvent[] {
  const p = state.pendingGuide ?? fail('No change to the guide is waiting.');
  if (decision === 'withdraw') {
    if (p.requestedBy !== actor.name) fail('Only the manager who proposed the change can withdraw it.');
    return [{ actor, type: 'guide_changed', subject: GUIDE_SUBJECT, summary: `Withdrew the proposed underwriting guide version ${state.guide.version + 1}.`, reason: note.trim() || undefined, patch: { pendingGuide: null } }];
  }
  need(actor, 'config.approve');
  if (p.requestedBy === actor.name) fail('A second manager has to decide a change you proposed.');
  if (decision === 'reject') {
    if (!note.trim()) fail('Say why, so the proposer knows what to change.');
    return [{ actor, type: 'guide_changed', subject: GUIDE_SUBJECT, summary: `Rejected the proposed underwriting guide from ${p.requestedBy}.`, reason: note.trim(), patch: { pendingGuide: null } }];
  }
  const today = new Date(now).toISOString().slice(0, 10);
  const version = state.guide.version + 1;
  const guide = { version, effectiveFrom: today, entries: p.entries, history: [...state.guide.history, { version, from: today, requestedBy: p.requestedBy, approvedBy: actor.name, reason: p.reason, summary: p.summary }] };
  return [{
    actor, type: 'guide_changed', subject: GUIDE_SUBJECT, reason: p.reason, mandate: 'Second manager',
    summary: `Underwriting guide version ${version} in force, proposed by ${p.requestedBy} and approved by ${actor.name}. Terms already set keep the version they were set under.`,
    changes: p.summary.map((line, i) => ({ field: `Change ${i + 1}`, before: '', after: line })), patch: { guide, pendingGuide: null },
  }];
}

// ---------------------------------------------------------------- claims (CL-02, CL-03, CL-05, PR-03)

export const TARIFF: Record<string, { benefit: BenefitHead; code: string; diagnosis: string; tariff: number }> = Object.fromEntries([
  ['J06.9', 'outpatient', 'Upper respiratory infection', 3_400], ['A09', 'outpatient', 'Gastroenteritis', 3_800], ['B54', 'outpatient', 'Malaria', 4_200],
  ['I10', 'outpatient', 'Hypertension review', 4_800], ['E11.9', 'outpatient', 'Type 2 diabetes review', 6_200], ['N39.0', 'outpatient', 'Urinary tract infection', 3_900],
  ['A01.0', 'inpatient', 'Typhoid fever', 68_000], ['J18.9', 'inpatient', 'Pneumonia', 92_000], ['K35.8', 'inpatient', 'Appendicitis', 185_000],
  ['O80', 'maternity', 'Normal delivery', 65_000], ['O82', 'maternity', 'Caesarean delivery', 145_000],
  ['K02.1', 'dental', 'Dental caries: filling', 6_500], ['H52.1', 'optical', 'Myopia: lenses', 11_000],
].map(([code, benefit, diagnosis, tariff]) => [code, { code: code as string, benefit: benefit as BenefitHead, diagnosis: diagnosis as string, tariff: tariff as number }]));

export function submitClaim(state: State, actor: Actor, input: { providerId: string; memberId: string; icd10: string; serviceDate: string; billed: number; invoiceNo: string }, now: number): NewEvent[] {
  need(actor, 'claim.submit');
  const c = new Ctx(state, actor, now);
  const m = state.members[input.memberId] ?? fail('Member not found.');
  const t = TARIFF[input.icd10] ?? fail('Choose a diagnosis from the tariff.');
  if (!(input.billed > 0)) fail('Enter the amount billed.');
  if (!input.invoiceNo.trim()) fail('Enter your invoice number.');
  if (input.serviceDate > c.today) fail('The service date cannot be in the future.');
  const claim: Claim = {
    id: c.id('claim'), schemeId: m.schemeId, memberId: m.id, providerId: input.providerId, benefit: t.benefit, serviceDate: input.serviceDate,
    submittedAt: c.iso, icd10: t.code, diagnosis: t.diagnosis, billed: Math.round(input.billed), tariff: t.tariff, invoiceNo: input.invoiceNo.trim(),
    status: 'received', hits: [], score: 0,
  };
  const r = evaluateClaim(state, claim);
  claim.hits = r.hits; claim.score = r.score;
  claim.status = r.band === 'high' ? 'investigation' : r.band === 'medium' ? 'in_review' : 'received';
  return c.withCounters([{ actor, type: 'claim_submitted', subject: { type: 'claim', id: claim.id, label: m.name }, schemeId: m.schemeId, summary: `${state.providers[input.providerId].name} submitted ${claim.id} for ${m.name}: ${t.diagnosis}, KES ${fmt(claim.billed)}${r.hits.length ? `; ${r.hits.length} rule${r.hits.length > 1 ? 's' : ''} triggered, score ${r.score}` : ''}.`, put: { claims: [claim] } }]);
}

export function decideClaim(state: State, actor: Actor, id: string, decision: 'approve' | 'decline' | 'refer', amount: number, note: string, now: number): NewEvent[] {
  if (!(can(actor.role, 'claim.decide') || can(actor.role, 'claim.decide.high'))) fail('Your role cannot decide claims.');
  const c = new Ctx(state, actor, now);
  const cl = state.claims[id] ?? fail('Claim not found.');
  if (['approved', 'partial', 'declined', 'paid'].includes(cl.status)) fail('This claim has already been decided.');
  if (decision === 'decline' && !note.trim()) fail('Explain the decline in plain language; the member will see it.');
  if (decision === 'refer') {
    return [{ actor, type: 'claim_decided', subject: { type: 'claim', id, label: state.members[cl.memberId].name }, schemeId: cl.schemeId, summary: `Referred ${id} to management: ${note.trim() || 'above authority'}.`, put: { claims: [{ ...cl, status: 'in_review', referredTo: 'Management', decisionNote: note.trim() }] } }];
  }
  let approved = 0, status: Claim['status'] = 'declined';
  if (decision === 'approve') {
    if (!(amount > 0)) fail('Enter the amount to approve.');
    if (amount > cl.billed) fail('You cannot approve more than was billed.');
    if (actor.role === 'claims' && amount > CLAIMS_AUTHORITY_LIMIT) fail(`KES ${fmt(amount)} is above your KES ${fmt(CLAIMS_AUTHORITY_LIMIT)} authority. Refer it to management.`);
    approved = Math.round(amount);
    status = approved < cl.billed ? 'partial' : 'approved';
  }
  const next: Claim = { ...cl, status, approved, decidedBy: actor.name, decidedAt: c.iso, decisionNote: note.trim() || undefined, referredTo: undefined };
  return [{
    actor, type: 'claim_decided', subject: { type: 'claim', id, label: state.members[cl.memberId].name }, schemeId: cl.schemeId,
    summary: `${status === 'declined' ? 'Declined' : status === 'partial' ? 'Partly approved' : 'Approved'} ${id}${approved ? ` at KES ${fmt(approved)} of KES ${fmt(cl.billed)}` : ''}${cl.hits.length ? ` with ${cl.hits.map((h) => h.rule).join(', ')} reviewed` : ''}.`,
    reason: note.trim() || undefined, put: { claims: [next] }, mandate: actor.role === 'claims' ? `KES ${fmt(CLAIMS_AUTHORITY_LIMIT)} claims authority` : 'Management',
  }];
}

// ---------------------------------------------------------------- finance (FN-01, FN-02, FN-05)

export function allocateReceipt(state: State, actor: Actor, receiptId: string, noteId: string, now: number): NewEvent[] {
  need(actor, 'receipt.allocate');
  const c = new Ctx(state, actor, now);
  const r = state.receipts[receiptId] ?? fail('Receipt not found.');
  const n = state.notes[noteId] ?? fail('Debit note not found.');
  if (n.kind !== 'debit') fail('Receipts are allocated to debit notes.');
  const left = r.amount - r.allocations.reduce((a, x) => a + x.amount, 0);
  if (left <= 0) fail('This receipt is fully allocated.');
  const owed = n.amount - n.paid;
  if (owed <= 0) fail('That debit note is already paid.');
  const amt = Math.min(left, owed);
  const s = state.schemes[n.schemeId];
  const int = state.intermediaries[s.intermediaryId];
  const allocations = [...r.allocations, { noteId, amount: amt }];
  const commission: CommissionEntry[] = int.commissionPct > 0 ? [{ id: c.id('commission'), intermediaryId: int.id, schemeId: s.id, date: c.today, amount: Math.round(amt * int.commissionPct / 100), kind: 'earned', note: `${int.commissionPct}% of KES ${fmt(amt)} received (${r.id})` }] : [];
  return c.withCounters([{
    actor, type: 'receipt_allocated', subject: { type: 'receipt', id: r.id, label: s.name }, schemeId: s.id,
    summary: `Allocated KES ${fmt(amt)} of ${r.id} to ${n.id} on ${s.name}${amt < left ? `; KES ${fmt(left - amt)} remains unallocated` : ''}.`,
    put: { receipts: [{ ...r, allocations, status: allocations.reduce((a, x) => a + x.amount, 0) >= r.amount ? 'matched' : 'unallocated', suggestedNoteId: undefined }], notes: [{ ...n, paid: n.paid + amt }] },
    patch: { commission },
  }]);
}

// ---------------------------------------------------------------- portals (CU-02, PR-01, PR-04)

export function requestMemberAddition(state: State, actor: Actor, schemeId: string, line: { name: string; sex: Sex; dob: string; relation: Relation; principalId?: string; effectiveDate: string }, now: number): NewEvent[] {
  need(actor, 'member.request');
  const c = new Ctx(state, actor, now);
  const s = state.schemes[schemeId];
  if (!line.name.trim()) fail('Enter the member’s name.');
  const issues = checkCensus([{ name: line.name, relation: line.relation, sex: line.sex, dob: line.dob, family: 0 }], line.effectiveDate).filter((i) => i.severity === 'error' && !i.message.startsWith('Dependant'));
  if (issues.length) fail(issues[0].message);
  if (line.relation !== 'principal' && !line.principalId) fail('Choose the principal this dependant belongs to.');
  const plan = s.categories.find((k) => k.id === (line.principalId ? state.members[line.principalId].categoryId : s.categories[0].id))!.plan;
  const annual = Math.round(annualRate(plan, line.relation, ageAt(line.dob, line.effectiveDate)) * (1 - s.discountPct / 100));
  const est = proRata(annual, line.effectiveDate, s.endDate);
  const a: Approval = {
    id: c.id('approval'), kind: 'member_request', subjectId: schemeId, summary: `${s.name} asks to add ${line.name.trim()} (${line.relation}) from ${line.effectiveDate}.`,
    amount: est.amount, requestedBy: actor.name, requestedAt: c.iso, status: 'pending', payload: { ...line, name: line.name.trim() },
  };
  return c.withCounters([{ actor, type: 'endorsement_requested', subject: { type: 'scheme', id: schemeId, label: s.name }, schemeId, summary: `${actor.name} asked to add ${line.name.trim()} to ${s.name}; estimated premium KES ${fmt(est.amount)}. Waiting for underwriting.`, put: { approvals: [a] } }]);
}

/** Underwriting closes a client's request once it has made the endorsement, or declines it. */
export function closeMemberRequest(state: State, actor: Actor, id: string, done: boolean, note: string, now: number): NewEvent[] {
  need(actor, 'endorse');
  const a = state.approvals[id] ?? fail('Request not found.');
  if (a.status !== 'pending') fail('This request is already closed.');
  return [{ actor, type: 'approval_decided', subject: { type: 'approval', id, label: a.summary }, schemeId: a.subjectId, summary: `${done ? 'Actioned' : 'Declined'} the client request: ${a.summary}${note ? ` ${note}` : ''}`, put: { approvals: [{ ...a, status: done ? 'approved' : 'rejected', decidedBy: actor.name, decidedAt: new Date(now).toISOString(), decisionNote: note }] } }];
}

export function logEligibility(_state: State, actor: Actor, memberId: string, found: boolean, query: string): NewEvent[] {
  return [{ actor, type: 'eligibility_checked', subject: { type: 'member', id: found ? memberId : 'none', label: found ? memberId : query }, summary: `${actor.name} looked up ${query}: ${found ? 'member found' : 'no match'}.` }];
}

export { daysBetween };

// ---------------------------------------------------------------- on-device AI and human review (AI-02, AI-03)

export const AI_FEATURES: Record<AiFeature, { name: string; sees: string; decides: string }> = {
  census_mapping: { name: 'Census column suggestions', sees: 'Column headings and the shape of the values: the share filled, dates or numbers, number ranges. Never names, dates or amounts.', decides: 'Nothing. It suggests what a column holds; the underwriter checks every column before anyone is added.' },
  search_reading: { name: 'Reading search questions', sees: 'The question typed, and the names of counties, industries, intermediaries, providers, schemes and underwriters.', decides: 'Nothing. It proposes filters, checked against the book, which the person sees and can change.' },
  declaration_reading: { name: 'Reading medical declarations', sees: 'The declaration or proposal form text, and the list of conditions in the underwriting guide. It runs on this device, so health details are not sent anywhere.', decides: 'Nothing. It points at conditions, quoting the text; the guide proposes terms and an underwriter decides each one.' },
};

/** Records an on-device AI suggestion as it is made. */
export function recordAiSuggestion(state: State, actor: Actor, input: { feature: AiFeature; model: string; subject?: AiRecord['subject']; input: string; output: string; outcome?: AiRecord['outcome']; detail?: string }, now: number): NewEvent[] {
  const c = new Ctx(state, actor, now);
  if (!AI_FEATURES[input.feature]) fail('Unknown AI feature.');
  const rec: AiRecord = {
    id: c.id('ai'), feature: input.feature, at: c.iso, by: actor.name, role: actor.role, model: input.model,
    ...(input.subject ? { subject: input.subject } : {}), input: input.input.slice(0, 300), output: input.output.slice(0, 500),
    outcome: input.outcome ?? 'pending', ...(input.outcome && input.outcome !== 'pending' ? { outcomeBy: actor.name, outcomeAt: c.iso } : {}), ...(input.detail ? { detail: input.detail.slice(0, 300) } : {}),
  };
  return c.withCounters([{ actor, type: 'ai_suggested', subject: { type: 'ai', id: rec.id, label: AI_FEATURES[input.feature].name }, summary: `${AI_FEATURES[input.feature].name}: ${rec.output}`, put: { aiRecords: [rec] } }]);
}

/** Records what the person did with a suggestion. Only they, or management, can. */
export function resolveAiSuggestion(state: State, actor: Actor, id: string, outcome: 'accepted' | 'edited' | 'rejected', detail: string, now: number): NewEvent[] {
  const c = new Ctx(state, actor, now);
  const rec = state.aiRecords[id] ?? fail('That AI record no longer exists.');
  if (rec.by !== actor.name && actor.role !== 'management') fail('Only the person who asked, or management, can record the outcome.');
  if (!['pending', 'shown'].includes(rec.outcome)) fail('The outcome is already recorded.');
  const next: AiRecord = { ...rec, outcome, outcomeBy: actor.name, outcomeAt: c.iso, ...(detail.trim() ? { detail: detail.trim().slice(0, 300) } : {}) };
  return c.withCounters([{ actor, type: 'ai_resolved', subject: { type: 'ai', id, label: AI_FEATURES[rec.feature].name }, summary: `${AI_FEATURES[rec.feature].name} ${outcome}${detail.trim() ? `: ${detail.trim()}` : ''}.`, put: { aiRecords: [next] } }]);
}

/** The newest AI record a person made, for screens that need its number straight after recording it. */
export const latestAiRecord = (state: State, by: string) => Object.values(state.aiRecords).filter((r) => r.by === by).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))[0];

/** AI-03: a member or client asks for a person to look again at a decision about them. */
export function requestReview(state: State, actor: Actor, subject: ReviewRequest['subject'], reason: string, now: number): NewEvent[] {
  need(actor, 'review.request');
  const c = new Ctx(state, actor, now);
  if (subject.type === 'claim' && !state.claims[subject.id]) fail('Claim not found.');
  if (subject.type === 'member' && !state.members[subject.id]) fail('Member not found.');
  if (reason.trim().length < 10) fail('Say what you would like looked at again, in a sentence or two.');
  if (Object.values(state.reviews).some((r) => r.status === 'open' && r.subject.type === subject.type && r.subject.id === subject.id)) fail('A review of this is already open. You will hear back on it.');
  const r: ReviewRequest = { id: c.id('review'), subject, raisedBy: actor.name, role: actor.role, raisedAt: c.iso, reason: reason.trim().slice(0, 600), status: 'open' };
  const schemeId = subject.type === 'claim' ? state.claims[subject.id].schemeId : state.members[subject.id].schemeId;
  return c.withCounters([{ actor, type: 'review_requested', subject: { type: 'review', id: r.id, label: subject.label }, schemeId, summary: `${actor.name} asked for a person to review ${subject.type === 'claim' ? `claim ${subject.id}` : `the terms for ${subject.label}`}.`, reason: r.reason, put: { reviews: [r] } }]);
}

/** Closes a review with the answer the person who asked will see. */
export function closeReview(state: State, actor: Actor, id: string, outcome: 'upheld' | 'changed', response: string, now: number): NewEvent[] {
  need(actor, 'review.close');
  const c = new Ctx(state, actor, now);
  const r = state.reviews[id] ?? fail('Review not found.');
  if (r.status !== 'open') fail('This review is already closed.');
  if (!response.trim()) fail('Write the answer the person will see.');
  const closed: ReviewRequest = { ...r, status: 'closed', outcome, response: response.trim(), closedBy: actor.name, closedAt: c.iso };
  return c.withCounters([{ actor, type: 'review_closed', subject: { type: 'review', id, label: r.subject.label }, summary: `Reviewed ${r.subject.label} for ${r.raisedBy}: ${outcome === 'upheld' ? 'the decision stands' : 'the decision was changed'}.`, reason: response.trim(), put: { reviews: [closed] } }]);
}

// ---------------------------------------------------------------- duplicate members (DQ-01)

/** Records a person's decision on a possible duplicate pair. Nothing is merged or removed here. */
export function resolveDuplicate(state: State, actor: Actor, a: string, b: string, outcome: 'not_duplicate' | 'same_person', note: string, now: number): NewEvent[] {
  need(actor, 'duplicate.resolve');
  const c = new Ctx(state, actor, now);
  const ma = state.members[a] ?? fail('Member not found.');
  const mb = state.members[b] ?? fail('Member not found.');
  if (a === b) fail('Choose two different members.');
  if (outcome === 'not_duplicate' && !note.trim()) fail('Say how you know they are different people, for the next person who looks.');
  const id = pairId(a, b);
  const review = { id, a: id.split('~')[0], b: id.split('~')[1], outcome, note: note.trim(), by: actor.name, at: c.iso };
  return c.withCounters([{
    actor, type: 'duplicate_resolved', subject: { type: 'member', id: a, label: ma.name }, schemeId: ma.schemeId,
    summary: outcome === 'same_person' ? `Confirmed ${ma.name} (${a}) and ${mb.name} (${b}) are the same person.` : `Marked ${ma.name} (${a}) and ${mb.name} (${b}) as different people.`,
    reason: note.trim() || undefined, put: { duplicateReviews: [review] },
  }]);
}
