import { useNavigate } from 'react-router-dom';
import { EmptyState, PageHeader, Panel } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { allowed } from '../app/nav';
import { ClaimBadge, RecordChip, SchemeChip } from '../components/common';
import { useParam, matches } from '../lib/hooks';
import { kes } from '../lib/format';

/** One box for policies, members, claims and quotes. Results respect what the role may open. */
export function SearchPage() {
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const { persona } = useSession();
  const [q] = useParam('q');
  const t = q.trim();
  const may = (p: string) => allowed(persona.role, p);
  const schemes = t.length < 2 ? [] : Object.values(s.schemes).filter((x) => matches(t, x.name, x.id)).slice(0, 8);
  const members = t.length < 2 || !may('/members') ? [] : Object.values(s.members).filter((x) => matches(t, x.name, x.id)).slice(0, 8);
  const claims = t.length < 2 || !may('/claims') ? [] : Object.values(s.claims).filter((x) => matches(t, x.id, x.invoiceNo)).slice(0, 8);
  const quotes = t.length < 2 || !may('/quotes') ? [] : Object.values(s.quotes).filter((x) => matches(t, x.schemeName, x.id)).slice(0, 8);
  const none = !schemes.length && !members.length && !claims.length && !quotes.length;
  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => <Panel title={title} flush><ul className="result-list">{children}</ul></Panel>;
  return (
    <div className="page page--narrow">
      <PageHeader title={t ? `Results for “${t}”` : 'Search'} description="Policies, members, claims and quotes." />
      {t.length < 2 ? <EmptyState icon="search" title="Type at least two letters in the search box" /> : none ? <EmptyState icon="search" title="Nothing matches" description="Try a policy number, a member number or part of a name." /> : null}
      {schemes.length ? <Section title="Policies">{schemes.map((x) => <li key={x.id}><button onClick={() => nav(`/policies/${x.id}`)}><span><strong>{x.name}</strong><small className="mono">{x.id}</small></span><SchemeChip scheme={x} now={now} size="sm" /></button></li>)}</Section> : null}
      {members.length ? <Section title="Members">{members.map((x) => <li key={x.id}><button onClick={() => nav(`/members/${x.id}`)}><span><strong>{x.name}</strong><small className="mono">{x.id} · {s.schemes[x.schemeId].name}</small></span><RecordChip rec={x} now={now} size="sm" /></button></li>)}</Section> : null}
      {claims.length ? <Section title="Claims">{claims.map((x) => <li key={x.id}><button onClick={() => nav(`/claims/${x.id}`)}><span><strong className="mono">{x.id}</strong><small>{s.members[x.memberId].name} · {kes(x.billed)}</small></span><ClaimBadge claim={x} /></button></li>)}</Section> : null}
      {quotes.length ? <Section title="Quotes">{quotes.map((x) => <li key={x.id}><button onClick={() => nav(`/quotes/${x.id}`)}><span><strong>{x.schemeName}</strong><small className="mono">{x.id}</small></span><small>{kes(x.premium)}</small></button></li>)}</Section> : null}
    </div>
  );
}
