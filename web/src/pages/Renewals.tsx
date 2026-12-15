import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Callout, DataTable, DescriptionList, FilterTabs, MetricTile, PageHeader, Panel, TextArea, TextField } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { daysToExpiry, displayStatus, schemeExperience } from '../domain/analytics';
import { approvedRenewalDiscount, renewalProposal, renewScheme, requestRenewalDiscount } from '../domain/commands';
import { ApprovalActions } from '../components/pricing';
import { RULES, aPct } from '../domain/rating';
import { can } from '../domain/permissions';
import { Grid, NotFound, SchemeChip, TwoCol } from '../components/common';
import { date, kes, pct } from '../lib/format';
import { useParam } from '../lib/hooks';

export function RenewalsPage() {
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const { persona } = useSession();
  const [win, setWin] = useParam('within', '90');
  const rows = useMemo(() => Object.values(s.schemes)
    .filter((x) => persona.role !== 'intermediary' || x.intermediaryId === persona.scope)
    .filter((x) => ['live', 'failsafe'].includes(x.status) && daysToExpiry(x, now) <= Number(win) && daysToExpiry(x, now) >= -30)
    .map((x) => ({ ...x, days: daysToExpiry(x, now), exp: schemeExperience(s, x.id, now), rec: renewalProposal(s, x.id, now).rec }))
    .sort((a, b) => a.days - b.days), [s, now, win, persona]);
  const premium = rows.reduce((a, r) => a + r.exp.billed, 0);
  return (
    <div className="page">
      <PageHeader title={persona.role === 'intermediary' ? 'Renewals due' : 'Renewals'} description="Schemes whose policy year ends soon, with the loading their experience suggests."
        tabs={<FilterTabs value={win} onChange={setWin} items={[{ id: '30', label: 'Next 30 days' }, { id: '60', label: 'Next 60 days' }, { id: '90', label: 'Next 90 days' }, { id: '400', label: 'All live' }]} />} />
      <Grid cols={3}>
        <MetricTile label="Schemes" value={rows.length} sub={`${rows.filter((r) => r.renewedTo || r.status === 'failsafe' && r.failsafe?.kind === 'renewal').length} already renewed`} />
        <MetricTile label="Premium up for renewal" value={kes(premium)} />
        <MetricTile label="Suggesting a loading" value={rows.filter((r) => r.rec.loadingPct > 0).length} sub="Loss ratio above target, weighted for credibility" />
      </Grid>
      <Panel flush>
        <DataTable rows={rows} onRowClick={(r) => nav(can(persona.role, 'renew') ? `/renewals/${r.id}` : `/policies/${r.id}`)} rowLabel={(r) => r.name} empty="No schemes are due in this window."
          columns={[
            { key: 'n', header: 'Scheme', render: (r) => <div className="cell-title"><strong>{r.name}</strong><span className="mono">{r.id}</span></div> },
            { key: 'st', header: 'Status', render: (r) => <SchemeChip scheme={r} now={now} size="sm" /> },
            { key: 'd', header: 'Ends', render: (r) => `${date(r.endDate)} · ${r.days < 0 ? `${-r.days} days ago` : `${r.days} days`}`, muted: true },
            { key: 'l', header: 'Lives', align: 'right', render: (r) => r.exp.lives },
            { key: 'p', header: 'Premium', align: 'right', render: (r) => <span className="num">{kes(r.exp.billed)}</span> },
            { key: 'lr', header: 'Loss ratio', align: 'right', render: (r) => <span className={`num ${r.exp.lossRatio > 0.85 ? 'lr-high' : r.exp.lossRatio > 0.65 ? 'lr-mid' : ''}`}>{pct(r.exp.lossRatio)}</span> },
            { key: 'rec', header: 'Suggested', align: 'right', render: (r) => <span className="num">{r.rec.loadingPct > 0 ? '+' : ''}{r.rec.loadingPct}%</span> },
          ]} />
      </Panel>
    </div>
  );
}

