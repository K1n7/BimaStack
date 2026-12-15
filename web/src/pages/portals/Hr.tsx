// The scheme administrator's view of one employer: members, requests and invoices. No changes to cover from here.
import { useMemo, useState } from 'react';
import { Badge, Button, Callout, DataTable, DateField, Drawer, DescriptionList, EmptyState, MetricTile, PageHeader, Panel, RadioGroup, SearchField, SelectField, TextField } from '../../ui';
import { useLedger, useNow, useSession } from '../../app/ledger';
import { hrScheme } from '../../app/scope';
import { onCover, daysToExpiry } from '../../domain/analytics';
import { requestMemberAddition } from '../../domain/commands';
import { PLANS } from '../../domain/rating';
import type { Relation, Sex } from '../../domain/types';
import { Grid, RecordChip, SchemeChip, TwoCol, relationLabel } from '../../components/common';
import { DownloadDoc } from '../../components/documents';
import { ReviewRequestButton } from '../../components/review';
import { receiptsForScheme } from '../../domain/documents';
import { date, dateTime, kes, todayIso } from '../../lib/format';
import { matches, usePager } from '../../lib/hooks';

function useScheme() {
  const s = useLedger();
  const { persona } = useSession();
  return { s, scheme: hrScheme(s, persona.scope) };
}

export function HrScheme() {
  const { s, scheme } = useScheme();
  const now = useNow();
  if (!scheme) return <EmptyState title="No scheme linked" />;
  const ms = Object.values(s.members).filter((m) => m.schemeId === scheme.id && onCover(m));
  const notes = Object.values(s.notes).filter((n) => n.schemeId === scheme.id);
  const owed = notes.filter((n) => n.kind === 'debit').reduce((a, n) => a + n.amount - n.paid, 0);
  const reqs = Object.values(s.approvals).filter((a) => a.kind === 'member_request' && a.subjectId === scheme.id && a.status === 'pending');
  return (
    <div className="page">
      <PageHeader title={scheme.name} meta={<><span className="mono">{scheme.id}</span><SchemeChip scheme={scheme} now={now} /></>} description={`Cover from ${date(scheme.startDate)} to ${date(scheme.endDate)} · ${daysToExpiry(scheme, now)} days left`} />
      <Grid cols={4}>
        <MetricTile label="Staff on cover" value={ms.filter((m) => m.relation === 'principal').length} />
        <MetricTile label="Dependants" value={ms.filter((m) => m.relation !== 'principal').length} />
        <MetricTile label="Balance due" value={kes(owed)} sub={owed > 0 ? 'See invoices' : 'Nothing owed'} />
        <MetricTile label="Open requests" value={reqs.length} sub="Waiting for the insurer" />
      </Grid>
      <Panel title="Benefits" flush>
        <table className="simple-table simple-table--pad"><thead><tr><th>Category</th><th className="r">Inpatient</th><th className="r">Outpatient</th><th className="r">Maternity</th><th className="r">Dental</th><th className="r">Optical</th></tr></thead>
          <tbody>{scheme.categories.map((c) => { const L = PLANS[c.plan].limits; return <tr key={c.id}><td>{c.name}<small> · {PLANS[c.plan].name}</small></td>{[L.inpatient, L.outpatient, L.maternity, L.dental, L.optical].map((v, i) => <td key={i} className="r num">{v ? kes(v) : '—'}</td>)}</tr>; })}</tbody></table>
      </Panel>
    </div>
  );
}

export function HrMembers() {
  const { s, scheme } = useScheme();
  const now = useNow();
  const [q, setQ] = useState('');
  const rows = useMemo(() => Object.values(s.members).filter((m) => m.schemeId === scheme.id && matches(q, m.name, m.id)).sort((a, b) => a.principalId.localeCompare(b.principalId) || (a.relation === 'principal' ? -1 : 1)), [s, scheme, q]);
  const pager = usePager(rows, 20);
  return (
    <div className="page">
      <PageHeader title="Members" description={`Everyone on ${scheme.name}. To add or remove someone, raise a request; the insurer makes the change.`} />
      <div className="toolbar"><SearchField placeholder="Search by name or member number" value={q} onChange={(e) => { setQ(e.target.value); pager.reset(); }} /></div>
      <Panel flush>
        <DataTable rows={pager.rows}
          columns={[
            { key: 'n', header: 'Name', render: (m) => <div className={`cell-title ${m.relation !== 'principal' ? 'cell-title--dep' : ''}`}><strong>{m.name}</strong><span className="mono">{m.id}</span></div> },
            { key: 'r', header: 'Relation', render: (m) => relationLabel(m.relation), muted: true },
            { key: 'c', header: 'Category', render: (m) => scheme.categories.find((c) => c.id === m.categoryId)?.name, muted: true },
            { key: 'e', header: 'Joined', render: (m) => date(m.entryDate), muted: true },
            { key: 's', header: 'Status', render: (m) => <RecordChip rec={m} now={now} size="sm" /> },
            { key: 'x', header: '', align: 'right', render: (m) => m.terms?.length ? <ReviewRequestButton subject={{ type: 'member', id: m.id, label: m.name }} what={`the terms on ${m.name}’s cover`} /> : null },
          ]} />
        <div className="pad"><small className="muted">{pager.from}–{pager.to} of {pager.total}</small> <Button size="sm" variant="ghost" disabled={!pager.onPrev} onClick={pager.onPrev}>Previous</Button><Button size="sm" variant="ghost" disabled={!pager.onNext} onClick={pager.onNext}>Next</Button></div>
      </Panel>
    </div>
  );
}

