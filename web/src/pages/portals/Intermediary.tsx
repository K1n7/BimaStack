// An agency's own book: its schemes, premium, renewals and commission. It sees nothing of other intermediaries.
import { useNavigate } from 'react-router-dom';
import { Button, DataTable, MetricTile, PageHeader, Panel } from '../../ui';
import { useLedger, useNow, useSession } from '../../app/ledger';
import { daysToExpiry, displayStatus, portfolio, schemeExperience } from '../../domain/analytics';
import { Grid, SchemeChip } from '../../components/common';
import { date, kes } from '../../lib/format';

export function IntermediaryBook() {
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const { persona } = useSession();
  const me = s.intermediaries[persona.scope!];
  const mine = Object.values(s.schemes).filter((x) => x.intermediaryId === me.id).map((x) => ({ ...x, exp: schemeExperience(s, x.id, now) }));
  const p = portfolio(s, now, (x) => x.intermediaryId === me.id);
  const comm = s.commission.filter((c) => c.intermediaryId === me.id).reduce((a, c) => a + c.amount, 0);
  return (
    <div className="page">
      <PageHeader title={me.name} description={`Your book at ${me.commissionPct}% commission. Quotes from you are at book rates; ask underwriting for any discount.`} actions={<Button icon="plus" onClick={() => nav('/quotes/new')}>New quote</Button>} />
      <Grid cols={4}>
        <MetricTile label="Schemes" value={mine.length} sub={`${p.live} on cover`} />
        <MetricTile label="Lives" value={p.lives} />
        <MetricTile label="Premium" value={kes(p.premium)} />
        <MetricTile label="Commission, net" value={kes(comm)} sub="After any clawbacks" />
      </Grid>
      <Panel flush>
        <DataTable rows={mine} onRowClick={(r) => nav(`/policies/${r.id}`)} empty="No schemes yet."
          columns={[
            { key: 'n', header: 'Scheme', render: (r) => <div className="cell-title"><strong>{r.name}</strong><span className="mono">{r.id}</span></div> },
            { key: 'st', header: 'Status', render: (r) => <SchemeChip scheme={r} now={now} size="sm" /> },
            { key: 'l', header: 'Lives', align: 'right', render: (r) => r.exp.lives },
            { key: 'p', header: 'Premium', align: 'right', render: (r) => <span className="num">{kes(r.exp.billed)}</span> },
            { key: 'e', header: 'Renews', render: (r) => displayStatus(r, now) === 'renewal' ? `${daysToExpiry(r, now)} days` : date(r.endDate), muted: true },
          ]} />
      </Panel>
    </div>
  );
}
