import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Badge, Button, Callout, DataTable, DescriptionList, Drawer, MetricTile, PageHeader, Panel, SearchField, Tabs, Timeline } from '../ui';
import { store, useLedger, useNow, useSession } from '../app/ledger';
import { ageBandTable, antiSelection, displayStatus, onCover, schemeExperience, schemeOutlook } from '../domain/analytics';
import { canActInFailsafe, REASONS } from '../domain/commands';
import { PLANS, benefitLabel } from '../domain/rating';
import { can } from '../domain/permissions';
import { WINDOW_LABEL } from '../domain/failsafe';
import { BENEFIT_HEADS, type Endorsement, type Member } from '../domain/types';
import { ClaimBadge, Grid, IdLink, Money, NotFound, RecordChip, Row, SchemeChip, TwoCol, endorsementLabel, relationLabel } from '../components/common';
import { MemberCover } from '../components/member';
import { DownloadAll, DownloadDoc } from '../components/documents';
import { AddMemberDrawer, DeleteMemberDialog, FailsafeDialog, MoveCategoryDialog } from '../components/actions';
import { date, dateTime, kes, left, pct, todayIso } from '../lib/format';
import { matches, useParam } from '../lib/hooks';

export function eventIcon(type: string) {
  if (type.startsWith('reversal')) return 'clock';
  if (type.startsWith('failsafe')) return 'shield';
  if (type.startsWith('claim')) return 'claim';
  if (type.startsWith('member') || type === 'category_moved') return 'users';
  if (type.includes('receipt') || type.includes('note')) return 'wallet';
  if (type.includes('approval')) return 'check';
  return 'policy';
}

