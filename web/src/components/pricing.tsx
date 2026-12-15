import { useState } from 'react';
import { Button, Callout, Dialog, Drawer, TextArea, TextField } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { adjustEndorsementPricing, adjustQuotePricing, decideApproval, discountAuthority, premiumAtTerms, requestedTerms } from '../domain/commands';
import { can } from '../domain/permissions';
import { RULES, aPct, rateCensus } from '../domain/rating';
import type { Approval, Endorsement, Quote } from '../domain/types';
import { kes } from '../lib/format';

/**
 * Approve and Reject for one request, wherever a manager meets it: the approvals page, the quote, the pricing
 * tab, the renewal. Nobody decides a request they raised. On a loading or discount request the manager can
 * approve different terms, such as another loading, and sees the price at those terms before confirming.
 */
export function ApprovalActions({ approval, size = 'sm' }: { approval: Approval; size?: 'sm' | 'md' }) {
  const { actor, run } = useSession();
  const s = useLedger();
  const now = useNow();
  const [decide, setDecide] = useState<null | boolean>(null);
  const [note, setNote] = useState('');
  const asked = requestedTerms(s, approval);
  const [loading, setLoading] = useState('');
  const [discount, setDiscount] = useState('');
  if (approval.status !== 'pending' || !can(actor.role, 'approval.decide')) return null;
  const own = approval.requestedBy === actor.name;
  const open = (approve: boolean) => {
    setDecide(approve); setNote('');
    setLoading(String(asked?.loadingPct ?? 0)); setDiscount(String(asked?.discountPct ?? 0));
  };
  const terms = asked ? { loadingPct: Number(loading), discountPct: Number(discount) } : undefined;
  const valid = !terms || (loading.trim() !== '' && discount.trim() !== '' && Number.isFinite(terms.loadingPct) && Number.isFinite(terms.discountPct)
    && terms.loadingPct >= 0 && terms.loadingPct <= RULES.maxLoadingPct && terms.discountPct >= 0 && terms.discountPct <= RULES.maxDiscountPct);
  const changed = !!decide && !!asked && !!terms && (terms.loadingPct !== asked.loadingPct || terms.discountPct !== asked.discountPct);
  const why = (approval.payload as { reason?: string } | undefined)?.reason;
  const before = asked ? premiumAtTerms(s, approval, asked, now) : null;
  const after = terms && valid ? premiumAtTerms(s, approval, terms, now) : null;
  const what = approval.kind === 'renewal_discount' ? 'Renewal premium' : approval.subjectType === 'endorsement' ? 'Debit note' : 'Annual premium';
  const confirm = () => {
    if (decide === null) return;
    if (run((st, a, t) => decideApproval(st, a, approval.id, decide, note, t, decide && changed ? terms : undefined), decide ? (changed ? 'Approved with changes' : 'Approved') : 'Rejected')) { setDecide(null); setNote(''); }
  };
  return (
    <>
      <div className="row">
        <Button size={size} variant="ghost" disabled={own} onClick={() => open(false)}>Reject</Button>
        <Button size={size} icon="check" disabled={own} onClick={() => open(true)}>Approve</Button>
      </div>
      {own ? <p className="hint">You raised this request, so another manager has to decide it.</p> : null}
      <Dialog open={decide !== null} onClose={() => setDecide(null)} tone={decide ? 'default' : 'danger'}
        title={decide ? (asked ? 'Approve these terms?' : 'Approve this request?') : 'Reject this request?'}
        description={decide ? approval.summary : `${approval.summary} If you reject a discount, the price falls back to the ${RULES.underwriterDiscountMandatePct}% mandate.`}
        footer={<><Button variant="ghost" onClick={() => setDecide(null)}>Cancel</Button><Button variant={decide ? 'primary' : 'danger'} disabled={decide ? !valid || (changed && !note.trim()) : !note.trim()} onClick={confirm}>{decide ? (changed ? 'Approve with changes' : 'Approve') : 'Reject'}</Button></>}>
        <div className="stack" style={{ gap: 'var(--space-4)' }}>
          {decide && asked ? <>
            <p className="hint" style={{ margin: 0 }}>{approval.requestedBy} asked for {aPct(asked.loadingPct)} loading and {aPct(asked.discountPct)} discount{why ? `: “${why}”` : '.'} You can approve other terms, such as a different loading.</p>
            <div className="filter-pop__pair">
              <TextField label="Loading" type="number" min={0} max={RULES.maxLoadingPct} suffix="%" value={loading} onChange={(e) => setLoading(e.target.value)} hint={`Asked ${asked.loadingPct}%. Up to ${RULES.maxLoadingPct}%.`} />
              <TextField label="Discount" type="number" min={0} max={RULES.maxDiscountPct} suffix="%" value={discount} onChange={(e) => setDiscount(e.target.value)} hint={`Asked ${asked.discountPct}%. Up to ${RULES.maxDiscountPct}%.`} />
            </div>
            {before !== null ? (
              <table className="simple-table"><tbody>
                <tr><td>{what} as asked</td><td className="r num">{kes(before)}</td></tr>
                <tr><th>{what} at these terms</th><th className="r num">{after !== null ? kes(after) : '—'}</th></tr>
              </tbody></table>
            ) : null}
            {changed ? <button type="button" className="link-button" style={{ alignSelf: 'flex-start' }} onClick={() => { setLoading(String(asked.loadingPct)); setDiscount(String(asked.discountPct)); }}>Back to the terms asked for</button> : null}
          </> : null}
          <TextArea label={!decide ? 'Reason for rejecting' : changed ? 'Why you changed the terms' : 'Note'} optional={!!decide && !changed} rows={3} value={note} onChange={(e) => setNote(e.target.value)}
            hint={changed ? 'The underwriter sees this with the approved terms.' : undefined} />
        </div>
      </Dialog>
    </>
  );
}

