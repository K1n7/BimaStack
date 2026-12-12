import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Badge, Button, Callout, DataTable, DescriptionList, FilterTabs, MetricTile, PageHeader, Pagination, Panel, SearchField, TextArea, TextField } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { BENCHMARK_COST_SIGNAL, providerBenchmarks } from '../domain/analytics';
import { decideClaim } from '../domain/commands';
import { RULE_CATALOGUE, remainingBalance } from '../domain/fraud';
import { CLAIMS_AUTHORITY_LIMIT, can } from '../domain/permissions';
import { benefitLabel } from '../domain/rating';
import type { Claim } from '../domain/types';
import { BandBadge, ClaimBadge, Grid, IdLink, NotFound, TwoCol } from '../components/common';
import { waiting } from '../components/member';
import { date, dateTime, kes } from '../lib/format';
import { matches, useParam, usePager } from '../lib/hooks';

const OPEN: Claim['status'][] = ['received', 'in_review', 'investigation'];

export function ClaimsPage() {
  const s = useLedger();
  const nav = useNavigate();
  const { persona } = useSession();
  const [tab, setTab] = useParam('view', persona.role === 'management' ? 'referred' : 'open');
  const [q, setQ] = useParam('q');
  const all = Object.values(s.claims);
  const sets: Record<string, (c: Claim) => boolean> = {
    open: (c) => OPEN.includes(c.status) && !c.referredTo,
    flagged: (c) => OPEN.includes(c.status) && c.score >= 20,
    referred: (c) => OPEN.includes(c.status) && !!c.referredTo,
    decided: (c) => !OPEN.includes(c.status),
  };
  const rows = useMemo(() => all.filter(sets[tab] ?? sets.open)
    .filter((c) => matches(q, c.id, s.members[c.memberId].name, s.schemes[c.schemeId].name, s.providers[c.providerId].name, c.diagnosis))
    .sort((a, b) => (tab === 'decided' ? b.serviceDate.localeCompare(a.serviceDate) : b.score - a.score || a.submittedAt.localeCompare(b.submittedAt))), [all, tab, q, s]);
  const pager = usePager(rows);
  const openAll = all.filter((c) => OPEN.includes(c.status));
  return (
    <div className="page">
      <PageHeader title={persona.role === 'management' ? 'Claims' : 'Claims queue'} description="Highest fraud score first. Rules flag and route claims; nothing is declined automatically."
        tabs={<FilterTabs value={tab} onChange={(v) => { setTab(v); pager.reset(); }} items={[
          { id: 'open', label: 'Open', count: all.filter(sets.open).length }, { id: 'flagged', label: 'Flagged', count: all.filter(sets.flagged).length },
          { id: 'referred', label: 'With management', count: all.filter(sets.referred).length }, { id: 'decided', label: 'Decided', count: all.filter(sets.decided).length },
        ]} />} />
      <Grid cols={4}>
        <MetricTile label="Open claims" value={openAll.length} sub={kes(openAll.reduce((a, c) => a + Math.min(c.billed, c.tariff), 0))} />
        <MetricTile label="High score" value={openAll.filter((c) => c.score >= 50).length} sub="Held for investigation" />
        <MetricTile label="Medium score" value={openAll.filter((c) => c.score >= 20 && c.score < 50).length} sub="In review" />
        <MetricTile label="Your authority" value={persona.role === 'claims' ? kes(CLAIMS_AUTHORITY_LIMIT) : 'No limit'} sub={persona.role === 'claims' ? 'Above this, refer to management' : 'Management'} />
      </Grid>
      <div className="toolbar"><SearchField placeholder="Search by claim, member, scheme, provider or diagnosis" value={q} onChange={(e) => { setQ(e.target.value); pager.reset(); }} /></div>
      <Panel flush>
        <DataTable rows={pager.rows} onRowClick={(c) => nav(`/claims/${c.id}`)} rowLabel={(c) => c.id} empty="No claims here."
          columns={[
            { key: 'id', header: 'Claim', render: (c) => <div className="cell-title"><strong className="mono">{c.id}</strong><span>{s.members[c.memberId].name}</span></div> },
            { key: 'sv', header: 'Service', render: (c) => <div className="cell-title"><span>{c.diagnosis}</span><small>{date(c.serviceDate)} · {s.providers[c.providerId].name}</small></div> },
            { key: 'b', header: 'Billed', align: 'right', render: (c) => <span className="num">{kes(c.billed)}</span> },
            { key: 'sc', header: 'Score', render: (c) => <BandBadge score={c.score} /> },
            { key: 'r', header: 'Rules', render: (c) => c.hits.map((h) => h.rule).join(', ') || '—', mono: true, muted: true },
            { key: 'st', header: 'Status', render: (c) => <ClaimBadge claim={c} /> },
          ]}
          footer={<Pagination from={pager.from} to={pager.to} total={pager.total} noun="claims" onPrev={pager.onPrev} onNext={pager.onNext} />} />
      </Panel>
    </div>
  );
}