export function PolicyDetail() {
  const { id = '' } = useParams();
  const s = useLedger();
  const now = useNow(15_000);
  const nav = useNavigate();
  const { persona, actor } = useSession();
  const [tab, setTab] = useParam('tab', 'overview');
  const [memberQ, setMemberQ] = useState('');
  const [open, setOpen] = useState<null | { kind: 'add' | 'delete' | 'move' | 'member' | 'correct' | 'reverse'; member?: Member; target?: { type: 'scheme' | 'endorsement' | 'member'; id: string } }>(null);
  const scheme = s.schemes[id];
  const exp = useMemo(() => (scheme ? schemeExperience(s, id, now) : null), [s, id, now, scheme]);
  const outlook = useMemo(() => (scheme ? schemeOutlook(s, id, now) : null), [s, id, now, scheme]);
  if (!scheme || !exp) return <NotFound what="policy" />;
  if (persona.role === 'intermediary' && scheme.intermediaryId !== persona.scope) return <NotFound what="policy" />;

  const st = displayStatus(scheme, now);
  const members = Object.values(s.members).filter((m) => m.schemeId === id);
  const endorsements = Object.values(s.endorsements).filter((e) => e.schemeId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const claims = Object.values(s.claims).filter((c) => c.schemeId === id).sort((a, b) => b.serviceDate.localeCompare(a.serviceDate));
  const notes = Object.values(s.notes).filter((n) => n.schemeId === id).sort((a, b) => b.date.localeCompare(a.date));
  const receipts = Object.values(s.receipts).filter((r) => r.allocations.some((a) => s.notes[a.noteId]?.schemeId === id)).sort((a, b) => b.date.localeCompare(a.date));
  const events = store.log.filter((e) => e.schemeId === id || e.subject.id === id).slice().reverse();
  const pendingRev = Object.values(s.reversals).find((r) => r.schemeId === id && r.status === 'pending');
  const gate = canActInFailsafe(s, actor, { type: 'scheme', id }, now);
  const canEndorse = can(persona.role, 'endorse') && ['live', 'failsafe', 'renewal'].includes(st);
  const canRequest = can(persona.role, 'reversal.request') && !pendingRev && !['reversed', 'reversal'].includes(scheme.status);
  const as = antiSelection(s, id);
  const bands = ageBandTable(s, id, todayIso());
  const memberRows = members.filter((m) => matches(memberQ, m.name, m.id)).sort((a, b) => a.principalId.localeCompare(b.principalId) || (a.relation === 'principal' ? -1 : 1));
  const close = () => setOpen(null);

  return (
    <div className="page">
      <PageHeader title={scheme.name}
        meta={<><span className="mono">{scheme.id}</span><SchemeChip scheme={scheme} now={now} /></>}
        description={`${scheme.segment} · ${scheme.industry}, ${scheme.county} · ${s.intermediaries[scheme.intermediaryId].name} · ${date(scheme.startDate)} to ${date(scheme.endDate)}`}
        actions={<>
          {canRequest ? <Button variant="secondary" icon="clock" onClick={() => nav(`/reversals/new?type=scheme&id=${id}`)}>Request reversal</Button> : null}
          {can(persona.role, 'renew') && st === 'renewal' && !scheme.renewedTo ? <Button variant="secondary" icon="refresh" onClick={() => nav(`/renewals/${id}`)}>Renew</Button> : null}
          {canEndorse ? <Button icon="plus" onClick={() => setOpen({ kind: 'add' })}>Add member</Button> : null}
        </>}
        tabs={<Tabs value={tab} onChange={setTab} items={[
          { id: 'overview', label: 'Overview' }, { id: 'members', label: 'Members', count: members.filter(onCover).length },
          { id: 'endorsements', label: 'Endorsements', count: endorsements.length }, { id: 'claims', label: 'Claims', count: claims.length },
          { id: 'billing', label: 'Billing' }, { id: 'audit', label: 'Activity' },
        ]} />} />

      {scheme.status === 'failsafe' && scheme.failsafe ? (
        <Callout tone="info" title={`${WINDOW_LABEL[scheme.failsafe.kind]} window: ${left(scheme.failsafe.endsAt, now)} left`}
          action={gate.ok ? { label: 'Reverse now', onClick: () => setOpen({ kind: 'reverse', target: { type: 'scheme', id } }) } : undefined}>
          Cover is live. {gate.ok ? `As the originator you can correct or reverse ${scheme.name} without approval until ${dateTime(scheme.failsafe.endsAt)}.` : gate.why}
          {gate.ok ? <> <button className="link-button" onClick={() => setOpen({ kind: 'correct', target: { type: 'scheme', id } })}>Correct details</button></> : null}
        </Callout>
      ) : null}
      {pendingRev ? (
        <Callout tone="warning" title={`Reversal requested by ${pendingRev.requestedBy}: ${REASONS[pendingRev.reason].toLowerCase()}`}>
          {pendingRev.note} Waiting for management; it expires in {left(pendingRev.expiresAt, now)}. Cover continues meanwhile.
        </Callout>
      ) : null}

      {tab === 'overview' && (
        <>
          <Grid cols={4}>
            <MetricTile label="Lives on cover" value={exp.lives} sub={`${members.filter((m) => m.relation === 'principal' && onCover(m)).length} principals`} />
            <MetricTile label="Premium billed" value={kes(exp.billed)} sub={`${kes(exp.earned)} earned`} />
            <MetricTile label="Incurred claims" value={kes(exp.incurred)} sub={`Paid ${kes(exp.paid)} · outstanding ${kes(exp.outstanding)} · IBNR ${kes(exp.ibnr)}`} />
            <MetricTile label="Loss ratio" value={exp.earned ? pct(exp.lossRatio) : '—'}
              sub={outlook ? `On track for ${pct(outlook.projected, 0)} by year end` : 'Target 65%'}
              delta={outlook && outlook.band !== 'ok' ? { label: outlook.band === 'act' ? 'Act' : 'Watch', tone: outlook.band === 'act' ? 'danger' : 'neutral', direction: 'up' } : undefined}
              info="Incurred divided by earned premium; each claim is capped at KES 400,000 for experience. The year-end projection adds the rest of the year at a blend of this scheme's loss ratio and the book's, weighted by its size. Target 65%." />
          </Grid>
          <TwoCol
            main={<>
              <Panel title="Members by age band" description="Today's ages. Premium is the annual rate after loading and discount." flush>
                <table className="simple-table simple-table--pad">
                  <thead><tr><th>Age band</th><th className="r">Principals</th><th className="r">Dependants</th><th className="r">Premium</th><th className="r">Share</th><th className="r">Claims paid</th></tr></thead>
                  <tbody>{bands.map((b) => <tr key={b.band}><td>{b.band}</td><td className="r num">{b.principals}</td><td className="r num">{b.dependants}</td><td className="r num">{kes(b.premium)}</td><td className="r num">{pct(b.share, 0)}</td><td className="r num">{kes(b.claims)}</td></tr>)}</tbody>
                </table>
              </Panel>
              <Panel title="Benefits" flush>
                <table className="simple-table simple-table--pad">
                  <thead><tr><th>Category</th>{BENEFIT_HEADS.map((b) => <th key={b} className="r">{benefitLabel(b)}</th>)}</tr></thead>
                  <tbody>{scheme.categories.map((c) => <tr key={c.id}><td>{c.name}<small> · {PLANS[c.plan].name}</small></td>{BENEFIT_HEADS.map((b) => <td key={b} className="r num">{PLANS[c.plan].limits[b] ? kesK(PLANS[c.plan].limits[b]) : '—'}</td>)}</tr>)}</tbody>
                </table>
              </Panel>
            </>}
            rail={<>
              <Panel title="Details">
                <DescriptionList items={[
                  { label: 'Underwriter', value: scheme.underwriter }, { label: 'Intermediary', value: `${s.intermediaries[scheme.intermediaryId].name} (${s.intermediaries[scheme.intermediaryId].commissionPct}%)` },
                  { label: 'Discount and loading', value: `${scheme.discountPct}% discount · ${scheme.loadingPct}% loading` },
                  ...(scheme.quoteId ? [{ label: 'From quote', value: <IdLink to={`/quotes/${scheme.quoteId}`}>{scheme.quoteId}</IdLink> }] : []),
                  ...(scheme.migrated ? [{ label: 'Source', value: 'Migrated from the previous system' }] : []),
                ]} />
              </Panel>
              <Panel title="Anti-selection checks" description="AS-01 and AS-04 from the guidebook.">
                <p className="hint">{as.ratio.toFixed(1)} dependants per principal.</p>
                {as.flags.length ? <ul className="rail-list">{as.flags.map((f, i) => <li key={i}><div><strong>{f.id} · {f.title}</strong><small>{f.detail}</small></div></li>)}</ul> : <p className="hint">Nothing flagged.</p>}
              </Panel>
            </>}
          />
        </>
      )}

      {tab === 'members' && (
        <Panel flush>
          <div className="toolbar toolbar--in"><SearchField placeholder="Search members" value={memberQ} onChange={(e) => setMemberQ(e.target.value)} /></div>
          <DataTable rows={memberRows} onRowClick={(m) => setOpen({ kind: 'member', member: m })} rowLabel={(m) => m.name}
            columns={[
              { key: 'name', header: 'Name', render: (m) => <div className={`cell-title ${m.relation !== 'principal' ? 'cell-title--dep' : ''}`}><strong>{m.name}</strong><span className="mono">{m.id}</span></div> },
              { key: 'rel', header: 'Relation', render: (m) => relationLabel(m.relation), muted: true },
              { key: 'cat', header: 'Category', render: (m) => scheme.categories.find((c) => c.id === m.categoryId)?.name, muted: true },
              { key: 'entry', header: 'Entry date', render: (m) => date(m.entryDate), muted: true },
              { key: 'st', header: 'Status', render: (m) => <RecordChip rec={m} now={now} size="sm" /> },
            ]} />
        </Panel>
      )}

      {tab === 'endorsements' && (
        <Panel flush>
          <DataTable rows={endorsements} empty="No endorsements yet."
            columns={[
              { key: 'id', header: 'Endorsement', render: (e: Endorsement) => <div className="cell-title"><strong>{endorsementLabel(e.type)}</strong><span className="mono">{e.id} · {e.details?.member ?? ''}</span></div> },
              { key: 'eff', header: 'Effective', render: (e) => date(e.effectiveDate), muted: true },
              { key: 'amt', header: 'Premium', align: 'right', render: (e) => <Money value={e.premiumDelta} signed /> },
              { key: 'by', header: 'By', render: (e) => `${e.createdBy} · ${date(e.createdAt)}`, muted: true },
              { key: 'st', header: 'Status', render: (e) => <RecordChip rec={e} now={now} size="sm" /> },
              { key: 'act', header: '', align: 'right', render: (e) => <EndorsementActions e={e} now={now} onOpen={(kind) => setOpen({ kind, target: { type: 'endorsement', id: e.id } })} /> },
            ]} />
          {endorsements[0] ? <p className="hint pad">How {endorsements[0].id} was worked out: {endorsements[0].basis}</p> : null}
        </Panel>
      )}

      {tab === 'claims' && (
        <Panel flush>
          <DataTable rows={claims.slice(0, 60)} onRowClick={(c) => can(persona.role, 'claim.decide') || ['underwriter', 'management', 'auditor'].includes(persona.role) ? nav(`/claims/${c.id}`) : undefined}
            empty="No claims this year." footer={claims.length > 60 ? <p className="hint pad">Showing the latest 60 of {claims.length}.</p> : undefined}
            columns={[
              { key: 'id', header: 'Claim', mono: true, render: (c) => c.id },
              { key: 'm', header: 'Member', render: (c) => s.members[c.memberId].name },
              { key: 'd', header: 'Service', render: (c) => `${date(c.serviceDate)} · ${c.diagnosis}`, muted: true, truncate: true },
              { key: 'p', header: 'Provider', render: (c) => s.providers[c.providerId].name, muted: true, truncate: true },
              { key: 'b', header: 'Billed', align: 'right', render: (c) => <span className="num">{kes(c.billed)}</span> },
              { key: 's', header: 'Status', render: (c) => <ClaimBadge claim={c} /> },
            ]} />
        </Panel>
      )}

      {tab === 'billing' && (
        <>
        <Panel flush title="Debit and credit notes" actions={notes.length > 1 ? <DownloadAll refs={notes.map((n) => ({ kind: 'note', id: n.id }))} filename={`${scheme.id} notes.pdf`} noun="notes" /> : undefined}>
          <DataTable rows={notes} empty="No notes."
            columns={[
              { key: 'id', header: 'Note', mono: true, render: (n) => n.id },
              { key: 'k', header: 'Type', render: (n) => <Badge tone={n.kind === 'debit' ? 'neutral' : 'info'}>{n.kind === 'debit' ? 'Debit' : 'Credit'}</Badge> },
              { key: 'r', header: 'Reason', render: (n) => n.reason, truncate: true },
              { key: 'd', header: 'Date', render: (n) => date(n.date), muted: true },
              { key: 'a', header: 'Amount', align: 'right', render: (n) => <span className="num">{kes(n.amount)}</span> },
              { key: 'p', header: 'Paid', align: 'right', render: (n) => n.kind === 'debit' ? <span className="num">{kes(n.paid)}</span> : '—' },
              { key: 'x', header: '', align: 'right', render: (n) => <DownloadDoc kind="note" id={n.id} /> },
            ]} />
        </Panel>
        <Panel flush title="Receipts" description="Payments allocated to this scheme's debit notes.">
          <DataTable rows={receipts} empty="No payments allocated yet."
            columns={[
              { key: 'id', header: 'Receipt', mono: true, render: (r) => r.id },
              { key: 'n', header: 'Reference', render: (r) => r.narration, mono: true, muted: true, truncate: true },
              { key: 'd', header: 'Date', render: (r) => date(r.date), muted: true },
              { key: 'a', header: 'Applied here', align: 'right', render: (r) => <span className="num">{kes(r.allocations.filter((a) => s.notes[a.noteId]?.schemeId === id).reduce((t, a) => t + a.amount, 0))}</span> },
              { key: 'x', header: '', align: 'right', render: (r) => <DownloadDoc kind="receipt" id={r.id} /> },
            ]} />
        </Panel>
        </>
      )}

      {tab === 'audit' && (
        <Panel title="Activity" description="Every change to this scheme, newest first. Nothing is edited in place; reversals are new entries.">
          <Timeline items={events.slice(0, 80).map((e) => ({ icon: eventIcon(e.type), title: e.summary, meta: `${dateTime(e.at)} · ${e.actor.name}${e.reason ? ` · ${REASONS[e.reason as keyof typeof REASONS] ?? e.reason}` : ''}`, body: e.changes?.length ? <span className="changes">{e.changes.map((c) => `${c.field}: ${c.before || '—'} → ${c.after}`).join(' · ')}</span> : undefined }))} />
        </Panel>
      )}

      {open?.kind === 'add' ? <AddMemberDrawer scheme={scheme} open onClose={close} /> : null}
      {open?.kind === 'member' && open.member ? (
        <Drawer open onClose={close} eyebrow={`${scheme.name} · ${open.member.id}`} title={open.member.name} size="lg"
          footer={<MemberActions member={open.member} now={now} onPick={(kind) => setOpen({ kind, member: open.member, target: { type: 'member', id: open.member!.id } })} canEndorse={canEndorse} />}>
          <MemberCover s={s} m={s.members[open.member.id]} now={now} />
        </Drawer>
      ) : null}
      {open?.kind === 'delete' && open.member ? <DeleteMemberDialog member={open.member} open onClose={close} /> : null}
      {open?.kind === 'move' && open.member ? <MoveCategoryDialog member={open.member} open onClose={close} /> : null}
      {(open?.kind === 'correct' || open?.kind === 'reverse') && open.target ? <FailsafeDialog target={open.target} mode={open.kind} open onClose={close} /> : null}
    </div>
  );
}

const kesK = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : `${n / 1000}k`);

