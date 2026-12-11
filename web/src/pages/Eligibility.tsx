import { useState } from 'react';
import { Badge, Button, Callout, EmptyState, PageHeader, Panel, TextField } from '../ui';
import { useLedger, useNow, useSession, store } from '../app/ledger';
import { logEligibility } from '../domain/commands';
import { onCover } from '../domain/analytics';
import { MemberCover } from '../components/member';
import { useNavigate } from 'react-router-dom';

/** PR-01 and CL-01: an exact lookup by member number, logged. No browsing the register from here. */
export function EligibilityPage() {
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const { persona, actor } = useSession();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<string | null | undefined>(undefined);
  const check = () => {
    const query = q.trim().toUpperCase();
    const m = s.members[query] ?? Object.values(s.members).find((x) => x.phone && x.phone.replace(/\s/g, '') === q.replace(/\s/g, ''));
    store.run(() => logEligibility(s, actor, m?.id ?? '', !!m, query));
    setFound(m ? m.id : null);
  };
  const m = found ? s.members[found] : undefined;
  const sample = Object.values(s.members).find((x) => x.status === 'live' && s.schemes[x.schemeId].status === 'live' && Object.values(s.members).filter((y) => y.principalId === x.principalId).length > 2);
  return (
    <div className="page page--narrow">
      <PageHeader title={persona.role === 'provider' ? 'Verify a member' : 'Eligibility check'} description="Enter the exact member number from the card. Every check is logged with who looked and when." />
      <Panel>
        <form className="row" onSubmit={(e) => { e.preventDefault(); check(); }}>
          <TextField label="Member number" mono value={q} onChange={(e) => { setQ(e.target.value); setFound(undefined); }} placeholder="MBR-118203" />
          <Button type="submit" icon="search" disabled={!q.trim()}>Check</Button>
        </form>
        {sample ? <p className="hint">Demo: try <button className="link-button" onClick={() => { setQ(sample.id); setFound(undefined); }}>{sample.id}</button></p> : null}
      </Panel>
      {found === null ? <EmptyState icon="ban" title="No member with that number" description="Check the card. Partial matches are not shown, to protect members' privacy." /> : null}
      {m ? (
        <Panel title={<>{m.name} {onCover(m) && ['live', 'failsafe', 'reversal'].includes(s.schemes[m.schemeId].status) ? <Badge tone="success" icon="check">On cover</Badge> : <Badge tone="danger" icon="ban">Not on cover</Badge>}</>}
          actions={persona.role === 'provider' && onCover(m) ? <Button icon="plus-circle" onClick={() => nav(`/provider/submit?member=${m.id}`)}>Submit a claim</Button> : undefined}>
          {s.schemes[m.schemeId].status === 'suspended' ? <Callout tone="danger" title="Scheme suspended">Cover is suspended for non-payment. Do not admit on credit.</Callout> : null}
          <MemberCover s={s} m={m} now={now} links={persona.role !== 'provider'} showClaims={persona.role !== 'provider'} />
        </Panel>
      ) : null}
    </div>
  );
}
