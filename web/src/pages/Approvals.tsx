import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Callout, DataTable, Dialog, EmptyState, FilterTabs, PageHeader, Panel, TextArea } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { REASONS, decideApproval, decideReversal, decideConfig } from '../domain/commands';
import { reversalAbuse } from '../domain/fraud';
import { WINDOW_LABEL } from '../domain/failsafe';
import type { FailsafeKind, ReversalRequest } from '../domain/types';
import { ImpactTable, ReversalBadge } from './Reversals';
import { pricingSubject } from './Pricing';
import { ApprovalActions } from '../components/pricing';
import { ago, dateTime, kes, left } from '../lib/format';
import { useParam } from '../lib/hooks';

const KIND_LABEL: Record<string, string> = { discount: 'Discount', renewal_discount: 'Renewal discount', refund: 'Refund' };

export function ApprovalsPage() {
  const s = useLedger();
  const now = useNow();
  const { run, actor } = useSession();
  const [tab, setTab] = useParam('view', 'waiting');
  const [decide, setDecide] = useState<null | { kind: 'reversal' | 'approval'; id: string; approve: boolean }>(null);
  const [note, setNote] = useState('');
  const revs = Object.values(s.reversals).filter((r) => r.status === 'pending').sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
  const apps = Object.values(s.approvals).filter((a) => a.status === 'pending' && a.kind !== 'member_request');
  const decided = [...Object.values(s.reversals).filter((r) => r.status !== 'pending').map((r) => ({ id: r.id, what: `Reversal: ${label(r)}`, by: r.requestedBy, at: r.decidedAt ?? r.expiresAt, who: r.decidedBy ?? 'Expired', status: r.status, note: r.decisionNote })),
    ...Object.values(s.approvals).filter((a) => a.status !== 'pending' && a.kind !== 'member_request').map((a) => ({ id: a.id, what: a.summary, by: a.requestedBy, at: a.decidedAt ?? '', who: a.decidedBy ?? '', status: a.status, note: a.decisionNote }))]
    .sort((a, b) => b.at.localeCompare(a.at));
  const abuse = reversalAbuse(s, now);
  function label(r: ReversalRequest) { return r.target.type === 'scheme' ? s.schemes[r.target.id].name : `${r.target.id} on ${s.schemes[r.schemeId].name}`; }
  const total = revs.length + apps.length + (s.pendingConfig ? 1 : 0) + (s.pendingGuide ? 1 : 0);
  const confirm = () => {
    if (!decide) return;
    const ok = decide.kind === 'reversal'
      ? run((st, a, t) => decideReversal(st, a, decide.id, decide.approve, note, t), decide.approve ? 'Reversal approved' : 'Reversal rejected')
      : run((st, a, t) => decideApproval(st, a, decide.id, decide.approve, note, t), decide.approve ? 'Approved' : 'Rejected');
    if (ok) { setDecide(null); setNote(''); }
  };
  return (
    <div className="page">
      <PageHeader title="Approvals" description="Reversals, discounts above mandate, large refunds and failsafe settings. You cannot decide a request you raised."
        tabs={<FilterTabs value={tab} onChange={setTab} items={[{ id: 'waiting', label: 'Waiting', count: total }, { id: 'decided', label: 'Decided', count: decided.length }]} />} />
      {tab === 'waiting' ? (
        total === 0 ? <EmptyState icon="check" title="Nothing is waiting" description="New requests appear here the moment they are raised." /> : (
          <div className="stack" style={{ gap: 'var(--space-6)' }}>
            {revs.map((r) => {
              const own = r.requestedBy === actor.name;
              const flag = abuse.find((a) => a.user === r.requestedBy && a.flagged);
              return (
                <Panel key={r.id} title={<>{label(r)} <span className="mono subtle">{r.id}</span></>}
                  description={`${REASONS[r.reason]} · requested by ${r.requestedBy} ${ago(r.requestedAt, now)} · expires in ${left(r.expiresAt, now)}`}
                  actions={<><Button variant="secondary" disabled={own} onClick={() => setDecide({ kind: 'reversal', id: r.id, approve: false })}>Reject</Button><Button disabled={own} onClick={() => setDecide({ kind: 'reversal', id: r.id, approve: true })}>Approve</Button></>}>
                  <div className="stack" style={{ gap: 'var(--space-4)' }}>
                    <p>{r.note}{r.evidence ? <span className="muted"> Evidence: {r.evidence}.</span> : null}</p>
                    {own ? <Callout tone="info">You raised this request, so another manager has to decide it.</Callout> : null}
                    {flag ? <Callout tone="warning" title={`R-23: ${r.requestedBy} has ${flag.n} reversals in 30 days`}>That is well above the peer median of {flag.peerMedian}. Look at the pattern before approving.</Callout> : null}
                    <ImpactTable lines={r.impact} />
                    <p className="hint"><Link to={`/policies/${r.schemeId}`}>Open the policy</Link></p>
                  </div>
                </Panel>
              );
            })}
            {apps.length ? (
              <Panel title="Discounts and refunds" flush description="Discounts above the underwriter mandate on quotes, endorsements and renewals, and refunds above the threshold. You can also decide discounts from the quote, the renewal or the Pricing tab.">
                <DataTable rows={apps}
                  columns={[
                    { key: 's', header: 'Request', render: (a) => { const sub = a.kind === 'refund' ? { label: `Endorsement ${a.subjectId}`, to: `/policies/${s.endorsements[a.subjectId]?.schemeId ?? ''}` } : pricingSubject(a, s); const why = (a.payload as { reason?: string } | undefined)?.reason; return <div className="cell-title"><strong>{a.summary}</strong><span>{KIND_LABEL[a.kind] ?? a.kind} · <Link to={sub.to}>Open {sub.label.charAt(0).toLowerCase() + sub.label.slice(1)}</Link> · {a.requestedBy}, {ago(a.requestedAt, now)}{why ? ` · “${why}”` : ''}</span></div>; } },
                    { key: 'a', header: 'Amount', align: 'right', render: (a) => a.amount ? <span className="num">{kes(a.amount)}</span> : <span className="muted">At renewal</span> },
                    { key: 'x', header: '', align: 'right', render: (a) => <ApprovalActions approval={a} /> },
                  ]} />
              </Panel>
            ) : null}
            {s.pendingGuide ? (
              <Panel title={`Underwriting guide version ${s.guide.version + 1}`} description={`Proposed by ${s.pendingGuide.requestedBy} ${ago(s.pendingGuide.requestedAt, now)}: “${s.pendingGuide.reason}”`}
                actions={<Button variant="secondary" onClick={() => { location.hash = '#/settings/guide'; }}>{s.pendingGuide.requestedBy === actor.name ? 'Open the guide' : 'Review and decide'}</Button>}>
                <ul className="signal-list">{s.pendingGuide.summary.map((l) => <li key={l}>{l}</li>)}</ul>
                {s.pendingGuide.requestedBy === actor.name ? <Callout tone="info">You proposed this change, so a second manager has to approve it.</Callout> : null}
              </Panel>
            ) : null}
            {s.pendingConfig ? (
              <Panel title="Failsafe windows" description={`Proposed by ${s.pendingConfig.requestedBy} ${ago(s.pendingConfig.requestedAt, now)}: ${s.pendingConfig.reason}`}
                actions={<><Button variant="secondary" disabled={s.pendingConfig.requestedBy === actor.name} onClick={() => run((st, a, t) => decideConfig(st, a, false, t), 'Change rejected')}>Reject</Button><Button disabled={s.pendingConfig.requestedBy === actor.name} onClick={() => run((st, a, t) => decideConfig(st, a, true, t), 'New windows in force')}>Approve</Button></>}>
                <table className="simple-table"><thead><tr><th>Window</th><th className="r">Now</th><th className="r">Proposed</th></tr></thead>
                  <tbody>{(Object.keys(s.config.windows) as FailsafeKind[]).map((k) => <tr key={k} className={s.pendingConfig!.windows[k] !== s.config.windows[k] ? 'changed' : ''}><td>{WINDOW_LABEL[k]}</td><td className="r num">{s.config.windows[k]} h</td><td className="r num">{s.pendingConfig!.windows[k]} h</td></tr>)}</tbody></table>
                {s.pendingConfig.requestedBy === actor.name ? <Callout tone="info">You proposed this change, so a second manager has to approve it.</Callout> : null}
              </Panel>
            ) : null}
          </div>
        )
      ) : (
        <Panel flush>
          <DataTable rows={decided} empty="Nothing decided yet."
            columns={[
              { key: 'w', header: 'Request', render: (d) => <div className="cell-title"><strong>{d.what}</strong><span className="mono">{d.id}</span></div> },
              { key: 'b', header: 'Raised by', render: (d) => d.by, muted: true },
              { key: 'd', header: 'Decided', render: (d) => `${d.who} · ${dateTime(d.at)}`, muted: true },
              { key: 's', header: 'Outcome', render: (d) => d.id.startsWith('REV') ? <ReversalBadge r={{ status: d.status } as ReversalRequest} /> : <Badge tone={d.status === 'approved' ? 'success' : 'neutral'}>{d.status === 'approved' ? 'Approved' : d.status === 'withdrawn' ? 'Withdrawn' : 'Rejected'}</Badge> },
              { key: 'n', header: 'Note', render: (d) => d.note ?? '', muted: true, truncate: true },
            ]} />
        </Panel>
      )}
      <Dialog open={!!decide} onClose={() => setDecide(null)} tone={decide?.approve ? 'default' : 'danger'}
        title={decide?.approve ? 'Approve this request?' : 'Reject this request?'}
        description={decide?.kind === 'reversal' && decide.approve ? 'The reversal runs straight away with compensating entries. The record re-enters a failsafe window where that applies.' : 'Your reason is recorded on the audit log and shown to the requester.'}
        footer={<><Button variant="ghost" onClick={() => setDecide(null)}>Cancel</Button><Button variant={decide?.approve ? 'primary' : 'danger'} disabled={decide?.kind === 'reversal' && !note.trim()} onClick={confirm}>{decide?.approve ? 'Approve' : 'Reject'}</Button></>}>
        <TextArea label={decide?.kind === 'reversal' ? 'Reason for your decision' : 'Note'} optional={decide?.kind !== 'reversal'} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </Dialog>
    </div>
  );
}
