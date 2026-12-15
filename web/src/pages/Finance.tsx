import { useMemo, useState } from 'react';
import { Badge, Button, DataTable, Dialog, FilterTabs, MetricTile, PageHeader, Pagination, Panel, SearchField, SelectField } from '../ui';
import { useLedger, useSession } from '../app/ledger';
import { allocateReceipt } from '../domain/commands';
import { can } from '../domain/permissions';
import type { Receipt } from '../domain/types';
import { Link } from 'react-router-dom';
import { Grid } from '../components/common';
import { DownloadAll, DownloadDoc } from '../components/documents';
import { date, kes, todayIso } from '../lib/format';
import { matches, useParam, usePager } from '../lib/hooks';

const unallocated = (r: Receipt) => r.amount - r.allocations.reduce((a, x) => a + x.amount, 0);

export function ReceiptsPage() {
  const s = useLedger();
  const { run, persona } = useSession();
  const [tab, setTab] = useParam('view', 'open');
  const [pick, setPick] = useState<Receipt | null>(null);
  const [noteId, setNoteId] = useState('');
  const all = Object.values(s.receipts).sort((a, b) => b.date.localeCompare(a.date));
  const open = all.filter((r) => r.status !== 'matched');
  const rows = tab === 'open' ? open : all;
  const pager = usePager(rows);
  const owing = Object.values(s.notes).filter((n) => n.kind === 'debit' && n.paid < n.amount);
  const choose = (r: Receipt) => { setPick(r); setNoteId(r.suggestedNoteId ?? ''); };
  return (
    <div className="page">
      <PageHeader title="Receipts" description="Money in from M-Pesa and bank transfers. Most match on their own; the rest wait here with a suggestion."
        actions={<DownloadAll refs={rows.map((r) => ({ kind: 'receipt', id: r.id }))} filename={`BimaStack receipts ${todayIso()}.pdf`} noun="receipts" />}
        tabs={<FilterTabs value={tab} onChange={setTab} items={[{ id: 'open', label: 'To allocate', count: open.length }, { id: 'all', label: 'All receipts', count: all.length }]} />} />
      <Grid cols={3}>
        <MetricTile label="Unallocated" value={kes(open.reduce((a, r) => a + unallocated(r), 0))} sub={`${open.length} receipts`} />
        <MetricTile label="Owed on debit notes" value={kes(owing.reduce((a, n) => a + n.amount - n.paid, 0))} sub={`${owing.length} notes open`} />
        <MetricTile label="Matched automatically" value={all.filter((r) => r.status === 'matched').length} />
      </Grid>
      <Panel flush>
        <DataTable rows={pager.rows} empty="Every receipt is allocated."
          columns={[
            { key: 'id', header: 'Receipt', render: (r) => <div className="cell-title"><strong className="mono">{r.id}</strong><span>{r.payer} · {date(r.date)}</span></div> },
            { key: 'n', header: 'Narration', render: (r) => <span className="clip" style={{ maxWidth: 220 }} title={r.narration}>{r.narration}</span>, mono: true, muted: true },
            { key: 'a', header: 'Amount', align: 'right', render: (r) => unallocated(r) > 0 && unallocated(r) < r.amount ? <div className="cell-title" style={{ alignItems: 'flex-end' }}><strong className="num">{kes(r.amount)}</strong><span>{kes(unallocated(r))} unallocated</span></div> : <span className="num">{kes(r.amount)}</span> },
            { key: 's', header: 'Status', render: (r) => r.status === 'matched' ? <Badge tone="success">Matched</Badge> : r.suggestedNoteId ? <Badge tone="info">Suggestion ready</Badge> : <Badge tone="warning">Needs a match</Badge> },
            { key: 'x', header: '', align: 'right', render: (r) => <div className="row" style={{ justifyContent: 'flex-end', gap: 'var(--space-2)' }}>{r.status !== 'matched' && can(persona.role, 'receipt.allocate') ? <Button size="sm" onClick={() => choose(r)}>Allocate</Button> : null}<DownloadDoc kind="receipt" id={r.id} /></div> },
          ]}
          footer={<Pagination from={pager.from} to={pager.to} total={pager.total} noun="receipts" onPrev={pager.onPrev} onNext={pager.onNext} />} />
      </Panel>
      <Dialog open={!!pick} onClose={() => setPick(null)} title={`Allocate ${pick?.id}`} description={pick ? `${kes(unallocated(pick))} from ${pick.payer}: “${pick.narration}”` : ''}
        footer={<><Button variant="ghost" onClick={() => setPick(null)}>Cancel</Button><Button disabled={!noteId} onClick={() => { if (pick && run((st, a, t) => allocateReceipt(st, a, pick.id, noteId, t), 'Receipt allocated')) setPick(null); }}>Allocate</Button></>}>
        <SelectField label="Debit note" placeholder="Choose a note" value={noteId} onChange={(e) => setNoteId(e.target.value)}
          hint={pick?.suggestedNoteId ? 'Suggested from the payer name and amount. Check it before you allocate.' : 'Commission for the intermediary is recorded when money is allocated.'}
          options={owing.sort((a, b) => (a.id === pick?.suggestedNoteId ? -1 : b.id === pick?.suggestedNoteId ? 1 : 0)).map((n) => ({ value: n.id, label: `${n.id} · ${s.schemes[n.schemeId].name} · ${kes(n.amount - n.paid)} owed${n.id === pick?.suggestedNoteId ? ' (suggested)' : ''}` }))} />
      </Dialog>
    </div>
  );
}

