import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Callout, DataTable, EmptyState, PageHeader, Panel } from '../ui';
import { store, useLedger, useNow, useSession } from '../app/ledger';
import { allowed } from '../app/nav';
import { ClaimBadge, RecordChip, SchemeChip } from '../components/common';
import { useParam, matches } from '../lib/hooks';
import { date, kes, pct } from '../lib/format';
import { decodeFilters, describe, encodeFilters, parseQuestion, runSearch, validateQuery, vocabulary, type Entity, type Filter, type ParsedQuery, type SearchResult } from '../domain/nl-search';
import { latestAiRecord, recordAiSuggestion, resolveAiSuggestion } from '../domain/commands';
import { FilterBar } from '../components/search-filters';
import { MODEL_NAME, assistantStatus, suggestQuery, type AssistantStatus } from '../lib/assist';
import { benefitLabel } from '../domain/rating';

const ENTITY_PATH: Record<Entity, string> = { schemes: '/policies', claims: '/claims', members: '/members' };
const ENTITY_WORD: Record<Entity, [string, string]> = { schemes: ['scheme', 'schemes'], claims: ['claim', 'claims'], members: ['member', 'members'] };
const EXAMPLES: [Entity, string][] = [
  ['schemes', 'SME schemes renewing next month above 70%'],
  ['schemes', 'schemes at risk'],
  ['schemes', 'micro schemes by Pwani Brokers that are losing money'],
  ['claims', 'open inpatient claims over 100k'],
  ['claims', 'flagged outpatient claims last 30 days'],
  ['members', 'children under 5 in transport schemes'],
];

/**
 * One box for policies, members, claims and quotes. A name or ID finds records as before; a question such as
 * "SME schemes renewing next month above 70%" is read into filters the person can see and change: tick or untick
 * values, set ranges and dates, add or remove filters (AN-08). Edited filters live in the address bar.
 * Results respect what the role may open.
 */
