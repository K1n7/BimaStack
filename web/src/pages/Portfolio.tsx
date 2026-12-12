import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Callout, ChartCard, DataTable, MetricTile, PageHeader, Panel, Tabs } from '../ui';
import { useLedger, useNow } from '../app/ledger';
import { earlyWarning, lossRatioBy, monthlyClaims, portfolio, WARNING_ACT_MULTIPLE, WARNING_MIN_DAYS, WARNING_WATCH_MULTIPLE, type Outlook } from '../domain/analytics';
import { RULES } from '../domain/rating';
import { DEV_PERIODS, FLAT_IBNR, MIN_CLAIMS, PERIOD_DAYS, development, type Development } from '../domain/reserving';
import { LARGE_CLAIM } from '../domain/fraud';
import { Grid } from '../components/common';
import { kes, kesShort, pct } from '../lib/format';
import { useParam } from '../lib/hooks';

export function PortfolioPage() {
  const s = useLedger();
  const now = useNow(60_000);
  const [by, setBy] = useParam('by', 'segment');
  const p = useMemo(() => portfolio(s, now), [s, now]);
  const m = useMemo(() => monthlyClaims(s, now), [s, now]);
  const dev = useMemo(() => development(s, now), [s, now]);
  const warn = useMemo(() => earlyWarning(s, now), [s, now]);
  const groups = useMemo(() => lossRatioBy(s, now, (x) => by === 'segment' ? x.segment : by === 'industry' ? x.industry : by === 'intermediary' ? s.intermediaries[x.intermediaryId].name : by === 'county' ? x.county : x.underwriter), [s, now, by]);
  return (
    <div className="page">
      <PageHeader title="Portfolio" description="One loss-ratio definition everywhere: paid, plus outstanding, plus IBNR, divided by earned premium. IBNR comes from the claims development triangle below. Synthetic data." />
      <Grid cols={4}>
        <MetricTile label="Premium written" value={kesShort(p.premium)} sub={`${kesShort(p.earned)} earned`} />
        <MetricTile label="Incurred claims" value={kesShort(p.incurred)} sub={`${kesShort(p.paid)} paid · ${kesShort(p.outstanding)} outstanding · ${kesShort(p.ibnr)} IBNR`} />
        <MetricTile label="Loss ratio" value={pct(p.lossRatio)} sub="Target 65%" delta={{ label: p.lossRatio > 0.65 ? 'Above target' : 'Within target', tone: p.lossRatio > 0.65 ? 'danger' : 'success', direction: p.lossRatio > 0.65 ? 'up' : 'down' }} />
        <MetricTile label="Lives on cover" value={p.lives.toLocaleString('en-KE')} sub={`${p.live} live schemes`} />
      </Grid>
      <EarlyWarningPanel rows={warn.rows} />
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
      <DevelopmentPanel dev={dev} />
    </div>
  );
}

/** AN-07: schemes on track to finish their year above target, while there is still time to act. */
function EarlyWarningPanel({ rows }: { rows: Outlook[] }) {
  const nav = useNavigate();
  const t = RULES.targetLossRatio;
  const act = rows.filter((r) => r.band === 'act').length;
  return (
    <Panel title="Early warning" flush
      description={`Live schemes at least ${WARNING_MIN_DAYS} days into their policy year, projected to its end: claims so far with IBNR, plus the rest of the year at a blend of the scheme's own loss ratio and the book's, weighted by the scheme's size. Act means ${pct(t * WARNING_ACT_MULTIPLE, 0)} or more; Watch, ${pct(t * WARNING_WATCH_MULTIPLE, 0)} or more. Work these before renewal, not at it.`}
      actions={rows.length ? <Badge tone={act ? 'danger' : 'warning'}>{act ? `${act} to act on` : `${rows.length} to watch`}</Badge> : undefined}>
      <DataTable rows={rows} rowKey={(r) => r.schemeId} onRowClick={(r) => nav(`/policies/${r.schemeId}`)} empty={`No live scheme is on track to finish above ${pct(t * WARNING_WATCH_MULTIPLE, 0)}.`}
        columns={[
          { key: 'n', header: 'Scheme', render: (r) => <div className="cell-title"><strong>{r.name}</strong><span>{r.segment} · {r.underwriter}</span></div> },
          { key: 'm', header: 'Policy year', render: (r) => `Month ${Math.min(12, Math.floor(r.daysIn / 30.4) + 1)} of 12`, muted: true },
          { key: 'l', header: 'Loss ratio now', align: 'right', render: (r) => <span className="num">{pct(r.lossRatio)}</span> },
          { key: 'p', header: 'Projected at year end', align: 'right', render: (r) => <Badge tone={r.band === 'act' ? 'danger' : 'warning'}>{pct(r.projected, 0)}</Badge> },
          { key: 'r', header: 'Renewal in', align: 'right', render: (r) => <span className="num">{r.daysToRenewal} days</span> },
          { key: 'w', header: 'Why', width: '34%', render: (r) => <ul className="signal-list">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul> },
        ]} />
    </Panel>
  );
}

