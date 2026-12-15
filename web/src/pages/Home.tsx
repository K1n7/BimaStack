import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Callout, DataTable, MetricTile, PageHeader, Panel, StatusChip, Badge } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { displayStatus, portfolio, schemeExperience, daysToExpiry } from '../domain/analytics';
import { reversalAbuse } from '../domain/fraud';
import { REASONS } from '../domain/commands';
import { WINDOW_LABEL } from '../domain/failsafe';
import { Grid, TwoCol, SchemeChip, IdLink, endorsementLabel } from '../components/common';
import { ago, kes, left, pct, dateTime } from '../lib/format';
import type { State } from '../domain/ledger';
import type { Failsafe } from '../domain/types';

/** Everything inside a failsafe window right now, soonest first. */
export function failsafeQueue(s: State, now: number) {
  const items: { kind: string; id: string; label: string; detail: string; failsafe: Failsafe; to: string }[] = [];
  for (const x of Object.values(s.schemes)) if (x.status === 'failsafe' && x.failsafe) items.push({ kind: 'scheme', id: x.id, label: x.name, detail: WINDOW_LABEL[x.failsafe.kind], failsafe: x.failsafe, to: `/policies/${x.id}` });
  for (const e of Object.values(s.endorsements)) if (e.status === 'failsafe' && e.failsafe) items.push({ kind: 'endorsement', id: e.id, label: s.schemes[e.schemeId].name, detail: `${endorsementLabel(e.type)}: ${e.details?.member ?? ''}`, failsafe: e.failsafe, to: `/policies/${e.schemeId}?tab=endorsements` });
  return items.filter((i) => Date.parse(i.failsafe.endsAt) > now).sort((a, b) => a.failsafe.endsAt.localeCompare(b.failsafe.endsAt));
}