export function ClaimDetail() {
  const { id = '' } = useParams();
  const s = useLedger();
  const nav = useNavigate();
  const { persona, run } = useSession();
  const c = s.claims[id];
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  if (!c) return <NotFound what="claim" />;
  const m = s.members[c.memberId], scheme = s.schemes[c.schemeId], prov = s.providers[c.providerId];
  const bal = remainingBalance(s, c);
  const allowedAmt = Math.min(c.billed, c.tariff, bal.remaining || c.tariff);
  const A = amount ?? allowedAmt;
  const canDecide = (can(persona.role, 'claim.decide') || can(persona.role, 'claim.decide.high')) && OPEN.includes(c.status);
  const over = persona.role === 'claims' && A > CLAIMS_AUTHORITY_LIMIT;
  const w = waiting(s, m, c.serviceDate).find((x) => x.benefit === c.benefit);
  const go = (d: 'approve' | 'decline' | 'refer') => { if (run((st, a, t) => decideClaim(st, a, c.id, d, A, note, t), d === 'refer' ? 'Referred to management' : d === 'decline' ? 'Claim declined' : 'Claim approved')) nav('/claims'); };
  return (
    <div className="page">
      <PageHeader title={<>{c.diagnosis} <span className="subtle">for {m.name}</span></>} meta={<><span className="mono">{c.id}</span><ClaimBadge claim={c} /><BandBadge score={c.score} /></>}
        description={`${prov.name} · ${date(c.serviceDate)} · ${benefitLabel(c.benefit)} · invoice ${c.invoiceNo}`} />
      {c.referredTo ? <Callout tone="warning" title="Referred to management">{c.decisionNote || 'Above the claims officer authority.'}</Callout> : null}
      {c.decidedBy ? <Callout tone={c.status === 'declined' ? 'info' : 'tip'} title={`${c.status === 'declined' ? 'Declined' : 'Approved'} by ${c.decidedBy} on ${dateTime(c.decidedAt)}`}>{c.approved ? `${kes(c.approved)} of ${kes(c.billed)}. ` : ''}{c.decisionNote ?? ''}</Callout> : null}
      <TwoCol
        main={<>
          <Panel title="Rules triggered" description="Each rule adds weight to the score. High (50 and over) is held for investigation; medium (20 and over) goes to review.">
            {c.hits.length ? (
              <table className="simple-table"><tbody>{c.hits.map((h) => <tr key={h.rule}><td className="mono">{h.rule}</td><td><strong>{h.title}</strong><br /><span className="muted">{h.reason}</span></td><td className="r num">+{h.weight}</td></tr>)}</tbody>
                <tfoot><tr><th colSpan={2}>Score</th><th className="r num">{c.score}</th></tr></tfoot></table>
            ) : <p className="hint">No rules triggered.</p>}
          </Panel>
          <Panel title="Member and cover">
            <DescriptionList columns={2} items={[
              { label: 'Member', value: <IdLink to={`/members/${m.id}`}>{m.name}</IdLink> }, { label: 'Member number', value: m.id, mono: true },
              { label: 'Scheme', value: <IdLink to={`/policies/${scheme.id}`}>{scheme.name}</IdLink> }, { label: 'Entry date', value: date(m.entryDate) },
              { label: `${benefitLabel(c.benefit)} waiting`, value: w ? (w.clear ? 'Served' : `Until ${date(w.from)}`) : 'Not covered' },
              { label: `${benefitLabel(c.benefit)} left for the family`, value: bal.limit ? `${kes(bal.remaining)} of ${kes(bal.limit)}` : 'Not covered' },
            ]} />
          </Panel>
        </>}
        rail={<Panel title="Amounts">
          <table className="simple-table"><tbody>
            <tr><td>Billed</td><td className="r num">{kes(c.billed)}</td></tr>
            <tr><td>Agreed tariff ({c.icd10})</td><td className="r num">{kes(c.tariff)}</td></tr>
            <tr><td>Benefit left</td><td className="r num">{kes(bal.remaining)}</td></tr>
            <tr><th>Payable, at most</th><th className="r num">{kes(allowedAmt)}</th></tr>
          </tbody></table>
          {canDecide ? (
            <div className="stack" style={{ gap: 'var(--space-4)', marginTop: 'var(--space-5)' }}>
              <TextField label="Amount to approve" type="number" prefix="KES" value={A} onChange={(e) => setAmount(Number(e.target.value) || 0)} hint={over ? `Above your ${kes(CLAIMS_AUTHORITY_LIMIT)} authority: refer it.` : undefined} />
              <TextArea label="Note" hint="Required to decline. The member and provider see it, so write it plainly." rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="row row--wrap">
                <Button disabled={over} icon="check" onClick={() => go('approve')}>{A < c.billed ? 'Approve in part' : 'Approve'}</Button>
                {persona.role === 'claims' ? <Button variant="secondary" onClick={() => go('refer')}>Refer</Button> : null}
                <Button variant="danger" onClick={() => go('decline')}>Decline</Button>
              </div>
            </div>
          ) : null}
        </Panel>}
      />
    </div>
  );
}