export function NotesPage() {
  const s = useLedger();
  const [tab, setTab] = useParam('kind', 'open');
  const [q, setQ] = useParam('q');
  const rows = useMemo(() => Object.values(s.notes)
    .filter((n) => tab === 'all' || (tab === 'open' ? n.kind === 'debit' && n.paid < n.amount : n.kind === 'credit'))
    .filter((n) => matches(q, n.id, s.schemes[n.schemeId].name, n.reason))
    .sort((a, b) => b.date.localeCompare(a.date)), [s, tab, q]);
  const pager = usePager(rows);
  return (
    <div className="page">
      <PageHeader title="Debit and credit notes" description="Every premium movement raises a note: new business, renewals, endorsements, refunds and reversals."
        actions={<DownloadAll refs={rows.map((n) => ({ kind: 'note', id: n.id }))} filename={`BimaStack notes ${todayIso()}.pdf`} noun="notes" />}
        tabs={<FilterTabs value={tab} onChange={(v) => { setTab(v); pager.reset(); }} items={[{ id: 'open', label: 'Unpaid debits' }, { id: 'credit', label: 'Credit notes' }, { id: 'all', label: 'All' }]} />} />
      <div className="toolbar"><SearchField placeholder="Search notes" value={q} onChange={(e) => { setQ(e.target.value); pager.reset(); }} /></div>
      <Panel flush>
        <DataTable rows={pager.rows} empty="No notes."
          columns={[
            { key: 'id', header: 'Note', render: (n) => <div className="cell-title"><strong className="mono">{n.id}</strong><span><Link to={`/policies/${n.schemeId}?tab=billing`}>{s.schemes[n.schemeId].name}</Link></span></div> },
            { key: 'r', header: 'Reason', render: (n) => n.reason, muted: true, truncate: true },
            { key: 'd', header: 'Date', render: (n) => n.kind === 'debit' && n.paid < n.amount ? <div className="cell-title"><span style={{ fontSize: 'inherit', color: 'inherit' }}>{date(n.date)}</span><span>Due {date(n.dueDate)}</span></div> : date(n.date), muted: true },
            { key: 'a', header: 'Amount', align: 'right', render: (n) => <span className="num">{n.kind === 'credit' ? '−' : ''}{kes(n.amount)}</span> },
            { key: 'p', header: 'Paid', align: 'right', render: (n) => n.kind === 'debit' ? <span className="num">{kes(n.paid)}</span> : '—' },
            { key: 'x', header: '', align: 'right', render: (n) => <DownloadDoc kind="note" id={n.id} /> },
          ]}
          footer={<Pagination from={pager.from} to={pager.to} total={pager.total} noun="notes" onPrev={pager.onPrev} onNext={pager.onNext} />} />
      </Panel>
    </div>
  );
}

export function CommissionPage() {
  const s = useLedger();
  const { persona } = useSession();
  const scope = persona.role === 'intermediary' ? persona.scope : undefined;
  const entries = s.commission.filter((c) => !scope || c.intermediaryId === scope).slice().sort((a, b) => b.date.localeCompare(a.date));
  const pager = usePager(entries);
  const by = Object.values(s.intermediaries).filter((i) => i.commissionPct > 0 && (!scope || i.id === scope)).map((i) => {
    const mine = s.commission.filter((c) => c.intermediaryId === i.id);
    return { ...i, earned: mine.filter((c) => c.amount > 0).reduce((a, c) => a + c.amount, 0), clawed: mine.filter((c) => c.amount < 0).reduce((a, c) => a + c.amount, 0) };
  });
  return (
    <div className="page">
      <PageHeader title="Commission" description="Earned when premium is received, clawed back when a scheme is reversed or moved to another intermediary." />
      <Grid cols={Math.max(1, by.length)}>
        {by.map((i) => <MetricTile key={i.id} label={i.name} value={kes(i.earned + i.clawed)} sub={`${i.commissionPct}% · ${kes(-i.clawed)} clawed back`} />)}
      </Grid>
      <Panel flush>
        <DataTable rows={pager.rows} empty="No commission yet."
          columns={[
            { key: 'id', header: 'Entry', mono: true, render: (c) => c.id },
            { key: 'i', header: 'Intermediary', render: (c) => s.intermediaries[c.intermediaryId].name },
            { key: 's', header: 'Scheme', render: (c) => s.schemes[c.schemeId]?.name ?? c.schemeId },
            { key: 'k', header: 'Kind', render: (c) => <Badge tone={c.kind === 'clawback' ? 'danger' : c.kind === 'reattributed' ? 'info' : 'neutral'}>{c.kind === 'earned' ? 'Earned' : c.kind === 'clawback' ? 'Clawback' : 'Reattributed'}</Badge> },
            { key: 'n', header: 'Note', render: (c) => c.note, muted: true, truncate: true },
            { key: 'd', header: 'Date', render: (c) => date(c.date), muted: true },
            { key: 'a', header: 'Amount', align: 'right', render: (c) => <span className="num">{c.amount < 0 ? '−' : ''}{kes(Math.abs(c.amount))}</span> },
          ]}
          footer={<Pagination from={pager.from} to={pager.to} total={pager.total} noun="entries" onPrev={pager.onPrev} onNext={pager.onNext} />} />
      </Panel>
    </div>
  );
}