export function RenewalWorkbench() {
  const { id = '' } = useParams();
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const { run, persona } = useSession();
  const scheme = s.schemes[id];
  const p = useMemo(() => (scheme ? renewalProposal(s, id, now) : null), [s, id, now, scheme]);
  const [loading, setLoading] = useState<number | null>(null);
  const [discount, setDiscount] = useState(scheme?.discountPct ?? 0);
  const [why, setWhy] = useState('');
  const [discWhy, setDiscWhy] = useState('');
  if (!scheme || !p) return <NotFound what="scheme" />;
  const mandate = RULES.underwriterDiscountMandatePct;
  const L = loading ?? p.rec.loadingPct;
  const approved = discount > mandate ? approvedRenewalDiscount(s, id, discount) : undefined;
  const requests = Object.values(s.approvals).filter((a) => a.kind === 'renewal_discount' && a.subjectId === id).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const pendingReq = requests.find((a) => a.status === 'pending');
  const lastDecided = requests.find((a) => a.status === 'approved' || a.status === 'rejected');
  const approvedTerms = lastDecided?.status === 'approved'
    ? lastDecided.terms ?? { loadingPct: 0, discountPct: (lastDecided.payload as { discountPct: number }).discountPct } : undefined;
  // Above the mandate, the discount rides on management's approval, and so does any loading it set.
  const floorTerms = discount > mandate && approved?.terms && approved.terms.loadingPct > 0 ? approved.terms : undefined;
  const setByManagement = !!approved?.terms && L === approved.terms.loadingPct;
  const needsApproval = discount > mandate && !approved;
  const newPremium = Math.round(p.base * (1 + L / 100) * (1 - discount / 100));
  const changed = L !== p.rec.loadingPct;
  const done = !!scheme.renewedTo || (scheme.status === 'failsafe' && scheme.failsafe?.kind === 'renewal');
  return (
    <div className="page">
      <PageHeader title={`Renew ${scheme.name}`} meta={<><span className="mono">{scheme.id}</span><SchemeChip scheme={scheme} now={now} /></>}
        description={`Current year ${date(scheme.startDate)} to ${date(scheme.endDate)}. The renewal starts ${date(p.nextStart)}.`} />
      {done ? <Callout tone="tip" title="Renewed">This scheme has been renewed. The renewal sits in a 12-hour failsafe window from when it was bound.</Callout> : null}
      {displayStatus(scheme, now) !== 'renewal' && !done ? <Callout tone="info">This scheme is not yet inside its 60-day renewal window. You can still prepare terms.</Callout> : null}
      {pendingReq && !done ? (
        <Callout tone="warning" title="Discount waiting for management">
          <div className="stack" style={{ gap: 'var(--space-2)' }}>
            <span>{pendingReq.summary} Raised by {pendingReq.requestedBy}{(pendingReq.payload as { reason?: string } | undefined)?.reason ? `: ${(pendingReq.payload as { reason: string }).reason}` : ''}.</span>
            <ApprovalActions approval={pendingReq} />
          </div>
        </Callout>
      ) : null}
      {!pendingReq && lastDecided && !done ? (
        <Callout tone={lastDecided.status === 'approved' ? 'tip' : 'info'} title={`Renewal discount ${lastDecided.status} by ${lastDecided.decidedBy}`}
          action={approvedTerms && (L !== approvedTerms.loadingPct || discount !== approvedTerms.discountPct) && can(persona.role, 'renew') ? { label: 'Use these terms', onClick: () => { setLoading(approvedTerms.loadingPct); setDiscount(approvedTerms.discountPct); } } : undefined}>
          {approvedTerms ? `You can renew at up to ${aPct(approvedTerms.discountPct)} discount${approvedTerms.loadingPct ? ` with at least ${aPct(approvedTerms.loadingPct)} loading` : ''}.` : `Renew within the ${mandate}% mandate.`}{lastDecided.decisionNote ? ` “${lastDecided.decisionNote}”` : ''}
        </Callout>
      ) : null}
      <TwoCol
        main={<>
          <Panel title="Experience this year">
            <Grid cols={3}>
              <MetricTile label="Earned premium" value={kes(p.exp.earned)} />
              <MetricTile label="Incurred" value={kes(p.exp.incurred)} sub={`IBNR ${kes(p.exp.ibnr)} included`} />
              <MetricTile label="Loss ratio" value={pct(p.exp.lossRatio)} sub={`Target ${pct(RULES.targetLossRatio, 0)}`} />
            </Grid>
          </Panel>
          <Panel title="Suggested loading" description="How the number is worked out, so you can explain it to the client.">
            <DescriptionList columns={2} items={[
              { label: 'Member-years', value: p.exp.memberYears.toFixed(1) }, { label: 'Credibility Z', value: p.rec.z.toFixed(2) },
              { label: 'Experience factor', value: p.rec.experienceFactor.toFixed(2) }, { label: 'Suggested loading', value: <strong>{p.rec.loadingPct > 0 ? '+' : ''}{p.rec.loadingPct}%</strong> },
            ]} />
            <p className="hint">{p.rec.basis} Large claims are capped at {kes(RULES.poolingThreshold)} each before rating.</p>
          </Panel>
        </>}
        rail={<Panel title="Renewal terms">
          <div className="stack" style={{ gap: 'var(--space-4)' }}>
            <TextField label="Loading" type="number" width="short" suffix="%" value={L} max={RULES.maxLoadingPct} onChange={(e) => setLoading(Number(e.target.value) || 0)}
              hint={floorTerms ? `At least ${floorTerms.loadingPct}%, as ${approved?.decidedBy} approved the discount. Capped at ${RULES.maxLoadingPct}%.` : `Suggested ${p.rec.loadingPct}%. Capped at ${RULES.maxLoadingPct}%.`}
              error={floorTerms && L < floorTerms.loadingPct ? `The approved discount needs at least ${aPct(floorTerms.loadingPct)} loading.` : undefined} />
            <TextField label="Discount" type="number" width="short" suffix="%" value={discount} onChange={(e) => setDiscount(Number(e.target.value) || 0)} hint={`Up to ${mandate}% on your authority; up to ${RULES.maxDiscountPct}% with management approval.`} />
            {needsApproval && can(persona.role, 'renew') && !done ? <TextArea label="Why this discount" rows={3} value={discWhy} onChange={(e) => setDiscWhy(e.target.value)} hint="Management sees this with the request." /> : null}
            {changed && !setByManagement ? <TextArea label="Why you changed the loading" rows={3} value={why} onChange={(e) => setWhy(e.target.value)} hint="Recorded on the audit log with the suggestion." /> : null}
            {changed && setByManagement ? <p className="hint">Loading set by {approved?.decidedBy} when approving the discount.</p> : null}
            <table className="simple-table"><tbody>
              <tr><td>{p.lives} lives at book rates</td><td className="r num">{kes(p.base)}</td></tr>
              <tr><td>Loading {L}%</td><td className="r num">{kes(p.base * L / 100)}</td></tr>
              <tr><td>Discount {discount}%</td><td className="r num">−{kes(p.base * (1 + L / 100) * discount / 100)}</td></tr>
              <tr><th>Renewal premium</th><th className="r num">{kes(newPremium)}</th></tr>
              <tr><td>This year</td><td className="r num muted">{kes(p.exp.billed)}</td></tr>
            </tbody></table>
            {can(persona.role, 'renew') && !done && needsApproval ? (
              <Button icon="arrow-up-right" block disabled={!discWhy.trim() || pendingReq?.payload !== undefined && (pendingReq.payload as { discountPct: number }).discountPct === discount}
                onClick={() => { if (run((st, a, t) => requestRenewalDiscount(st, a, id, L, discount, discWhy, t), 'Sent to management')) setDiscWhy(''); }}>
                Send discount for approval
              </Button>
            ) : null}
            {can(persona.role, 'renew') && !done && !needsApproval ? <Button icon="refresh" block disabled={(changed && !setByManagement && !why.trim()) || (!!floorTerms && L < floorTerms.loadingPct)} onClick={() => { if (run((st, a, t) => renewScheme(st, a, id, L, discount, why, t), 'Renewal bound')) nav(`/policies/${id}`); }}>Bind renewal</Button> : null}
          </div>
        </Panel>}
      />
    </div>
  );
}