export type PricingTarget = { kind: 'quote'; quote: Quote } | { kind: 'endorsement'; endorsement: Endorsement; schemeName: string };

/**
 * UW-07: load or discount a quote or an endorsement, with the reason recorded. The new price shows as you type;
 * a discount beyond your authority goes to management instead of applying.
 */
export function PricingDrawer({ target, open, onClose }: { target: PricingTarget | null; open: boolean; onClose: () => void }) {
  const { actor, run } = useSession();
  const current = target?.kind === 'quote' ? target.quote : target?.endorsement.pricing;
  const [loading, setLoading] = useState(current?.loadingPct ?? 0);
  const [discount, setDiscount] = useState(current?.discountPct ?? 0);
  const [reason, setReason] = useState('');
  const [key, setKey] = useState('');
  const id = target ? (target.kind === 'quote' ? target.quote.id : target.endorsement.id) : '';
  if (target && key !== id) {   // a different record was opened: start from its terms
    setKey(id); setLoading(current?.loadingPct ?? 0); setDiscount(current?.discountPct ?? 0); setReason('');
  }
  if (!target) return null;
  const authority = discountAuthority(actor);
  const asks = discount > authority;
  const L = Number.isFinite(loading) ? loading : 0, D = Number.isFinite(discount) ? discount : 0;
  let before = 0, after = 0, rows: [string, number][] = [];
  if (target.kind === 'quote') {
    const q = target.quote;
    const now = rateCensus(q.census, q.plan, q.startDate, q.discountPct, q.loadingPct);
    const next = rateCensus(q.census, q.plan, q.startDate, D, L);
    before = now.net; after = next.net;
    rows = [['Book rate', next.gross], [`Loading ${L}%`, next.loading], [`Discount ${D}%`, -next.discount]];
  } else {
    const base = target.endorsement.pricing?.basePremium ?? target.endorsement.premiumDelta;
    before = target.endorsement.premiumDelta;
    after = Math.round(base * (1 + L / 100) * (1 - D / 100));
    rows = [['Original debit', base], [`Loading ${L}%`, Math.round(base * L / 100)], [`Discount ${D}%`, -Math.round(base * (1 + L / 100) * D / 100)]];
  }
  const submit = () => {
    const ok = target.kind === 'quote'
      ? run((st, a, t) => adjustQuotePricing(st, a, target.quote.id, L, D, reason, t), asks ? 'Sent to management' : 'Price updated')
      : run((st, a, t) => adjustEndorsementPricing(st, a, target.endorsement.id, L, D, reason, t), asks ? 'Sent to management' : 'Price updated');
    if (ok) onClose();
  };
  const name = target.kind === 'quote' ? `${target.quote.schemeName} · ${target.quote.id}` : `${target.schemeName} · ${target.endorsement.id}`;
  return (
    <Drawer open={open} onClose={onClose} eyebrow={name} title={target.kind === 'quote' ? 'Load or discount this quote' : 'Load or discount this endorsement'}
      description={target.kind === 'quote' ? 'Applies to the whole census at the quoted start date.' : 'Applies to this endorsement’s debit, from its original amount. The unpaid debit note changes to match.'}
      status={asks ? `Above your ${authority}% authority: management decides.` : `Within your ${authority}% discount authority.`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button icon="check" disabled={!reason.trim()} onClick={submit}>{asks ? 'Send to management' : 'Apply'}</Button></>}>
      <div className="stack" style={{ gap: 'var(--space-4)' }}>
        <div className="row" style={{ gap: 'var(--space-4)', alignItems: 'flex-start' }}>
          <TextField label="Loading" type="number" width="short" suffix="%" value={loading} onChange={(e) => setLoading(Number(e.target.value))} hint={`Up to ${RULES.maxLoadingPct}%.`} />
          <TextField label="Discount" type="number" width="short" suffix="%" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} hint={`Up to ${authority}% on your authority${authority < RULES.maxDiscountPct ? `; ${RULES.maxDiscountPct}% with approval` : ''}.`} />
        </div>
        <TextArea label="Reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder={target.kind === 'quote' ? 'For example: manual workforce, heavy outpatient use last year' : 'For example: declared hypertension on joining'}
          hint="Recorded on the audit log and shown to management if it needs approval." />
        <table className="simple-table"><tbody>
          {rows.map(([k, v]) => <tr key={k}><td>{k}</td><td className="r num">{v < 0 ? `−${kes(-v)}` : kes(v)}</td></tr>)}
        </tbody><tfoot>
          <tr><td>{target.kind === 'quote' ? 'Annual premium' : 'Debit'}</td><td className="r num">{kes(after)}</td></tr>
        </tfoot></table>
        {after !== before ? <p className="hint">Now {kes(before)}; {after > before ? 'up' : 'down'} {kes(Math.abs(after - before))}.</p> : null}
        {asks ? <Callout tone="warning" title="Needs management approval">A {D}% discount is above your {authority}% authority. {target.kind === 'quote' ? 'The quote cannot be bound until management decides.' : 'The debit note stays as it is until management decides.'}</Callout> : null}
      </div>
    </Drawer>
  );
}