const thousands = (n: number) => Math.round(n / 1000).toLocaleString('en-KE');
const DEV_HEADERS = Array.from({ length: DEV_PERIODS }, (_, d) => (d === 0 ? 'By period end' : `+${d * PERIOD_DAYS} days`));

/** AN-05: the claims development triangle behind IBNR, so the reserve can be checked, not just trusted. */
function DevelopmentPanel({ dev }: { dev: Development }) {
  const flat = dev.method === 'flat';
  return (
    <Panel title="Claims development"
      description={`Each row is ${PERIOD_DAYS} days of treatment; each column is what had been reported by the end of that period, then ${PERIOD_DAYS}, ${PERIOD_DAYS * 2} and more days later. The empty corner is still to come: chain-ladder fills it from how earlier periods grew. Large claims (KES ${LARGE_CLAIM.toLocaleString('en-KE')} and over) are carried at their own value. Amounts in KES thousands.`}
      actions={<Badge tone={flat ? 'warning' : 'success'}>{flat ? `Flat ${FLAT_IBNR * 100}% of paid` : 'Chain-ladder'}</Badge>}>
      {flat ? <Callout tone="info" title="Too few claims for a reliable triangle">With fewer than {MIN_CLAIMS} claims in the last year, IBNR is {FLAT_IBNR * 100}% of paid claims. The triangle below is shown for reference.</Callout> : null}
      <div className="table-scroll">
        <table className="simple-table triangle">
          <thead>
            <tr><th>Treatment dates</th><th className="r">Claims</th>{DEV_HEADERS.map((h) => <th key={h} className="r">{h}</th>)}<th className="r">Large claims</th><th className="r">To ultimate</th><th className="r">IBNR</th></tr>
          </thead>
          <tbody>
            {dev.rows.map((r) => (
              <tr key={r.index}>
                <td>{r.label}</td>
                <td className="r">{r.claims}</td>
                {r.cumulative.map((v, d) => <td key={d} className={`r${v === null ? ' subtle' : ''}`}>{v === null ? '·' : thousands(v)}</td>)}
                <td className="r">{r.large ? thousands(r.large) : <span className="subtle">–</span>}</td>
                <td className="r">×{r.toUltimate.toFixed(3)}</td>
                <td className="r">{thousands(r.ibnr)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="triangle__factors">
              <td colSpan={2}>Growth into the next column</td>
              {DEV_HEADERS.map((h, d) => <td key={h} className="r">{d < dev.factors.length ? `×${dev.factors[d].toFixed(3)}` : ''}</td>)}
              <td colSpan={3} />
            </tr>
            <tr>
              <td>Total</td>
              <td className="r">{dev.claims}</td>
              <td colSpan={DEV_PERIODS} className="r">Reported {kes(dev.reported)} · ultimate {kes(dev.ultimate)}</td>
              <td className="r">{thousands(dev.large)}</td>
              <td />
              <td className="r">{thousands(dev.ibnr)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Panel>
  );
}
