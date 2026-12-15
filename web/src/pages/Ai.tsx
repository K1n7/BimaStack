// AI-02 and AI-03: what on-device AI does in BimaStack, every suggestion it has made and what people did with
// it, and requests from members and clients for a person to review a decision.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Callout, DataTable, Dialog, FilterTabs, MetricTile, PageHeader, Panel, RadioGroup, TextArea } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { AI_FEATURES, closeReview } from '../domain/commands';
import { can } from '../domain/permissions';
import type { AiFeature, AiRecord, ReviewRequest } from '../domain/types';
import { Grid } from '../components/common';
import { ago, dateTime } from '../lib/format';
import { useParam, usePager } from '../lib/hooks';
import { Pagination } from '../ui';

const OUTCOME: Record<AiRecord['outcome'], { label: string; tone: 'success' | 'info' | 'warning' | 'neutral' | 'danger' }> = {
  accepted: { label: 'Accepted', tone: 'success' }, edited: { label: 'Changed', tone: 'info' }, rejected: { label: 'Rejected', tone: 'warning' },
  pending: { label: 'Not used yet', tone: 'neutral' }, shown: { label: 'Shown', tone: 'neutral' },
};

export function AiPage() {
  const s = useLedger();
  const now = useNow();
  const [tab, setTab] = useParam('view', 'features');
  const records = Object.values(s.aiRecords).sort((a, b) => b.at.localeCompare(a.at));
  const decided = records.filter((r) => ['accepted', 'edited', 'rejected'].includes(r.outcome));
  const share = (o: AiRecord['outcome']) => (decided.length ? Math.round((decided.filter((r) => r.outcome === o).length / decided.length) * 100) : 0);
  const reviews = Object.values(s.reviews).sort((a, b) => (a.status === b.status ? b.raisedAt.localeCompare(a.raisedAt) : a.status === 'open' ? -1 : 1));
  const open = reviews.filter((r) => r.status === 'open').length;
  return (
    <div className="page">
      <PageHeader title="AI and reviews" description="Where AI helps in BimaStack, what it saw, what it suggested and what people did with it. People make every decision; members and clients can ask for one to be looked at again."
        tabs={<FilterTabs value={tab} onChange={setTab} items={[{ id: 'features', label: 'What it does' }, { id: 'log', label: 'Suggestion log', count: records.length }, { id: 'reviews', label: 'Review requests', count: open || undefined }]} />} />
      <Grid cols={4}>
        <MetricTile label="Suggestions" value={records.length} sub={`${decided.length} acted on`} />
        <MetricTile label="Accepted as suggested" value={`${share('accepted')}%`} sub="of those acted on" />
        <MetricTile label="Changed or rejected" value={`${share('edited') + share('rejected')}%`} sub="a person corrected the AI" />
        <MetricTile label="Open review requests" value={open} sub={`${reviews.length - open} answered`} />
      </Grid>
      {tab === 'features' ? <Features records={records} /> : tab === 'log' ? <Log records={records} now={now} /> : <Reviews reviews={reviews} now={now} />}
    </div>
  );
}

function Features({ records }: { records: AiRecord[] }) {
  return (
    <>
      <Callout tone="info" title="On this device, never on a server">Every AI feature runs in Chrome’s built-in model on the person’s own computer, so no question, column heading or declaration leaves the browser. Where the browser has no model, each feature works without it.</Callout>
      {(Object.keys(AI_FEATURES) as AiFeature[]).map((k) => {
        const f = AI_FEATURES[k];
        const mine = records.filter((r) => r.feature === k);
        return (
          <Panel key={k} title={f.name} description={`${mine.length} suggestion${mine.length === 1 ? '' : 's'} logged.`}>
            <dl className="ai-facts">
              <dt>What it sees</dt><dd>{f.sees}</dd>
              <dt>What it decides</dt><dd>{f.decides}</dd>
              <dt>Where it runs</dt><dd>Chrome’s built-in model, on this device. Answers are checked by rules before anyone sees them; anything that fails is dropped.</dd>
            </dl>
          </Panel>
        );
      })}
    </>
  );
}