export function SearchPage() {
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const { persona, run, actor } = useSession();
  const [q] = useParam('q');
  const t = q.trim();
  const may = (p: string) => allowed(persona.role, p);
  const vocab = useMemo(() => vocabulary(s), [s]);
  const parsed = useMemo(() => (t.length < 2 ? null : parseQuestion(t, s, now, persona.role === 'underwriter' ? persona.name : undefined, vocab)), [t, s, now, persona, vocab]);
  const [byAi, setByAi] = useState<ParsedQuery | null>(null);
  const [edited, setEdited] = useParam('f');
  const aiRecord = useRef<string | undefined>(undefined);
  const [ai, setAi] = useState<{ status: AssistantStatus; busy: boolean; progress: number | null; message: string }>({ status: 'unavailable', busy: false, progress: null, message: '' });
  useEffect(() => { let live = true; assistantStatus().then((status) => live && setAi((a) => ({ ...a, status }))); return () => { live = false; }; }, []);
  useEffect(() => { setByAi(null); setAi((a) => ({ ...a, busy: false, progress: null, message: '' })); }, [t]);

  const reading = byAi ?? parsed;
  // Filters the person has changed by hand win over the reading of the question, once checked.
  const handFilters = useMemo(() => (reading && edited ? decodeFilters(edited, reading.entity, s, vocab) : null), [reading, edited, s, vocab]);
  const question = !!reading && (!!byAi || !!handFilters || reading.filters.some((f) => f.field !== 'text'));
  const filters = handFilters ?? reading?.filters ?? [];
  const setFilters = (next: Filter[]) => {
    // The first change to filters the on-device AI proposed is recorded against its suggestion.
    if (byAi && aiRecord.current && store.state.aiRecords[aiRecord.current]?.outcome === 'shown') {
      const id = aiRecord.current;
      run((st, a, t2) => resolveAiSuggestion(st, a, id, 'edited', 'Filters changed by hand.', t2), undefined, { quiet: true });
    }
    setEdited(encodeFilters(next));
  };
  const permitted = reading ? may(ENTITY_PATH[reading.entity]) : false;
  const result = useMemo<SearchResult | null>(() => (question && reading && permitted ? runSearch(s, { entity: reading.entity, filters }, now) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [question, reading, permitted, s, now, edited]);

  const askAi = async () => {
    setAi((a) => ({ ...a, busy: true, progress: null, message: '' }));
    try {
      const raw = await suggestQuery(t, {
        counties: vocab.counties, industries: vocab.industries, underwriters: vocab.underwriters,
        intermediaries: vocab.intermediaries.map((x) => x.name), providers: vocab.providers.map((x) => x.name), schemes: vocab.schemes.map((x) => x.name),
      }, new Date(now).toISOString().slice(0, 10), (p) => setAi((a) => ({ ...a, progress: p })));
      const v = validateQuery(raw, s, vocab);
      if (v && v.filters.length) {
        setByAi(v); setEdited(''); setAi((a) => ({ ...a, busy: false, status: 'available', message: '' }));
        run((st, a, when) => recordAiSuggestion(st, a, {
          feature: 'search_reading', model: MODEL_NAME, input: `Search question: “${t.slice(0, 200)}”`,
          output: `${v.entity[0].toUpperCase()}${v.entity.slice(1)} · ${v.filters.map((f) => { const d = describe(f, s, v.entity); return `${d.label}: ${d.value}`; }).join(' · ')}`, outcome: 'shown',
        }, when), undefined, { quiet: true });
        aiRecord.current = latestAiRecord(store.state, actor.name)?.id;
      }
      else setAi((a) => ({ ...a, busy: false, status: 'available', message: 'On-device AI could not read this question either. Try one of the examples below.' }));
    } catch {
      setAi((a) => ({ ...a, busy: false, message: 'On-device AI is not available right now.' }));
    }
  };

  // Plain search for names and IDs, as before.
  const keyword = !question && t.length >= 2;
  const schemes = keyword ? Object.values(s.schemes).filter((x) => matches(t, x.name, x.id)).slice(0, 8) : [];
  const members = keyword && may('/members') ? Object.values(s.members).filter((x) => matches(t, x.name, x.id)).slice(0, 8) : [];
  const claims = keyword && may('/claims') ? Object.values(s.claims).filter((x) => matches(t, x.id, x.invoiceNo)).slice(0, 8) : [];
  const quotes = keyword && may('/quotes') ? Object.values(s.quotes).filter((x) => matches(t, x.schemeName, x.id)).slice(0, 8) : [];
  const none = keyword && !schemes.length && !members.length && !claims.length && !quotes.length;
  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => <Panel title={title} flush><ul className="result-list">{children}</ul></Panel>;
  const unknown = reading?.unknown ?? [];
  const aiOffer = unknown.length && !byAi && ai.status !== 'unavailable';

  return (
    <div className={`page ${question ? '' : 'page--narrow'}`}>
      <PageHeader title={t ? `Results for “${t}”` : 'Search'} description={question ? 'Click a filter to change it: tick or untick values, set a range, or add another filter.' : 'Find a policy, member, claim or quote by name or number, or ask a question in plain words.'} />

      {t.length < 2 ? <Examples may={may} go={(x) => nav(`/search?q=${encodeURIComponent(x)}`)} /> : null}

      {question && reading ? (
        <div className="nl-reading">
          <div className="nl-reading__chips">
            <span className="nl-reading__label">Looking for</span>
            <Badge tone="neutral">{ENTITY_WORD[reading.entity][1]}</Badge>
            <FilterBar entity={reading.entity} filters={filters} onChange={setFilters} />
            {reading.by === 'assistant' ? <Badge tone="info">Read by on-device AI · check the filters</Badge> : null}
            {handFilters ? <button type="button" className="link-button nl-reading__reset" onClick={() => setEdited('')}>Back to how the question was read</button> : null}
          </div>
          {unknown.length && !byAi ? <p className="hint">Not used: “{unknown.join(' ')}”. {ai.status === 'unavailable' ? 'Remove a filter or rephrase if the results are not what you meant.' : ''}</p> : null}
        </div>
      ) : null}

      {aiOffer ? (
        <div className="nl-ai">
          <Button variant="secondary" icon="lightbulb" disabled={ai.busy} onClick={askAi}>{ai.busy ? (ai.progress !== null && ai.progress < 1 ? `Downloading model ${Math.round(ai.progress * 100)}%` : 'Reading with on-device AI…') : 'Read this question with on-device AI'}</Button>
          <span className="hint">Runs in this browser; the question is not sent anywhere.{ai.status === 'downloadable' ? ' The first use downloads Chrome’s built-in model.' : ''}</span>
        </div>
      ) : null}
      {ai.message ? <p className="hint" role="status">{ai.message}</p> : null}

      {question && reading && !permitted ? (
        <Callout tone="info" title={`Your role cannot search ${ENTITY_WORD[reading.entity][1]}`}>Ask about something your role can open, or use a policy or claim number.</Callout>
      ) : null}
      {result ? results(result, !!handFilters) : null}

      {none ? <>
        <EmptyState icon="search" title="Nothing matches" description={unknown.length ? `No record has “${unknown.join(' ')}” in its name or number, and the question could not be read. Try a number, part of a name, or a question like those below.` : 'Try a policy number, a member number, part of a name, or a question like those below.'} />
        <Examples may={may} go={(x) => nav(`/search?q=${encodeURIComponent(x)}`)} />
      </> : null}
      {schemes.length ? <Section title="Policies">{schemes.map((x) => <li key={x.id}><button onClick={() => nav(`/policies/${x.id}`)}><span><strong>{x.name}</strong><small className="mono">{x.id}</small></span><SchemeChip scheme={x} now={now} size="sm" /></button></li>)}</Section> : null}
      {members.length ? <Section title="Members">{members.map((x) => <li key={x.id}><button onClick={() => nav(`/members/${x.id}`)}><span><strong>{x.name}</strong><small className="mono">{x.id} · {s.schemes[x.schemeId].name}</small></span><RecordChip rec={x} now={now} size="sm" /></button></li>)}</Section> : null}
      {claims.length ? <Section title="Claims">{claims.map((x) => <li key={x.id}><button onClick={() => nav(`/claims/${x.id}`)}><span><strong className="mono">{x.id}</strong><small>{s.members[x.memberId].name} · {kes(x.billed)}</small></span><ClaimBadge claim={x} /></button></li>)}</Section> : null}
      {quotes.length ? <Section title="Quotes">{quotes.map((x) => <li key={x.id}><button onClick={() => nav(`/quotes/${x.id}`)}><span><strong>{x.schemeName}</strong><small className="mono">{x.id}</small></span><small>{kes(x.premium)}</small></button></li>)}</Section> : null}
    </div>
  );

  function results(result: SearchResult, filtered: boolean) {
    const [one, many] = ENTITY_WORD[result.entity];
    const title = `${result.total.toLocaleString('en-KE')} ${result.total === 1 ? one : many}${result.total > result.rows.length ? `, showing the first ${result.rows.length}` : ''}`;
    const empty = filtered ? 'Nothing matches these filters. Untick a value or remove a filter to widen the search.' : 'Nothing in the book matches all of these filters. Open one to change it, or remove it to widen the search.';
    if (result.entity === 'schemes') return (
      <Panel title={title} flush>
        <DataTable rows={result.rows} rowKey={(r) => r.id} onRowClick={(r) => nav(`/policies/${r.id}`)} empty={empty}
          columns={[
            { key: 'n', header: 'Scheme', render: (r) => <div className="cell-title"><strong>{r.name}</strong><span>{r.segment} · {r.industry} · {r.county}</span></div> },
            { key: 'u', header: 'Underwriter', render: (r) => r.underwriter, muted: true },
            { key: 'l', header: 'Lives', align: 'right', render: (r) => <span className="num">{r.lives}</span> },
            { key: 'p', header: 'Premium', align: 'right', render: (r) => <span className="num">{kes(r.premium)}</span> },
            { key: 'lr', header: 'Loss ratio', align: 'right', render: (r) => <span className="num">{r.lossRatio === null ? '—' : pct(r.lossRatio)}{r.projected !== null ? <small className="muted"> → {pct(r.projected, 0)}</small> : null}</span> },
            { key: 'r', header: 'Renews', render: (r) => <span>{date(r.endDate)}{r.daysToRenewal >= 0 ? <small className="muted"> · {r.daysToRenewal} days</small> : null}</span> },
            { key: 's', header: 'Status', render: (r) => <SchemeChip scheme={s.schemes[r.id]} now={now} size="sm" /> },
          ]} />
      </Panel>
    );
    if (result.entity === 'claims') return (
      <Panel title={title} flush>
        <DataTable rows={result.rows} rowKey={(r) => r.id} onRowClick={(r) => nav(`/claims/${r.id}`)} empty={empty}
          columns={[
            { key: 'c', header: 'Claim', render: (r) => <div className="cell-title"><strong className="mono">{r.id}</strong><span>{r.memberName} · {r.schemeName}</span></div> },
            { key: 'p', header: 'Provider', render: (r) => r.providerName, muted: true },
            { key: 'b', header: 'Benefit', render: (r) => benefitLabel(r.benefit) },
            { key: 'd', header: 'Treated', render: (r) => date(r.serviceDate), muted: true },
            { key: 'a', header: 'Billed', align: 'right', render: (r) => <span className="num">{kes(r.billed)}</span> },
            { key: 'sc', header: 'Score', align: 'right', render: (r) => <span className="num">{r.score}</span> },
            { key: 's', header: 'Status', render: (r) => <ClaimBadge claim={s.claims[r.id]} /> },
          ]} />
      </Panel>
    );
    return (
      <Panel title={title} flush>
        <DataTable rows={result.rows} rowKey={(r) => r.id} onRowClick={(r) => nav(`/members/${r.id}`)} empty={empty}
          columns={[
            { key: 'm', header: 'Member', render: (r) => <div className="cell-title"><strong>{r.name}</strong><span className="mono">{r.id}</span></div> },
            { key: 's', header: 'Scheme', render: (r) => r.schemeName, muted: true },
            { key: 'r', header: 'Relationship', render: (r) => r.relation },
            { key: 'a', header: 'Age', align: 'right', render: (r) => <span className="num">{r.age}</span> },
            { key: 'x', header: 'Sex', render: (r) => r.sex },
            { key: 'c', header: 'Cover', render: (r) => <RecordChip rec={s.members[r.id]} now={now} size="sm" /> },
          ]} />
      </Panel>
    );
  }
}

function Examples({ may, go }: { may: (p: string) => boolean; go: (q: string) => void }) {
  const list = EXAMPLES.filter(([e]) => may(ENTITY_PATH[e]));
  return (
    <Panel title="Ask in plain words" description="Type a name or number to find a record, or a question like these. You will see how it was read as filters, and can change any of them.">
      <ul className="nl-examples">{list.map(([, x]) => <li key={x}><button className="link-button" onClick={() => go(x)}>{x}</button></li>)}</ul>
    </Panel>
  );
}
