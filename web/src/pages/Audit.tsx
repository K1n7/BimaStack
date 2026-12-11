import { useMemo, useState } from 'react';
import { Badge, Button, Callout, DataTable, DateField, Drawer, DescriptionList, MetricTile, PageHeader, Pagination, Panel, SearchField, SelectField, TextField } from '../ui';
import { store, useLedger, useNow } from '../app/ledger';
import { displayStatus, onCover } from '../domain/analytics';
import { REASONS } from '../domain/commands';
import type { LedgerEvent } from '../domain/ledger';
import type { ReasonCode } from '../domain/types';
import { Grid, IdLink, SchemeChip } from '../components/common';
import { dateTime, kes } from '../lib/format';
import { matches, useParam, usePager } from '../lib/hooks';

const GROUPS: Record<string, (t: string) => boolean> = {
  all: () => true,
  failsafe: (t) => t.startsWith('failsafe'),
  reversal: (t) => t.startsWith('reversal') || t === 'attribution_changed',
  business: (t) => ['quote_created', 'quote_updated', 'scheme_bound', 'renewal_bound', 'member_added', 'member_deleted', 'category_moved', 'premium_adjusted', 'status_changed', 'endorsement_requested'].includes(t),
  claims: (t) => t.startsWith('claim') || t === 'eligibility_checked',
  money: (t) => ['receipt_allocated', 'note_issued'].includes(t),
  approvals: (t) => t.startsWith('approval'),
};
const typeLabel = (t: string) => t.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

function toCsv(rows: LedgerEvent[]) {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['event', 'time', 'actor', 'role', 'type', 'subject', 'scheme', 'summary', 'reason', 'mandate', 'changes'];
  return [head.join(','), ...rows.map((e) => [e.id, e.at, e.actor.name, e.actor.role, e.type, e.subject.id, e.schemeId, e.summary, e.reason, e.mandate, (e.changes ?? []).map((c) => `${c.field}: ${c.before} -> ${c.after}`).join('; ')].map(esc).join(','))].join('\n');
}

