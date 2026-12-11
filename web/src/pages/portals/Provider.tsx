// A hospital's front desk: verify, submit and track claims. Scoped to one provider.
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Callout, DataTable, DateField, PageHeader, Panel, SelectField, TextField } from '../../ui';
import { store, useLedger, useSession } from '../../app/ledger';
import { TARIFF, submitClaim } from '../../domain/commands';
import { onCover } from '../../domain/analytics';
import { BandBadge, ClaimBadge } from '../../components/common';
import { date, kes, todayIso } from '../../lib/format';

export function ProviderSubmit() {
  const s = useLedger();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { persona, run } = useSession();
  const [memberId, setMember] = useState(sp.get('member') ?? '');
  const [icd, setIcd] = useState('J06.9');
  const [day, setDay] = useState(todayIso());
  const [billed, setBilled] = useState<number>(TARIFF['J06.9'].tariff);
  const [inv, setInv] = useState('');
  const m = s.members[memberId.trim().toUpperCase()];
  const send = () => {
    const before = new Set(Object.keys(s.claims));
    if (run((st, a, t) => submitClaim(st, a, { providerId: persona.scope!, memberId: memberId.trim().toUpperCase(), icd10: icd, serviceDate: day, billed, invoiceNo: inv }, t), 'Claim submitted')) {
      const id = Object.keys(store.state.claims).find((k) => !before.has(k));
      nav(`/provider/claims${id ? `?new=${id}` : ''}`);
    }
  };
  return (
    <div className="page page--narrow">
      <PageHeader title="Submit a claim" description={`As ${s.providers[persona.scope!].name}. Verify the member first; the claim is checked the moment you send it.`} />
      <Panel>
        <div className="stack" style={{ gap: 'var(--space-5)' }}>
          <TextField label="Member number" mono value={memberId} onChange={(e) => setMember(e.target.value)} hint={m ? `${m.name} · ${onCover(m) ? 'on cover' : 'not on cover'}` : memberId ? 'No member with that number' : 'From the member card'} />
          <SelectField label="Diagnosis" value={icd} onChange={(e) => { setIcd(e.target.value); setBilled(TARIFF[e.target.value].tariff); }} options={Object.values(TARIFF).map((t) => ({ value: t.code, label: `${t.code} · ${t.diagnosis} · tariff ${kes(t.tariff)}` }))} />
          <DateField label="Date of service" value={day} max={todayIso()} onChange={(e) => setDay(e.target.value)} />
          <TextField label="Amount billed" type="number" prefix="KES" width="medium" value={billed} onChange={(e) => setBilled(Number(e.target.value) || 0)} hint={billed > TARIFF[icd].tariff * 1.1 ? 'More than 10% over the agreed tariff. The claim will be flagged for review.' : undefined} />
          <TextField label="Your invoice number" value={inv} onChange={(e) => setInv(e.target.value)} />
          {m && !onCover(m) ? <Callout tone="danger">This member is not on cover. The claim will be routed as ineligible.</Callout> : null}
          <div className="row row--end"><Button icon="check" disabled={!m || !inv.trim()} onClick={send}>Submit claim</Button></div>
        </div>
      </Panel>
    </div>
  );
}

export function ProviderClaims() {
  const s = useLedger();
  const [sp] = useSearchParams();
  const { persona } = useSession();
  const claims = Object.values(s.claims).filter((c) => c.providerId === persona.scope).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const fresh = sp.get('new') ? s.claims[sp.get('new')!] : undefined;
  return (
    <div className="page">
      <PageHeader title="Our claims" description="Everything you have submitted, newest first." />
      {fresh ? <Callout tone={fresh.score >= 20 ? 'warning' : 'tip'} title={`${fresh.id} received`}>{fresh.score >= 20 ? 'It has gone to review because a check needs a closer look. You will see the outcome here.' : 'It passed the automatic checks and is with the claims team.'}</Callout> : null}
      <Panel flush>
        <DataTable rows={claims.slice(0, 100)}
          columns={[
            { key: 'id', header: 'Claim', mono: true, render: (c) => c.id },
            { key: 'i', header: 'Invoice', mono: true, render: (c) => c.invoiceNo, muted: true },
            { key: 'm', header: 'Member', render: (c) => s.members[c.memberId].name },
            { key: 'd', header: 'Service', render: (c) => `${date(c.serviceDate)} · ${c.diagnosis}`, muted: true },
            { key: 'b', header: 'Billed', align: 'right', render: (c) => <span className="num">{kes(c.billed)}</span> },
            { key: 'a', header: 'Approved', align: 'right', render: (c) => <span className="num">{c.approved != null ? kes(c.approved) : '—'}</span> },
            { key: 'sc', header: 'Checks', render: (c) => <BandBadge score={c.score} /> },
            { key: 's', header: 'Status', render: (c) => <ClaimBadge claim={c} /> },
          ]} />
      </Panel>
    </div>
  );
}
