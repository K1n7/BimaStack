import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, DataTable, EmptyState, FilterTabs, PageHeader, Panel } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { ApprovalActions, PricingDrawer, type PricingTarget } from '../components/pricing';
import { discountAuthority } from '../domain/commands';
import { PLANS, RULES } from '../domain/rating';
import type { Approval, Endorsement } from '../domain/types';
import { ago, date, kes } from '../lib/format';
import { useParam } from '../lib/hooks';

const ENDORSEMENT_LABEL: Record<string, string> = { member_add: 'Member added', category_move: 'Category move', plan_change: 'Plan change', premium_adjustment: 'Premium adjustment', member_delete: 'Member removed' };

/** Where a pricing request's record lives, for a link. */
export function pricingSubject(a: Approval, s: ReturnType<typeof useLedger>): { label: string; to: string } {
  if (a.subjectType === 'endorsement') { const e = s.endorsements[a.subjectId]; return { label: `Endorsement ${a.subjectId}`, to: e ? `/policies/${e.schemeId}` : '/pricing' }; }
  if (a.subjectType === 'scheme') return { label: `Renewal of ${s.schemes[a.subjectId]?.name ?? a.subjectId}`, to: `/renewals/${a.subjectId}` };
  return { label: `Quote ${a.subjectId}`, to: `/quotes/${a.subjectId}` };
}

/**
 * UW-07: loadings and discounts on open quotes and on endorsements that add premium, for underwriters and
 * management. Each change is recorded with its reason; a discount beyond the person's authority waits for
 * management, who can decide it here.
 */
