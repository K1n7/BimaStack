// A member's own view: cover, balances, waiting periods and claims.
import { Badge, Callout, DataTable, PageHeader, Panel } from '../../ui';
import { useLedger, useNow } from '../../app/ledger';
import { customerPersona } from '../../app/scope';
import { MemberCover } from '../../components/member';
import { ClaimBadge } from '../../components/common';
import { benefitLabel } from '../../domain/rating';
import { date, kes } from '../../lib/format';

export function MyCover() {
  const s = useLedger();
  const now = useNow();
  const me = customerPersona(s);
  const m = s.members[me.id];
  return (
    <div className="page page--narrow">
      <PageHeader title={`Hello, ${m.name.split(' ')[0]}`} description={`Your cover through ${me.scheme}. Show your member number at the hospital.`} meta={<span className="mono">{m.id}</span>} />
      {s.schemes[m.schemeId].status === 'suspended' ? <Callout tone="danger" title="Your employer's cover is suspended">Hospitals may ask you to pay. Speak to your HR team.</Callout> : null}
      <Panel><MemberCover s={s} m={m} now={now} links={false} showClaims={false} /></Panel>
    </div>
  );
}

export function MyClaims() {
  const s = useLedger();
  const me = customerPersona(s);
  const family = new Set(Object.values(s.members).filter((x) => x.principalId === me.id).map((x) => x.id));
  const claims = Object.values(s.claims).filter((c) => family.has(c.memberId)).sort((a, b) => b.serviceDate.localeCompare(a.serviceDate));
  return (
    <div className="page">
      <PageHeader title="My claims" description="Claims for you and your family this year. Hospitals submit them; you do not need to." />
      <Panel flush>
        <DataTable rows={claims} empty="No claims yet."
          columns={[
            { key: 'd', header: 'Date', render: (c) => date(c.serviceDate), muted: true },
            { key: 'w', header: 'Who', render: (c) => s.members[c.memberId].name },
            { key: 'f', header: 'Where', render: (c) => s.providers[c.providerId].name, muted: true },
            { key: 'b', header: 'Benefit', render: (c) => benefitLabel(c.benefit), muted: true },
            { key: 'a', header: 'Covered', align: 'right', render: (c) => <span className="num">{c.approved != null ? kes(c.approved) : '—'}</span> },
            { key: 's', header: 'Status', render: (c) => ['received', 'in_review', 'investigation'].includes(c.status) ? <Badge tone="info">Being processed</Badge> : <ClaimBadge claim={c} /> },
            { key: 'n', header: 'Note', render: (c) => c.status === 'declined' || c.status === 'partial' ? c.decisionNote ?? '' : '', muted: true, truncate: true },
          ]} />
      </Panel>
    </div>
  );
}
