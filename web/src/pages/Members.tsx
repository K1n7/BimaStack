import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { DataTable, Drawer, EmptyState, PageHeader, Pagination, Panel, SearchField } from '../ui';
import { useLedger, useNow } from '../app/ledger';
import { MemberCover } from '../components/member';
import { RecordChip, relationLabel } from '../components/common';
import { date } from '../lib/format';
import { matches, useParam, usePager } from '../lib/hooks';

export function MembersPage() {
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const { id } = useParams();
  const [q, setQ] = useParam('q');
  const rows = useMemo(() => (q.trim().length < 2 ? [] : Object.values(s.members)
    .filter((m) => matches(q, m.name, m.id, m.phone, s.schemes[m.schemeId].name))
    .sort((a, b) => a.name.localeCompare(b.name))), [s, q]);
  const pager = usePager(rows);
  const open = id ? s.members[id] : undefined;
  return (
    <div className="page">
      <PageHeader title="Members" description="Find a member by name, member number, phone or scheme. Open one to see balances, waiting periods and claims." />
      <div className="toolbar"><SearchField autoFocus size="lg" placeholder="Type at least two letters" value={q} onChange={(e) => { setQ(e.target.value); pager.reset(); }} /></div>
      {q.trim().length < 2 ? (
        <EmptyState icon="users" title={`${Object.keys(s.members).length.toLocaleString('en-KE')} members on the register`} description="Search to find one. Every member belongs to a scheme; dependants share their principal's family limits." />
      ) : (
        <Panel flush>
          <DataTable rows={pager.rows} onRowClick={(m) => nav(`/members/${m.id}${q ? `?q=${encodeURIComponent(q)}` : ''}`)} rowLabel={(m) => m.name} empty="No member matches."
            columns={[
              { key: 'name', header: 'Name', render: (m) => <div className="cell-title"><strong>{m.name}</strong><span className="mono">{m.id}</span></div> },
              { key: 'rel', header: 'Relation', render: (m) => relationLabel(m.relation), muted: true },
              { key: 'scheme', header: 'Scheme', render: (m) => s.schemes[m.schemeId].name },
              { key: 'dob', header: 'Born', render: (m) => date(m.dob), muted: true },
              { key: 'st', header: 'Status', render: (m) => <RecordChip rec={m} now={now} size="sm" /> },
            ]}
            footer={<Pagination from={pager.from} to={pager.to} total={pager.total} noun="members" onPrev={pager.onPrev} onNext={pager.onNext} />} />
        </Panel>
      )}
      {open ? (
        <Drawer open onClose={() => nav(`/members${q ? `?q=${encodeURIComponent(q)}` : ''}`)} eyebrow={`${s.schemes[open.schemeId].name} · ${open.id}`} title={open.name} size="lg">
          <MemberCover s={s} m={open} now={now} />
        </Drawer>
      ) : null}
    </div>
  );
}