export function AuditPage() {
  useLedger();
  const [group, setGroup] = useParam('type', 'all');
  const [actor, setActor] = useParam('actor', 'any');
  const [q, setQ] = useParam('q');
  const [open, setOpen] = useState<LedgerEvent | null>(null);
  const log = store.log;
  const actors = [...new Set(log.map((e) => e.actor.name))].sort();
  const rows = useMemo(() => log.filter((e) => GROUPS[group]?.(e.type) ?? true).filter((e) => actor === 'any' || e.actor.name === actor)
    .filter((e) => matches(q, e.summary, e.subject.id, e.schemeId, e.id)).slice().reverse(), [log, group, actor, q]);
  const pager = usePager(rows, 25);
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `bimastack-audit-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click(); URL.revokeObjectURL(url);
  };
  return (
    <div className="page">
      <PageHeader title="Audit log" description="Append-only. Every change is an event with who, when, why and under what authority. Corrections and reversals are new events; nothing is edited in place."
        actions={<Button variant="secondary" icon="export" onClick={download}>Export {rows.length} as CSV</Button>} />
      <div className="toolbar">
        <SearchField placeholder="Search summaries, records and schemes" value={q} onChange={(e) => { setQ(e.target.value); pager.reset(); }} />
        <div className="toolbar__end row">
          <SelectField aria-label="Type" width="short" value={group} onChange={(e) => { setGroup(e.target.value); pager.reset(); }} options={[{ value: 'all', label: 'All events' }, { value: 'business', label: 'Policy changes' }, { value: 'failsafe', label: 'Failsafe' }, { value: 'reversal', label: 'Reversals' }, { value: 'approvals', label: 'Approvals' }, { value: 'claims', label: 'Claims and checks' }, { value: 'money', label: 'Money' }]} />
          <SelectField aria-label="Who" width="short" value={actor} onChange={(e) => { setActor(e.target.value); pager.reset(); }} options={[{ value: 'any', label: 'Anyone' }, ...actors]} />
        </div>
      </div>
      <Panel flush>
        <DataTable rows={pager.rows} onRowClick={setOpen} rowLabel={(e) => e.summary}
          columns={[
            { key: 't', header: 'When', render: (e) => dateTime(e.at), muted: true, width: 150 },
            { key: 'a', header: 'Who', render: (e) => <div className="cell-title"><span>{e.actor.name}</span><small>{e.history ? 'Seeded history' : e.actor.role}</small></div>, width: 170 },
            { key: 'ty', header: 'Event', render: (e) => <span className="event-type">{typeLabel(e.type)}</span>, width: 160 },
            { key: 's', header: 'What happened', render: (e) => e.summary },
            { key: 'r', header: 'Reason', render: (e) => e.reason ? <Badge tone="neutral">{REASONS[e.reason as ReasonCode] ?? 'Noted'}</Badge> : null },
          ]}
          footer={<Pagination from={pager.from} to={pager.to} total={pager.total} noun="events" onPrev={pager.onPrev} onNext={pager.onNext} />} />
      </Panel>
      {open ? (
        <Drawer open onClose={() => setOpen(null)} eyebrow={`${open.id} · sequence ${open.seq}`} title={typeLabel(open.type)}>
          <div className="stack" style={{ gap: 'var(--space-5)' }}>
            <p>{open.summary}</p>
            <DescriptionList items={[
              { label: 'When', value: dateTime(open.at) }, { label: 'Who', value: `${open.actor.name} (${open.actor.role})` },
              { label: 'Record', value: open.subject.id, mono: true },
              ...(open.schemeId ? [{ label: 'Scheme', value: <IdLink to={`/policies/${open.schemeId}`}>{store.state.schemes[open.schemeId]?.name ?? open.schemeId}</IdLink> }] : []),
              ...(open.reason ? [{ label: 'Reason', value: (REASONS as Record<string, string>)[open.reason] ?? open.reason }] : []),
              ...(open.mandate ? [{ label: 'Authority', value: open.mandate }] : []),
            ]} />
            {open.changes?.length ? (
              <table className="simple-table"><thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
                <tbody>{open.changes.map((c, i) => <tr key={i}><td>{c.field}</td><td className="muted">{c.before || '—'}</td><td>{c.after}</td></tr>)}</tbody></table>
            ) : null}
            {open.put ? <p className="hint">Records written: {Object.entries(open.put).map(([k, v]) => `${(v as unknown[]).length} ${k}`).join(', ')}.</p> : null}
          </div>
        </Drawer>
      ) : null}
    </div>
  );
}

/** AU-03: the register as it stood at any moment since the demo data was created. */
export function PointInTime() {
  const s = useLedger();
  const now = useNow();
  const seeded = store.seededAt;
  const iso = (ms: number) => new Date(ms + 3 * 3_600_000).toISOString();
  const [day, setDay] = useState(iso(now).slice(0, 10));
  const [clock, setClock] = useState(iso(now).slice(11, 16));
  const at = Math.max(seeded, Date.parse(`${day}T${clock}:00+03:00`) || now);
  const then = useMemo(() => store.stateAt(at), [at, s]);
  const changed = Object.values(s.schemes).filter((x) => {
    const t = then.schemes[x.id];
    return !t || t.status !== x.status || t.intermediaryId !== x.intermediaryId || t.endDate !== x.endDate;
  });
  const livesThen = Object.values(then.members).filter(onCover).length;
  const livesNow = Object.values(s.members).filter(onCover).length;
  const events = store.events.filter((e) => Date.parse(e.at) > at).length;
  return (
    <div className="page">
      <PageHeader title="Point in time" description="Rebuilds the register from the event log as it stood at a moment you choose, Nairobi time. It goes back to when this demo data was created." />
      <Panel>
        <div className="row row--wrap">
          <DateField label="Date" value={day} onChange={(e) => setDay(e.target.value)} />
          <TextField label="Time" type="time" width="short" value={clock} onChange={(e) => setClock(e.target.value)} />
          <Button variant="ghost" onClick={() => { setDay(iso(Date.now()).slice(0, 10)); setClock(iso(Date.now()).slice(11, 16)); }}>Now</Button>
        </div>
        {Date.parse(`${day}T${clock}:00+03:00`) < seeded ? <Callout tone="info">The demo data starts at {dateTime(new Date(seeded).toISOString())}, so this shows the register at that moment.</Callout> : null}
      </Panel>
      <Grid cols={3}>
        <MetricTile label="Schemes then" value={Object.keys(then.schemes).length} sub={`${Object.keys(s.schemes).length} now`} />
        <MetricTile label="Lives on cover then" value={livesThen.toLocaleString('en-KE')} sub={`${livesNow.toLocaleString('en-KE')} now`} />
        <MetricTile label="Events since" value={events} sub="Recorded after this moment" />
      </Grid>
      <Panel title="Schemes that differ from now" flush>
        <DataTable rows={changed} empty="Nothing has changed since this moment."
          columns={[
            { key: 'n', header: 'Scheme', render: (x) => <div className="cell-title"><strong>{x.name}</strong><span className="mono">{x.id}</span></div> },
            { key: 't', header: 'Then', render: (x) => then.schemes[x.id] ? <><SchemeChip scheme={then.schemes[x.id]} now={at} size="sm" /> <small className="muted">{then.intermediaries[then.schemes[x.id].intermediaryId]?.name}</small></> : <span className="muted">Did not exist</span> },
            { key: 'nw', header: 'Now', render: (x) => <><SchemeChip scheme={x} now={now} size="sm" /> <small className="muted">{s.intermediaries[x.intermediaryId].name}</small></> },
            { key: 'p', header: 'Status words', render: (x) => `${then.schemes[x.id] ? displayStatus(then.schemes[x.id], at) : '—'} → ${displayStatus(x, now)}`, muted: true },
          ]} />
      </Panel>
      <p className="hint">Premium billed then: {kes(Object.values(then.notes).reduce((a, n) => a + (n.kind === 'debit' ? n.amount : -n.amount), 0))}.</p>
    </div>
  );
}
