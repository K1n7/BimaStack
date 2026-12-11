import { useMemo } from 'react';
import { ChartCard, DataTable, MetricTile, PageHeader, Panel, Tabs } from '../ui';
import { useLedger, useNow } from '../app/ledger';
import { lossRatioBy, monthlyClaims, portfolio } from '../domain/analytics';
import { Grid } from '../components/common';
import { kes, kesShort, pct } from '../lib/format';
import { useParam } from '../lib/hooks';

export function PortfolioPage() {
  const s = useLedger();
  const now = useNow(60_000);
  const [by, setBy] = useParam('by', 'segment');
  const p = useMemo(() => portfolio(s, now), [s, now]);
  const m = useMemo(() => monthlyClaims(s, now), [s, now]);
  const groups = useMemo(() => lossRatioBy(s, now, (x) => by === 'segment' ? x.segment : by === 'industry' ? x.industry : by === 'intermediary' ? s.intermediaries[x.intermediaryId].name : by === 'county' ? x.county : x.underwriter), [s, now, by]);
  return (
    <div className="page">
      <PageHeader title="Portfolio" description="One loss-ratio definition everywhere: paid, plus outstanding, plus IBNR at 8% of paid, divided by earned premium. Synthetic data." />
      <Grid cols={4}>
        <MetricTile label="Premium written" value={kesShort(p.premium)} sub={`${kesShort(p.earned)} earned`} />
        <MetricTile label="Incurred claims" value={kesShort(p.incurred)} sub={`${kesShort(p.paid)} paid · ${kesShort(p.outstanding)} outstanding`} />
        <MetricTile label="Loss ratio" value={pct(p.lossRatio)} sub="Target 65%" delta={{ label: p.lossRatio > 0.65 ? 'Above target' : 'Within target', tone: p.lossRatio > 0.65 ? 'danger' : 'success', direction: p.lossRatio > 0.65 ? 'up' : 'down' }} />
        <MetricTile label="Lives on cover" value={p.lives.toLocaleString('en-KE')} sub={`${p.live} live schemes`} />
      </Grid>
      <div className="grid" style={{ ['--cols' as string]: 2 }}>
        <ChartCard title="Claims paid by month" value={kesShort(m.paid.reduce((a, b) => a + b, 0))} sub="Last 12 months, by service date" type="bar" labels={m.labels} series={[{ name: 'Paid', values: m.paid }]} formatTick={kesShort} summary="Claims paid each month over the last year." />
        <ChartCard title="Claims received by month" value={m.count.reduce((a, b) => a + b, 0).toLocaleString('en-KE')} sub="Count, by service date" type="line" labels={m.labels} series={[{ name: 'Claims', values: m.count }]} summary="How many claims arrived each month." />
      </div>
      <Panel title="Loss ratio by" flush actions={<Tabs value={by} onChange={setBy} items={[{ id: 'segment', label: 'Segment' }, { id: 'industry', label: 'Industry' }, { id: 'intermediary', label: 'Intermediary' }, { id: 'county', label: 'County' }, { id: 'underwriter', label: 'Underwriter' }]} />}>
        <DataTable rows={groups} rowKey={(g) => g.name}
          columns={[
            { key: 'n', header: by[0].toUpperCase() + by.slice(1), strong: true, render: (g) => g.name },
            { key: 's', header: 'Schemes', align: 'right', render: (g) => g.schemes },
            { key: 'p', header: 'Premium', align: 'right', render: (g) => <span className="num">{kes(g.premium)}</span> },
            { key: 'e', header: 'Earned', align: 'right', render: (g) => <span className="num">{kes(g.earned)}</span> },
            { key: 'i', header: 'Incurred', align: 'right', render: (g) => <span className="num">{kes(g.incurred)}</span> },
            { key: 'lr', header: 'Loss ratio', render: (g) => <div className="bar-cell"><span className={`num ${g.lossRatio > 0.85 ? 'lr-high' : g.lossRatio > 0.65 ? 'lr-mid' : ''}`}>{pct(g.lossRatio)}</span><span className="bar-cell__bar" style={{ width: `${Math.min(100, g.lossRatio * 60)}%` }} /></div> },
          ]} />
      </Panel>
    </div>
  );
}