const signedPct = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))}%`;

export function FraudPage() {
  const s = useLedger();
  const nav = useNavigate();
  const now = useNow(60_000);
  const bench = useMemo(() => providerBenchmarks(s, now), [s, now]);
  const flagged = Object.values(s.claims).filter((c) => c.score >= 20).sort((a, b) => b.score - a.score);
  const byRule = RULE_CATALOGUE.map((r) => ({ ...r, n: flagged.filter((c) => c.hits.some((h) => h.rule === r.id)).length }));
  const byProvider = Object.values(s.providers).map((p) => ({ ...p, n: flagged.filter((c) => c.providerId === p.id).length, all: Object.values(s.claims).filter((c) => c.providerId === p.id).length })).filter((p) => p.n).sort((a, b) => b.n - a.n);
  return (
    <div className="page">
      <PageHeader title="Fraud flags" description="Claims scoring 20 or more, the rules that fired and the providers behind them. Patterns here are planted in the synthetic data." />
      <TwoCol
        main={<Panel flush>
          <DataTable rows={flagged} onRowClick={(c) => nav(`/claims/${c.id}`)} empty="No flagged claims."
            columns={[
              { key: 'id', header: 'Claim', render: (c) => <div className="cell-title"><strong className="mono">{c.id}</strong><span>{s.members[c.memberId].name} · {s.schemes[c.schemeId].name}</span></div> },
              { key: 'p', header: 'Provider', render: (c) => s.providers[c.providerId].name, muted: true, truncate: true },
              { key: 'b', header: 'Billed', align: 'right', render: (c) => <span className="num">{kes(c.billed)}</span> },
              { key: 'r', header: 'Rules', render: (c) => <div className="row row--wrap">{c.hits.map((h) => <Badge key={h.rule} tone="neutral">{h.rule}</Badge>)}</div> },
              { key: 'sc', header: 'Score', render: (c) => <BandBadge score={c.score} /> },
              { key: 'st', header: 'Status', render: (c) => <ClaimBadge claim={c} /> },
            ]} />
        </Panel>}
        rail={<>
          <Panel title="By rule">
            <table className="simple-table"><tbody>{byRule.map((r) => <tr key={r.id}><td className="mono">{r.id}</td><td>{r.title}<br /><small className="muted">{r.action} · +{r.weight}</small></td><td className="r num">{r.n}</td></tr>)}</tbody></table>
          </Panel>
          <Panel title="By provider">
            {byProvider.length ? <table className="simple-table"><tbody>{byProvider.map((p) => <tr key={p.id}><td>{p.name}<br /><small className="muted">Tier {p.tier} · {p.county}</small></td><td className="r num">{p.n} of {p.all}</td></tr>)}</tbody></table> : <p className="hint">None.</p>}
          </Panel>
        </>}
      />
      <Panel title="Provider benchmarks, last 12 months" flush
        description="Each provider's cost per claim against what other providers bill for the same diagnoses, with large claims left out. Rules check one claim; this looks for a pattern across many. A signal is a reason to look, not a finding.">
        <DataTable rows={bench.rows} rowKey={(r) => r.id} empty="No claims in the last 12 months."
          columns={[
            { key: 'p', header: 'Provider', render: (r) => <div className="cell-title"><strong>{r.name}</strong><span>Tier {r.tier} · {r.county}</span></div> },
            { key: 'c', header: 'Claims', align: 'right', render: (r) => <span className="num">{r.claims}</span> },
            { key: 'v', header: 'Visits per member', align: 'right', render: (r) => <span className="num">{r.visitsPerMember.toFixed(2)}</span> },
            { key: 'x', header: 'Cost vs peers', align: 'right', render: (r) => r.costIndex === null ? <span className="muted">No peers</span>
              : r.costIndex >= BENCHMARK_COST_SIGNAL ? <Badge tone="warning">{signedPct(r.costIndex - 1)}</Badge> : <span className="num">{signedPct(r.costIndex - 1)}</span> },
            { key: 't', header: 'Above tariff', align: 'right', render: (r) => <span className="num">{r.aboveTariff}</span> },
            { key: 's', header: 'Signals', width: '40%', render: (r) => r.signals.length ? <ul className="signal-list">{r.signals.map((x) => <li key={x}>{x}</li>)}</ul> : <span className="muted">None</span> },
          ]} />
        <p className="hint pad">Across the book, members see the same provider {bench.bookVisitsPerMember.toFixed(2)} times a year on average.</p>
      </Panel>
    </div>
  );
}
