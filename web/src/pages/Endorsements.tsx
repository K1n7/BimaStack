import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, DataTable, FilterTabs, PageHeader, Pagination, Panel, SearchField, TextArea, Dialog } from '../ui';
import { store, useLedger, useNow, useSession } from '../app/ledger';
import { closeMemberRequest } from '../domain/commands';
import type { Approval, Relation, Sex } from '../domain/types';
import { Money, RecordChip, endorsementLabel } from '../components/common';
import { AddMemberDrawer } from '../components/actions';
import { date, dateTime, kes } from '../lib/format';
import { matches, useParam, usePager } from '../lib/hooks';

type Line = { name: string; sex: Sex; dob: string; relation: Relation; principalId?: string; effectiveDate: string };

export function EndorsementsPage() {
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const { run } = useSession();
  const [tab, setTab] = useParam('view', 'requests');
  const [q, setQ] = useParam('q');
  const [acting, setActing] = useState<Approval | null>(null);
  const [declining, setDeclining] = useState<Approval | null>(null);
  const [why, setWhy] = useState('');
  const requests = Object.values(s.approvals).filter((a) => a.kind === 'member_request').sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const open = requests.filter((a) => a.status === 'pending');
  const rows = useMemo(() => Object.values(s.endorsements)
    .filter((e) => tab !== 'failsafe' || e.status === 'failsafe')
    .filter((e) => matches(q, e.id, s.schemes[e.schemeId].name, e.details?.member))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [s, tab, q]);
  const pager = usePager(rows);
  return (
    <div className="page">
      <PageHeader title="Endorsements" description="Mid-term changes to schemes, and requests from scheme administrators waiting for underwriting."
        tabs={<FilterTabs value={tab} onChange={setTab} items={[{ id: 'requests', label: 'Client requests', count: open.length }, { id: 'all', label: 'All endorsements', count: Object.keys(s.endorsements).length }, { id: 'failsafe', label: 'In failsafe', count: Object.values(s.endorsements).filter((e) => e.status === 'failsafe').length }]} />} />
      {tab === 'requests' ? (
        <Panel flush description="Scheme administrators cannot change cover themselves. Make the endorsement, then the request closes.">
          <DataTable rows={requests} empty="No client requests."
            columns={[
              { key: 's', header: 'Request', render: (a) => <div className="cell-title"><strong>{s.schemes[a.subjectId].name}</strong><span>{a.summary}</span></div> },
              { key: 'by', header: 'From', render: (a) => `${a.requestedBy} · ${dateTime(a.requestedAt)}`, muted: true },
              { key: 'est', header: 'Estimate', align: 'right', render: (a) => <span className="num">{kes(a.amount ?? 0)}</span> },
              { key: 'st', header: 'Status', render: (a) => a.status === 'pending' ? 'Waiting' : a.status === 'approved' ? `Actioned by ${a.decidedBy}` : `Declined by ${a.decidedBy}` },
              { key: 'act', header: '', align: 'right', render: (a) => a.status === 'pending' ? <div className="row"><Button size="sm" variant="ghost" onClick={() => { setDeclining(a); setWhy(''); }}>Decline</Button><Button size="sm" onClick={() => setActing(a)}>Add member</Button></div> : null },
            ]} />
        </Panel>
      ) : (
        <>
          <div className="toolbar"><SearchField placeholder="Search by scheme, member or endorsement number" value={q} onChange={(e) => { setQ(e.target.value); pager.reset(); }} /></div>
          <Panel flush>
            <DataTable rows={pager.rows} onRowClick={(e) => nav(`/policies/${e.schemeId}?tab=endorsements`)} empty="No endorsements."
              columns={[
                { key: 'id', header: 'Endorsement', render: (e) => <div className="cell-title"><strong>{endorsementLabel(e.type)} · {e.details?.member ?? ''}</strong><span className="mono">{e.id}</span></div> },
                { key: 's', header: 'Scheme', render: (e) => s.schemes[e.schemeId].name },
                { key: 'eff', header: 'Effective', render: (e) => date(e.effectiveDate), muted: true },
                { key: 'amt', header: 'Premium', align: 'right', render: (e) => <Money value={e.premiumDelta} signed /> },
                { key: 'by', header: 'By', render: (e) => e.createdBy, muted: true },
                { key: 'st', header: 'Status', render: (e) => <RecordChip rec={e} now={now} size="sm" /> },
              ]}
              footer={<Pagination from={pager.from} to={pager.to} total={pager.total} noun="endorsements" onPrev={pager.onPrev} onNext={pager.onNext} />} />
          </Panel>
        </>
      )}
      {acting ? (
        <RequestToEndorsement a={acting} onClose={() => setActing(null)} onAdded={(n) => { run((st, ac, t) => closeMemberRequest(st, ac, acting.id, true, `Endorsed as ${n}.`, t), 'Request closed'); setActing(null); }} />
      ) : null}
      <Dialog open={!!declining} onClose={() => setDeclining(null)} title="Decline this request?" description={declining?.summary}
        footer={<><Button variant="ghost" onClick={() => setDeclining(null)}>Cancel</Button><Button variant="danger" disabled={!why.trim()} onClick={() => { if (declining && run((st, a, t) => closeMemberRequest(st, a, declining.id, false, why, t), 'Request declined')) setDeclining(null); }}>Decline</Button></>}>
        <TextArea label="Reason, shown to the scheme administrator" rows={3} value={why} onChange={(e) => setWhy(e.target.value)} />
      </Dialog>
    </div>
  );
}

/** Opens the add-member drawer filled from the client's request, and closes the request once the member is added. */
function RequestToEndorsement({ a, onClose, onAdded }: { a: Approval; onClose: () => void; onAdded: (endorsementId: string) => void }) {
  const s = useLedger();
  const scheme = s.schemes[a.subjectId];
  const [before] = useState(() => new Set(Object.keys(store.state.endorsements)));
  const done = () => onAdded(Object.keys(store.state.endorsements).find((k) => !before.has(k)) ?? 'an endorsement');
  return <AddMemberDrawer scheme={scheme} open onClose={onClose} onDone={done} prefill={a.payload as unknown as Line} />;
}
