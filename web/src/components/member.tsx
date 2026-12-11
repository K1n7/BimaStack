// A member's cover: who they are, waiting periods, balances and claims. Shared by the member search, the policy and the portals.
import { Badge, DescriptionList, StatusChip, UsageMeter } from '../ui';
import type { State } from '../domain/ledger';
import type { LifecycleStatus, Member } from '../domain/types';
import { BENEFIT_HEADS } from '../domain/types';
import { PLANS, ageAt, benefitLabel, daysBetween } from '../domain/rating';
import { remainingBalance } from '../domain/fraud';
import { ClaimBadge, IdLink, relationLabel } from './common';
import { date, kes, todayIso } from '../lib/format';

export function planOf(s: State, m: Member) {
  const scheme = s.schemes[m.schemeId];
  const cat = scheme.categories.find((c) => c.id === m.categoryId) ?? scheme.categories[0];
  return { scheme, cat, plan: PLANS[cat.plan] };
}

export function waiting(s: State, m: Member, onDate = todayIso()) {
  const { plan } = planOf(s, m);
  return BENEFIT_HEADS.filter((b) => plan.limits[b] > 0).map((b) => {
    const served = Math.max(0, daysBetween(m.entryDate, onDate));
    const need = plan.waitingDays[b];
    return { benefit: b, need, served, clear: served >= need, from: new Date(Date.parse(m.entryDate) + need * 86_400_000).toISOString().slice(0, 10) };
  });
}

export function MemberCover({ s, m, now, links = true, showClaims = true }: { s: State; m: Member; now: number; links?: boolean; showClaims?: boolean }) {
  const { scheme, cat, plan } = planOf(s, m);
  const fam = Object.values(s.members).filter((x) => x.principalId === m.principalId && x.id !== m.id);
  const claims = Object.values(s.claims).filter((c) => c.memberId === m.id).sort((a, b) => b.serviceDate.localeCompare(a.serviceDate));
  const w = waiting(s, m);
  return (
    <div className="stack" style={{ gap: 'var(--space-6)' }}>
      <DescriptionList columns={2} items={[
        { label: 'Member number', value: m.id, mono: true },
        { label: 'Status', value: <StatusChip status={m.status as LifecycleStatus} endsAt={m.failsafe?.endsAt} now={now} size="sm" /> },
        { label: 'Scheme', value: links ? <IdLink to={`/policies/${scheme.id}`}>{scheme.name}</IdLink> : scheme.name },
        { label: 'Category', value: `${cat.name} · ${plan.name}` },
        { label: 'Relation', value: relationLabel(m.relation) },
        { label: 'Age', value: `${ageAt(m.dob, todayIso())} (born ${date(m.dob)})` },
        { label: 'Entry date', value: date(m.entryDate) },
        { label: 'Cover', value: m.endDate ? `Ends ${date(m.endDate)}` : `To ${date(scheme.endDate)}` },
      ]} />
      {m.declaredConditions.length ? <p className="hint">Declared at entry: {m.declaredConditions.join(', ')}.</p> : null}
      <section>
        <h3 className="section">Benefit balances, this policy year</h3>
        <div className="balances">
          {BENEFIT_HEADS.filter((b) => plan.limits[b] > 0).map((b) => {
            const bal = remainingBalance(s, { memberId: m.id, benefit: b, id: '' });
            return <UsageMeter key={b} label={`${benefitLabel(b)}, shared by the family`} used={bal.used} limit={bal.limit} />;
          })}
        </div>
      </section>
      <section>
        <h3 className="section">Waiting periods</h3>
        <table className="simple-table"><tbody>
          {w.map((x) => <tr key={x.benefit}><td>{benefitLabel(x.benefit)}</td><td className="r muted">{x.need ? `${x.need} days` : 'None'}</td><td className="r">{x.clear ? <Badge tone="success" icon="check">Clear</Badge> : <Badge tone="warning" icon="clock">From {date(x.from)}</Badge>}</td></tr>)}
        </tbody></table>
        <p className="hint">The waiting clock runs from the entry date and does not reset on a category move or renewal.</p>
      </section>
      {fam.length ? (
        <section>
          <h3 className="section">Family</h3>
          <table className="simple-table"><tbody>{fam.map((f) => <tr key={f.id}><td>{links ? <IdLink to={`/members/${f.id}`}>{f.name}</IdLink> : f.name}</td><td className="muted">{relationLabel(f.relation)}</td><td className="r"><StatusChip status={f.status as LifecycleStatus} endsAt={f.failsafe?.endsAt} now={now} size="sm" /></td></tr>)}</tbody></table>
        </section>
      ) : null}
      {showClaims ? (
        <section>
          <h3 className="section">Claims</h3>
          {claims.length ? (
            <table className="simple-table"><tbody>{claims.slice(0, 12).map((c) => (
              <tr key={c.id}><td>{links ? <IdLink to={`/claims/${c.id}`}>{c.id}</IdLink> : <span className="mono">{c.id}</span>}<small> · {date(c.serviceDate)}</small></td><td>{c.diagnosis}</td><td className="r num">{kes(c.approved ?? c.billed)}</td><td className="r"><ClaimBadge claim={c} /></td></tr>
            ))}</tbody></table>
          ) : <p className="hint">No claims this year.</p>}
        </section>
      ) : null}
    </div>
  );
}