export function HrRequests() {
  const { s, scheme } = useScheme();
  const { run } = useSession();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [sex, setSex] = useState<Sex>('F');
  const [dob, setDob] = useState('');
  const [relation, setRel] = useState<Relation>('principal');
  const principals = Object.values(s.members).filter((m) => m.schemeId === scheme.id && m.relation === 'principal' && onCover(m));
  const [principalId, setP] = useState(principals[0]?.id ?? '');
  const [eff, setEff] = useState(todayIso() < scheme.startDate ? scheme.startDate : todayIso());
  const reqs = Object.values(s.approvals).filter((a) => a.kind === 'member_request' && a.subjectId === scheme.id).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const send = () => { if (run((st, a, t) => requestMemberAddition(st, a, scheme.id, { name, sex, dob, relation, principalId: relation === 'principal' ? undefined : principalId, effectiveDate: eff }, t), 'Request sent')) { setOpen(false); setName(''); setDob(''); } };
  return (
    <div className="page">
      <PageHeader title="Requests" description="Ask the insurer to add a member. You see the estimated premium now; the insurer confirms it." actions={<Button icon="plus" onClick={() => setOpen(true)}>Request a new member</Button>} />
      <Panel flush>
        <DataTable rows={reqs} empty="No requests yet."
          columns={[
            { key: 's', header: 'Request', render: (a) => a.summary },
            { key: 'at', header: 'Sent', render: (a) => dateTime(a.requestedAt), muted: true },
            { key: 'e', header: 'Estimate', align: 'right', render: (a) => <span className="num">{kes(a.amount ?? 0)}</span> },
            { key: 'st', header: 'Status', render: (a) => a.status === 'pending' ? <Badge tone="warning">With the insurer</Badge> : a.status === 'approved' ? <Badge tone="success">Done</Badge> : <Badge tone="neutral">Declined</Badge> },
            { key: 'n', header: 'Reply', render: (a) => a.decisionNote ?? '', muted: true, truncate: true },
          ]} />
      </Panel>
      <Drawer open={open} onClose={() => setOpen(false)} eyebrow={scheme.name} title="Request a new member" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={send}>Send request</Button></>}>
        <div className="stack" style={{ gap: 'var(--space-5)' }}>
          <TextField label="Full name" value={name} onChange={(e) => setName(e.target.value)} />
          <RadioGroup label="Relation" inline value={relation} onChange={(v) => setRel(v as Relation)} options={[{ value: 'principal', label: 'Employee' }, { value: 'spouse', label: 'Spouse' }, { value: 'child', label: 'Child' }]} />
          {relation !== 'principal' ? <SelectField label="Employee" value={principalId} onChange={(e) => setP(e.target.value)} options={principals.map((p) => ({ value: p.id, label: p.name }))} /> : null}
          <RadioGroup label="Sex" inline value={sex} onChange={(v) => setSex(v as Sex)} options={[{ value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }]} />
          <DateField label="Date of birth" value={dob} onChange={(e) => setDob(e.target.value)} />
          <DateField label="Cover from" value={eff} min={scheme.startDate} max={scheme.endDate} onChange={(e) => setEff(e.target.value)} />
          <Callout tone="info">Waiting periods start from the cover date. New members are not covered until the insurer confirms.</Callout>
        </div>
      </Drawer>
    </div>
  );
}

export function HrInvoices() {
  const { s, scheme } = useScheme();
  const notes = Object.values(s.notes).filter((n) => n.schemeId === scheme.id).sort((a, b) => b.date.localeCompare(a.date));
  const owed = notes.filter((n) => n.kind === 'debit').reduce((a, n) => a + n.amount - n.paid, 0);
  const receipts = receiptsForScheme(s, scheme.id);
  return (
    <div className="page">
      <PageHeader title="Invoices" description="Debit notes are invoices; credit notes are refunds. Download any of them, or a receipt for a payment, as a PDF." />
      <TwoCol
        main={<><Panel flush>
          <DataTable rows={notes}
            columns={[
              { key: 'id', header: 'Invoice', render: (n) => <div className="cell-title"><strong className="mono">{n.id}</strong><span>{n.reason}</span><span>{date(n.date)}{n.kind === 'debit' && n.paid < n.amount ? ` · due ${date(n.dueDate)}` : ''}</span></div> },
              { key: 'a', header: 'Amount', align: 'right', render: (n) => <span className="num">{n.kind === 'credit' ? '−' : ''}{kes(n.amount)}</span> },
              { key: 's', header: 'Status', render: (n) => n.kind === 'credit' ? <Badge tone="info">Credit</Badge> : n.paid >= n.amount ? <Badge tone="success">Paid</Badge> : <Badge tone="warning">{n.paid > 0 ? 'Part-paid' : 'Due'}</Badge> },
              { key: 'x', header: '', align: 'right', render: (n) => <DownloadDoc kind="note" id={n.id} /> },
            ]} />
        </Panel>
        <Panel flush title="Receipts" description="Payments we have received and applied to your invoices.">
          <DataTable rows={receipts} empty="No payments applied yet."
            columns={[
              { key: 'id', header: 'Receipt', mono: true, render: (r) => r.id },
              { key: 'd', header: 'Date', render: (r) => date(r.date), muted: true },
              { key: 'a', header: 'Amount', align: 'right', render: (r) => <span className="num">{kes(r.amount)}</span> },
              { key: 'x', header: '', align: 'right', render: (r) => <DownloadDoc kind="receipt" id={r.id} /> },
            ]} />
        </Panel></>}
        rail={<Panel title="How to pay">
          <DescriptionList items={[{ label: 'Balance due', value: <strong className="num">{kes(owed)}</strong> }, { label: 'M-Pesa paybill', value: '000000 (demo)', mono: true }, { label: 'Account', value: scheme.id, mono: true }]} />
          <p className="hint">Use the policy number as the account so the payment matches on its own.</p>
        </Panel>}
      />
    </div>
  );
}