function MemberActions({ member, now, onPick, canEndorse }: { member: Member; now: number; onPick: (k: 'delete' | 'move' | 'correct' | 'reverse') => void; canEndorse: boolean }) {
  const { actor } = useSession();
  const s = useLedger();
  const m = s.members[member.id];
  const gate = canActInFailsafe(s, actor, { type: 'member', id: m.id }, now);
  if (!canEndorse) return null;
  return (
    <Row>
      {m.status === 'failsafe' && gate.ok ? <Button variant="ghost" onClick={() => onPick('correct')}>Correct details</Button> : null}
      {onCover(m) ? <Button variant="secondary" onClick={() => onPick('move')}>Move category</Button> : null}
      {onCover(m) ? <Button variant="danger" onClick={() => onPick('delete')}>Remove from cover</Button> : null}
    </Row>
  );
}

function EndorsementActions({ e, now, onOpen }: { e: Endorsement; now: number; onOpen: (k: 'correct' | 'reverse') => void }) {
  const { actor, persona } = useSession();
  const s = useLedger();
  const nav = useNavigate();
  if (e.status === 'failsafe') {
    const gate = canActInFailsafe(s, actor, { type: 'endorsement', id: e.id }, now);
    return gate.ok ? <Row><Button size="sm" variant="ghost" onClick={() => onOpen('correct')}>Correct</Button><Button size="sm" variant="ghost" onClick={() => onOpen('reverse')}>Reverse</Button></Row> : <span className="hint" title={gate.why}>Locked</span>;
  }
  if (e.status === 'live' && can(persona.role, 'reversal.request')) return <Button size="sm" variant="ghost" onClick={() => nav(`/reversals/new?type=endorsement&id=${e.id}`)}>Request reversal</Button>;
  return null;
}