export function PricingPage() {
  const s = useLedger();
  const now = useNow();
  const { actor } = useSession();
  const [tab, setTab] = useParam('view', 'quotes');
  const [target, setTarget] = useState<PricingTarget | null>(null);
  const authority = discountAuthority(actor);

  const quotes = useMemo(() => Object.values(s.quotes).filter((q) => q.status === 'quoted' || q.status === 'pending').sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [s]);
  const endorsements = useMemo(() => Object.values(s.endorsements).filter((e) => {
    if (['reversed', 'cancelled'].includes(e.status) || (e.pricing?.basePremium ?? e.premiumDelta) <= 0) return false;
    const note = Object.values(s.notes).find((n) => n.sourceId === e.id && n.kind === 'debit');
    return !!note && note.paid === 0;
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [s]);
  const waiting = useMemo(() => Object.values(s.approvals).filter((a) => a.status === 'pending' && (a.kind === 'discount' || a.kind === 'renewal_discount')).sort((a, b) => a.requestedAt.localeCompare(b.requestedAt)), [s]);
  const noteOf = (e: Endorsement) => Object.values(s.notes).find((n) => n.sourceId === e.id && n.kind === 'debit');

  return (
    <div className="page">
      <PageHeader title="Pricing" description={`Load or discount open quotes and endorsements that add premium. Your discount authority is ${authority}%${authority < RULES.maxDiscountPct ? `; up to ${RULES.maxDiscountPct}% with management approval` : ''}. Loadings go up to ${RULES.maxLoadingPct}%. Every change records its reason.`}
        tabs={<FilterTabs value={tab} onChange={setTab} items={[
          { id: 'quotes', label: 'Quotes', count: quotes.length },
          { id: 'endorsements', label: 'Endorsements', count: endorsements.length },
          { id: 'waiting', label: 'Waiting for management', count: waiting.length },
        ]} />} />

      {tab === 'quotes' ? (
        <Panel flush>
          <DataTable rows={quotes} rowKey={(q) => q.id} empty="No open quotes."
            columns={[
              { key: 'q', header: 'Quote', render: (q) => <div className="cell-title"><Link to={`/quotes/${q.id}`}><strong>{q.schemeName}</strong></Link><span className="mono">{q.id}</span></div> },
              { key: 'l', header: 'Lives', align: 'right', render: (q) => <span className="num">{q.census.length}</span> },
              { key: 'p', header: 'Plan', render: (q) => PLANS[q.plan].name, muted: true },
              { key: 'ld', header: 'Loading', align: 'right', render: (q) => <span className="num">{q.loadingPct}%</span> },
              { key: 'd', header: 'Discount', align: 'right', render: (q) => <span className="num">{q.discountPct}%</span> },
              { key: 'pr', header: 'Annual premium', align: 'right', render: (q) => <span className="num">{kes(q.premium)}</span> },
              { key: 's', header: 'Status', render: (q) => q.status === 'pending' ? <Badge tone="warning">Waiting for approval</Badge> : <Badge tone="info">Quoted</Badge> },
              { key: 'x', header: '', align: 'right', render: (q) => <Button size="sm" variant="secondary" onClick={() => setTarget({ kind: 'quote', quote: q })}>Adjust</Button> },
            ]} />
        </Panel>
      ) : null}

      {tab === 'endorsements' ? (
        <Panel flush title="Endorsements" description="Endorsements that add premium and whose debit note is still unpaid. Once a note is part-paid, adjust it with a separate endorsement.">
          <DataTable rows={endorsements} rowKey={(e) => e.id} empty="No endorsements to price."
            columns={[
              { key: 'e', header: 'Endorsement', render: (e) => <div className="cell-title"><strong>{ENDORSEMENT_LABEL[e.type] ?? e.type}{e.details?.member ? `: ${e.details.member}` : ''}</strong><span><Link to={`/policies/${e.schemeId}?tab=endorsements`}>{s.schemes[e.schemeId]?.name}</Link> · <span className="mono">{e.id}</span></span></div> },
              { key: 'f', header: 'From', render: (e) => date(e.effectiveDate), muted: true },
              { key: 'b', header: 'Original', align: 'right', render: (e) => <span className="num">{kes(e.pricing?.basePremium ?? e.premiumDelta)}</span> },
              { key: 't', header: 'Terms', render: (e) => e.pricing ? `${e.pricing.loadingPct}% loading, ${e.pricing.discountPct}% discount` : '—', muted: true },
              { key: 'n', header: 'Debit note', align: 'right', render: (e) => { const n = noteOf(e); return n ? <div className="cell-title r"><strong className="num">{kes(n.amount)}</strong><span className="mono">{n.id}</span></div> : '—'; } },
              { key: 'st', header: 'Status', render: (e) => e.approvalId && s.approvals[e.approvalId]?.status === 'pending' ? <Badge tone="warning">Waiting for approval</Badge> : null },
              { key: 'x', header: '', align: 'right', render: (e) => <Button size="sm" variant="secondary" onClick={() => setTarget({ kind: 'endorsement', endorsement: e, schemeName: s.schemes[e.schemeId]?.name ?? '' })}>Adjust</Button> },
            ]} />
        </Panel>
      ) : null}

      {tab === 'waiting' ? (
        waiting.length ? (
          <Panel flush>
            <DataTable rows={waiting} rowKey={(a) => a.id}
              columns={[
                { key: 's', header: 'Request', render: (a) => { const sub = pricingSubject(a, s); const why = (a.payload as { reason?: string } | undefined)?.reason; return <div className="cell-title"><strong>{a.summary}</strong><span><Link to={sub.to}>{sub.label}</Link> · {a.requestedBy}, {ago(a.requestedAt, now)}{why ? ` · “${why}”` : ''}</span></div>; } },
                { key: 'a', header: 'Discount value', align: 'right', render: (a) => a.amount ? <span className="num">{kes(a.amount)}</span> : <span className="muted">At renewal</span> },
                { key: 'x', header: '', align: 'right', render: (a) => <ApprovalActions approval={a} /> },
              ]} />
          </Panel>
        ) : <EmptyState icon="check" title="Nothing is waiting" description="Discounts above the underwriter mandate appear here and on the Approvals page." />
      ) : null}

      <PricingDrawer target={target} open={!!target} onClose={() => setTarget(null)} />
    </div>
  );
}