function greeting(now: number) {
  const h = Number(new Date(now).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Nairobi' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function UnderwriterHome() {
  const s = useLedger();
  const now = useNow();
  const { persona } = useSession();
  const nav = useNavigate();
  const p = useMemo(() => portfolio(s, now), [s, now]);
  const queue = failsafeQueue(s, now);
  const reversals = Object.values(s.reversals).filter((r) => r.status === 'pending');
  const attention = Object.values(s.schemes)
    .filter((x) => ['failsafe', 'reversal', 'renewal', 'suspended'].includes(displayStatus(x, now)))
    .sort((a, b) => ['failsafe', 'reversal', 'renewal', 'suspended'].indexOf(displayStatus(a, now)) - ['failsafe', 'reversal', 'renewal', 'suspended'].indexOf(displayStatus(b, now)));
  const pendingQuotes = Object.values(s.quotes).filter((q) => q.status === 'pending');

  return (
    <div className="page">
      <PageHeader title={`${greeting(now)}, ${persona.name.split(' ')[0]}`} description="Records in their failsafe window, reversals waiting on management and renewals coming up."
        actions={<><Button variant="secondary" icon="refresh" onClick={() => nav('/renewals')}>Renewals</Button><Button icon="plus" onClick={() => nav('/quotes/new')}>New quote</Button></>} />
      <Grid cols={5}>
        <MetricTile label="Live schemes" value={p.live} sub={`${p.lives.toLocaleString('en-KE')} lives on cover`} />
        <MetricTile label="In failsafe" value={queue.length} sub="Schemes and changes" info="Records inside their failsafe window. The originator can still correct or reverse them without approval." />
        <MetricTile label="Pending underwriting" value={p.pending} sub={`${p.quoted} quotes issued`} />
        <MetricTile label="Renewals due" value={p.renewals} sub="Next 60 days" />
        <MetricTile label="Portfolio loss ratio" value={pct(p.lossRatio)} sub="Incurred ÷ earned" info="Incurred (paid + outstanding + IBNR) divided by earned premium, this policy year." />
      </Grid>
      <TwoCol
        main={
          <Panel title="Policies needing attention" actions={<Button variant="ghost" size="sm" iconRight="arrow-right" onClick={() => nav('/policies')}>All policies</Button>} flush>
            <DataTable rows={attention} rowLabel={(r) => r.name} onRowClick={(r) => nav(`/policies/${r.id}`)}
              columns={[
                { key: 'name', header: 'Scheme', render: (r) => <div className="cell-title"><strong>{r.name}</strong><span className="mono">{r.id}</span></div> },
                { key: 'status', header: 'Status', render: (r) => <SchemeChip scheme={r} now={now} size="sm" /> },
                { key: 'lives', header: 'Lives', align: 'right', render: (r) => schemeExperience(s, r.id, now).lives },
                { key: 'int', header: 'Intermediary', render: (r) => s.intermediaries[r.intermediaryId].name, muted: true },
                { key: 'end', header: 'Renews', align: 'right', render: (r) => <span className="num">{daysToExpiry(r, now)} days</span> },
              ]} />
          </Panel>
        }
        rail={<>
          <Panel title="Failsafe queue" description="You can correct or reverse these without approval until the window ends. Cover is not affected.">
            {queue.length ? (
              <ul className="rail-list">
                {queue.map((i) => (
                  <li key={i.id}>
                    <div><Link to={i.to}>{i.label}</Link><small>{i.detail} · by {i.failsafe.by}</small></div>
                    <StatusChip status="failsafe" endsAt={i.failsafe.endsAt} now={now} size="sm" />
                  </li>
                ))}
              </ul>
            ) : <p className="hint">Nothing is in a failsafe window.</p>}
          </Panel>
          <Panel title="Reversal requests" description="Waiting on management. Requests expire after 48 hours.">
            {reversals.length ? (
              <ul className="rail-list">
                {reversals.map((r) => (
                  <li key={r.id}>
                    <div><Link to={`/policies/${r.schemeId}`}>{s.schemes[r.schemeId].name}</Link><small>{REASONS[r.reason]} · {r.requestedBy} · {ago(r.requestedAt, now)}</small></div>
                    <Badge tone="neutral">{left(r.expiresAt, now)} left</Badge>
                  </li>
                ))}
              </ul>
            ) : <p className="hint">No requests are waiting.</p>}
          </Panel>
          {pendingQuotes.length ? (
            <Panel title="Pending underwriting">
              <ul className="rail-list">
                {pendingQuotes.slice(0, 5).map((q) => (
                  <li key={q.id}><div><Link to={`/quotes/${q.id}`}>{q.schemeName}</Link><small>{q.census.length} lives · {kes(q.premium)}</small></div><IdLink to={`/quotes/${q.id}`}>{q.id}</IdLink></li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </>}
      />
    </div>
  );
}

export function ManagementHome() {
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const queue = failsafeQueue(s, now);
  const pending = Object.values(s.reversals).filter((r) => r.status === 'pending');
  const approvals = Object.values(s.approvals).filter((a) => a.status === 'pending' && a.kind !== 'member_request');
  const abuse = reversalAbuse(s, now);
  const all30 = Object.values(s.reversals).filter((r) => Date.parse(r.requestedAt) > now - 30 * 86_400_000);
  const p = portfolio(s, now);

  return (
    <div className="page">
      <PageHeader title="Home" description="Failsafe windows, reversals and approvals across the book."
        actions={<Button icon="check" onClick={() => nav('/approvals')}>Open approvals</Button>} />
      {pending.length + approvals.length + (s.pendingConfig ? 1 : 0) + (s.pendingGuide ? 1 : 0) > 0 ? (
        <Callout tone="warning" title={`${pending.length + approvals.length + (s.pendingConfig ? 1 : 0) + (s.pendingGuide ? 1 : 0)} decisions are waiting for management`} action={{ label: 'Review them', onClick: () => nav('/approvals') }}>
          Reversals expire undecided after 48 hours. The person who raised a request cannot approve it.
        </Callout>
      ) : null}
      <Grid cols={4}>
        <MetricTile label="In failsafe" value={queue.length} sub="Schemes and changes" />
        <MetricTile label="Reversals pending" value={pending.length} sub={pending.length ? `Oldest ${ago(pending.map((r) => r.requestedAt).sort()[0], now)}` : 'None waiting'} />
        <MetricTile label="Reversals, 30 days" value={all30.length} sub={`${all30.filter((r) => r.status === 'approved').length} approved`} />
        <MetricTile label="Portfolio loss ratio" value={pct(p.lossRatio)} sub={`${kes(p.premium)} written`} />
      </Grid>
      <TwoCol
        main={<>
          <Panel title="Records in failsafe" description="Countdown per record. They turn fully live by themselves when the window ends." flush>
            <DataTable rows={queue} rowKey={(r) => r.id} onRowClick={(r) => nav(r.to)} rowLabel={(r) => r.label}
              empty="Nothing is in a failsafe window."
              columns={[
                { key: 'label', header: 'Record', render: (r) => <div className="cell-title"><strong>{r.label}</strong><span>{r.detail}</span></div> },
                { key: 'by', header: 'Originator', render: (r) => r.failsafe.by, muted: true },
                { key: 'start', header: 'Started', render: (r) => dateTime(r.failsafe.startedAt), muted: true },
                { key: 'st', header: 'Status', render: (r) => <StatusChip status="failsafe" endsAt={r.failsafe.endsAt} now={now} size="sm" /> },
              ]} />
          </Panel>
          <Panel title="Reversal rate by user, last 30 days" description="Fraud rule R-23 flags a user whose reversals run well above their peers'." flush>
            <DataTable rows={abuse} rowKey={(r) => r.user} empty="No reversals in the last 30 days."
              columns={[
                { key: 'user', header: 'User', strong: true, render: (r) => r.user },
                { key: 'n', header: 'Reversals', align: 'right', render: (r) => r.n },
                { key: 'why', header: 'Reasons', render: (r) => [...new Set(Object.values(s.reversals).filter((x) => x.requestedBy === r.user && Date.parse(x.requestedAt) > now - 30 * 86_400_000).map((x) => REASONS[x.reason]))].join(', '), muted: true },
                { key: 'flag', header: 'R-23', render: (r) => r.flagged ? <Badge tone="danger" icon="alert">Review</Badge> : <Badge tone="neutral">Normal</Badge> },
              ]} />
          </Panel>
        </>}
        rail={<>
          <Panel title="Pending reversals">
            {pending.length ? (
              <ul className="rail-list">
                {pending.map((r) => (
                  <li key={r.id}><div><Link to="/approvals">{s.schemes[r.schemeId].name}</Link><small>{REASONS[r.reason]} · {r.requestedBy} · {ago(r.requestedAt, now)}</small></div><Badge tone="neutral">{left(r.expiresAt, now)} left</Badge></li>
                ))}
              </ul>
            ) : <p className="hint">No requests are waiting.</p>}
          </Panel>
          <Panel title="Other approvals">
            {approvals.length || s.pendingConfig || s.pendingGuide ? (
              <ul className="rail-list">
                {approvals.map((a) => <li key={a.id}><div><Link to="/approvals">{a.kind === 'discount' ? 'Discount' : a.kind === 'renewal_discount' ? 'Renewal discount' : 'Refund'}</Link><small>{a.summary}</small></div></li>)}
                {s.pendingConfig ? <li><div><Link to="/settings/failsafe">Failsafe windows</Link><small>Proposed by {s.pendingConfig.requestedBy}; needs a second manager.</small></div></li> : null}
                {s.pendingGuide ? <li><div><Link to="/settings/guide">Underwriting guide</Link><small>Version {s.guide.version + 1} proposed by {s.pendingGuide.requestedBy}; needs a second manager.</small></div></li> : null}
              </ul>
            ) : <p className="hint">Nothing else is waiting.</p>}
          </Panel>
        </>}
      />
    </div>
  );
}