function Log({ records, now }: { records: AiRecord[]; now: number }) {
  const pager = usePager(records);
  return (
    <Panel flush>
      <DataTable rows={pager.rows} rowKey={(r) => r.id} empty="No suggestions yet. They appear here as people use on-device AI."
        columns={[
          { key: 'w', header: 'When', render: (r) => <div className="cell-title"><strong className="mono">{r.id}</strong><span>{ago(r.at, now)} · {r.by}</span></div> },
          { key: 'o', header: 'Suggested', render: (r) => <div className="cell-title wrap"><span className="ai-out">{r.output}</span><span>{AI_FEATURES[r.feature].name} · saw: {r.input}{r.subject ? <> · <Link to={r.subject.type === 'member' ? `/members/${r.subject.id}` : r.subject.type === 'quote' ? `/quotes/${r.subject.id}` : '#'}>{r.subject.label ?? r.subject.id}</Link></> : null}</span></div> },
          { key: 'r', header: 'Outcome', render: (r) => <div className="cell-title wrap"><span><Badge tone={OUTCOME[r.outcome].tone}>{OUTCOME[r.outcome].label}</Badge></span>{r.detail ? <span>{r.detail}</span> : null}</div> },
        ]}
        footer={<Pagination from={pager.from} to={pager.to} total={pager.total} noun="suggestions" onPrev={pager.onPrev} onNext={pager.onNext} />} />
    </Panel>
  );
}

function Reviews({ reviews, now }: { reviews: ReviewRequest[]; now: number }) {
  const { actor, run } = useSession();
  const [closing, setClosing] = useState<ReviewRequest | null>(null);
  const [outcome, setOutcome] = useState<'upheld' | 'changed'>('upheld');
  const [response, setResponse] = useState('');
  const may = can(actor.role, 'review.close');
  const link = (r: ReviewRequest) => (r.subject.type === 'claim' ? `/claims/${r.subject.id}` : `/members/${r.subject.id}`);
  return (
    <>
      <Panel flush title="Requests" description="Members and HR contacts can ask for a person to look again at a claim or at the terms on their cover. The answer is shown to them where they asked.">
        <DataTable rows={reviews} rowKey={(r) => r.id} empty="No review requests."
          columns={[
            { key: 'r', header: 'Request', render: (r) => <div className="cell-title"><strong>{r.subject.type === 'claim' ? 'Claim' : 'Cover terms'}: <Link to={link(r)}>{r.subject.label}</Link></strong><span>{r.raisedBy} · {ago(r.raisedAt, now)} · “{r.reason}”</span></div> },
            { key: 's', header: 'Status', render: (r) => r.status === 'open' ? <Badge tone="warning">Open</Badge> : <div className="cell-title"><span><Badge tone={r.outcome === 'changed' ? 'info' : 'neutral'}>{r.outcome === 'changed' ? 'Decision changed' : 'Decision stands'}</Badge></span><span>{r.closedBy}, {dateTime(r.closedAt)}: {r.response}</span></div> },
            { key: 'x', header: '', align: 'right', render: (r) => r.status === 'open' && may ? <Button size="sm" onClick={() => { setClosing(r); setOutcome('upheld'); setResponse(''); }}>Answer</Button> : null },
          ]} />
      </Panel>
      <Dialog open={!!closing} onClose={() => setClosing(null)} title={`Answer ${closing?.raisedBy ?? ''}`} description={closing ? `“${closing.reason}”` : ''}
        footer={<><Button variant="ghost" onClick={() => setClosing(null)}>Cancel</Button><Button disabled={!response.trim()} onClick={() => { if (closing && run((st, a, t) => closeReview(st, a, closing.id, outcome, response, t), 'Review answered')) setClosing(null); }}>Send answer</Button></>}>
        <div className="stack" style={{ gap: 'var(--space-4)' }}>
          {closing ? <p className="hint" style={{ margin: 0 }}>Open the <Link to={link(closing)}>{closing.subject.type === 'claim' ? 'claim' : 'member'}</Link> to look again. Change the decision there first if it needs changing.</p> : null}
          <RadioGroup label="Outcome" value={outcome} onChange={(v) => setOutcome(v as 'upheld' | 'changed')} options={[{ value: 'upheld', label: 'The decision stands' }, { value: 'changed', label: 'The decision was changed' }]} />
          <TextArea label="Answer" rows={4} value={response} onChange={(e) => setResponse(e.target.value)} hint="Shown to the person who asked. Plain words; say why." />
        </div>
      </Dialog>
    </>
  );
}
