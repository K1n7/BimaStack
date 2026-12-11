import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Button, Callout, DataTable, FilterTabs, PageHeader, Panel, SelectField, TextArea, TextField } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { REASONS, requestReversal, reversalImpact, canActInFailsafe } from '../domain/commands';
import { reversalAbuse } from '../domain/fraud';
import type { ReasonCode, ReversalRequest } from '../domain/types';
import { can } from '../domain/permissions';
import { IdLink, NotFound, TwoCol } from '../components/common';
import { dateTime, kes, left } from '../lib/format';
import { useParam } from '../lib/hooks';

const STATUS: Record<ReversalRequest['status'], { tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger'; label: string }> = {
  pending: { tone: 'warning', label: 'Pending' }, approved: { tone: 'success', label: 'Approved' }, rejected: { tone: 'neutral', label: 'Rejected' }, expired: { tone: 'neutral', label: 'Expired' },
};
export const ReversalBadge = ({ r }: { r: ReversalRequest }) => <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>;

export function ImpactTable({ lines }: { lines: ReversalRequest['impact'] }) {
  return (
    <table className="simple-table impact">
      <thead><tr><th>What changes</th><th>Before</th><th>After</th><th className="r">Money</th></tr></thead>
      <tbody>{lines.map((l, i) => <tr key={i}><td>{l.label}</td><td className="muted">{l.before}</td><td>{l.after}</td><td className="r num">{l.amount ? `${l.amount < 0 ? '−' : '+'}${kes(Math.abs(l.amount))}` : ''}</td></tr>)}</tbody>
    </table>
  );
}

export function ReversalsPage() {
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const { persona } = useSession();
  const [tab, setTab] = useParam('status', 'all');
  const rows = useMemo(() => Object.values(s.reversals).filter((r) => tab === 'all' || r.status === tab).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)), [s, tab]);
  const abuse = reversalAbuse(s, now);
  const label = (r: ReversalRequest) => r.target.type === 'scheme' ? s.schemes[r.target.id].name : `${r.target.id} on ${s.schemes[r.schemeId].name}`;
  return (
    <div className="page">
      <PageHeader title={persona.role === 'auditor' ? 'Reversal log' : 'Reversals'}
        description="Outside a failsafe window, a reversal is a request that management decides. It never deletes anything: approved reversals post compensating entries."
        tabs={<FilterTabs value={tab} onChange={setTab} items={(['all', 'pending', 'approved', 'rejected', 'expired'] as const).map((k) => ({ id: k, label: k === 'all' ? 'All' : STATUS[k].label, count: k === 'all' ? Object.keys(s.reversals).length : Object.values(s.reversals).filter((r) => r.status === k).length }))} />} />
      <TwoCol
        main={<Panel flush>
          <DataTable rows={rows} empty="No reversals." onRowClick={(r) => nav(`/policies/${r.schemeId}?tab=audit`)}
            columns={[
              { key: 'id', header: 'Request', render: (r) => <div className="cell-title"><strong>{label(r)}</strong><span className="mono">{r.id} · {REASONS[r.reason]}</span></div> },
              { key: 'by', header: 'Requested', render: (r) => `${r.requestedBy} · ${dateTime(r.requestedAt)}`, muted: true },
              { key: 'dec', header: 'Decided', render: (r) => r.decidedBy ? `${r.decidedBy} · ${dateTime(r.decidedAt)}` : r.status === 'pending' ? `${left(r.expiresAt, now)} left` : '—', muted: true },
              { key: 'st', header: 'Status', render: (r) => <ReversalBadge r={r} /> },
            ]} />
        </Panel>}
        rail={<Panel title="Reversals per user, 30 days" description="R-23 flags a user whose count runs well above their peers'.">
          {abuse.length ? <ul className="rail-list">{abuse.map((a) => <li key={a.user}><div><strong>{a.user}</strong><small>{a.n} reversal{a.n > 1 ? 's' : ''} · peer median {a.peerMedian}</small></div>{a.flagged ? <Badge tone="danger" icon="alert">R-23</Badge> : null}</li>)}</ul> : <p className="hint">None in the last 30 days.</p>}
        </Panel>}
      />
    </div>
  );
}

export function RequestReversal() {
  const [sp] = useSearchParams();
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const { run, persona, actor } = useSession();
  const type = (sp.get('type') ?? 'scheme') as 'scheme' | 'endorsement';
  const id = sp.get('id') ?? '';
  const [reason, setReason] = useState<ReasonCode>(type === 'scheme' ? 'wrong_intermediary' : 'data_entry');
  const [note, setNote] = useState('');
  const [evidence, setEvidence] = useState('');
  const [toInt, setToInt] = useState('');
  const rec = type === 'scheme' ? s.schemes[id] : s.endorsements[id];
  if (!rec || !can(persona.role, 'reversal.request')) return <NotFound what="record to reverse" />;
  const schemeId = type === 'scheme' ? id : s.endorsements[id].schemeId;
  const scheme = s.schemes[schemeId];
  const target = { type, id };
  const gate = canActInFailsafe(s, actor, target, now);
  const input = { target, reason, note, evidence: evidence.trim() || undefined, correctIntermediaryId: toInt || undefined };
  const impact = reversalImpact(s, input);
  const reasons = (Object.keys(REASONS) as ReasonCode[]).filter((k) => type === 'scheme' || k !== 'wrong_intermediary');
  return (
    <div className="page page--narrow">
      <PageHeader title="Request a reversal" description={`${type === 'scheme' ? scheme.name : `${id} on ${scheme.name}`}. Management decides; the request expires after 48 hours if nobody does.`} />
      {gate.ok ? <Callout tone="tip" title="You do not need approval for this one" action={{ label: 'Go back and reverse it there', onClick: () => nav(`/policies/${schemeId}${type === 'endorsement' ? '?tab=endorsements' : ''}`) }}>The record is still in its failsafe window and you are its originator, so you can reverse it directly.</Callout> : null}
      <Panel>
        <div className="stack" style={{ gap: 'var(--space-5)' }}>
          <SelectField label="Reason" value={reason} onChange={(e) => setReason(e.target.value as ReasonCode)} options={reasons.map((k) => ({ value: k, label: REASONS[k] }))} />
          {reason === 'wrong_intermediary' ? <SelectField label="Correct intermediary" placeholder="Choose one" value={toInt} onChange={(e) => setToInt(e.target.value)} options={Object.values(s.intermediaries).filter((i) => i.id !== scheme.intermediaryId).map((i) => ({ value: i.id, label: `${i.name} · ${i.commissionPct}%` }))} hint="Members stay on cover. Commission moves with a clawback and a new attribution." /> : null}
          <TextArea label="What went wrong" rows={3} value={note} onChange={(e) => setNote(e.target.value)} hint="One or two sentences. Management reads this first." />
          <TextField label="Evidence" optional value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="For example, broker appointment letter dated 2 December" />
          <section>
            <h3 className="section">What the reversal will do</h3>
            <ImpactTable lines={impact} />
          </section>
        </div>
      </Panel>
      <div className="row row--end">
        <Button variant="ghost" onClick={() => nav(-1)}>Cancel</Button>
        <Button icon="clock" onClick={() => { if (run((st, a, t) => requestReversal(st, a, input, t), 'Reversal requested')) nav(`/policies/${schemeId}`); }}>Send to management</Button>
      </div>
      <p className="hint">Requested as {actor.name}. You will not be able to approve it yourself. <IdLink to="/reversals">See all reversals</IdLink></p>
    </div>
  );
}
