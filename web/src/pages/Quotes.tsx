import { useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ActionBar, Badge, Button, Callout, DataTable, DateField, DescriptionList, FilterTabs, FormSection, IconButton,
  OptionCard, PageHeader, Pagination, Panel, SearchField, SelectField, Stepper, StatusChip, TextArea, TextField,
} from '../ui';
import { store, useLedger, useSession } from '../app/ledger';
import { PLANS, RULES, aPct, checkCensus, rateCensus, benefitLabel, ageAt, ageBand, annualRate } from '../domain/rating';
import { createQuote, bindQuote, quoteDeclarations } from '../domain/commands';
import { QUOTE_COUNTIES, QUOTE_INDUSTRIES, readProposal, termText, type ProposalReading } from '../domain/underwriting';
import { censusRepeats, matchesFor } from '../domain/duplicates';
import { DeclarationEditor, SAMPLE_PROPOSAL, downloadSampleProposal, draftInput, draftProblem, emptyDraft, useAiOutcome, type DeclarationDraft } from '../components/declarations';
import { PdfReadError, readTextFile } from '../lib/pdf-read';
import type { Approval, CensusLine, PlanCode, Quote, Relation, Sex } from '../domain/types';
import { BENEFIT_HEADS } from '../domain/types';
import { can } from '../domain/permissions';
import { IdLink, NotFound, Row, Stack, TwoCol } from '../components/common';
import { CensusImport } from '../components/census-import';
import { ApprovalActions, PricingDrawer } from '../components/pricing';
import { date, dateTime, kes, todayIso } from '../lib/format';
import { matches, useParam, usePager } from '../lib/hooks';

const QUOTE_STATUS: Record<Quote['status'], { label: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' }> = {
  quoted: { label: 'Quoted', tone: 'info' }, pending: { label: 'Pending approval', tone: 'warning' }, bound: { label: 'Bound', tone: 'success' }, declined: { label: 'Declined', tone: 'neutral' },
};
export const QuoteBadge = ({ q }: { q: Quote }) => <Badge tone={QUOTE_STATUS[q.status].tone}>{QUOTE_STATUS[q.status].label}</Badge>;

export function QuotesPage() {
  const s = useLedger();
  const nav = useNavigate();
  const { persona } = useSession();
  const [tab, setTab] = useParam('status', 'open');
  const [q, setQ] = useParam('q');
  const scoped = Object.values(s.quotes).filter((x) => persona.role !== 'intermediary' || x.intermediaryId === persona.scope);
  const counts = { open: scoped.filter((x) => x.status === 'quoted' || x.status === 'pending').length, pending: scoped.filter((x) => x.status === 'pending').length, bound: scoped.filter((x) => x.status === 'bound').length, all: scoped.length };
  const rows = useMemo(() => scoped
    .filter((x) => tab === 'all' || (tab === 'open' ? ['quoted', 'pending'].includes(x.status) : x.status === tab))
    .filter((x) => matches(q, x.schemeName, x.id, x.industry))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [scoped, tab, q]);
  const pager = usePager(rows);
  return (
    <div className="page">
      <PageHeader title="Quotes" description={persona.role === 'intermediary' ? 'Quotes you raised. Any discount from an intermediary goes to underwriting as a referral.' : 'New business quotes, from census to bind.'}
        actions={<Button icon="plus" onClick={() => nav('/quotes/new')}>New quote</Button>}
        tabs={<FilterTabs value={tab} onChange={(v) => { setTab(v); pager.reset(); }} items={[{ id: 'open', label: 'Open', count: counts.open }, { id: 'pending', label: 'Pending approval', count: counts.pending }, { id: 'bound', label: 'Bound', count: counts.bound }, { id: 'all', label: 'All', count: counts.all }]} />} />
      <div className="toolbar"><SearchField placeholder="Search by scheme, quote number or industry" value={q} onChange={(e) => { setQ(e.target.value); pager.reset(); }} /></div>
      <Panel flush>
        <DataTable rows={pager.rows} onRowClick={(r) => nav(`/quotes/${r.id}`)} rowLabel={(r) => r.schemeName} empty="No quotes match."
          columns={[
            { key: 'name', header: 'Scheme', render: (r) => <div className="cell-title"><strong>{r.schemeName}</strong><span className="mono">{r.id}</span></div> },
            { key: 'plan', header: 'Plan', render: (r) => PLANS[r.plan].name, muted: true },
            { key: 'lives', header: 'Lives', align: 'right', render: (r) => r.census.length },
            { key: 'prem', header: 'Annual premium', align: 'right', render: (r) => <span className="num">{kes(r.premium)}</span> },
            { key: 'disc', header: 'Discount', align: 'right', render: (r) => r.discountPct ? `${r.discountPct}%` : '—', muted: true },
            { key: 'st', header: 'Status', render: (r) => <QuoteBadge q={r} /> },
            { key: 'at', header: 'Raised', render: (r) => `${date(r.createdAt)} · ${r.createdBy}`, muted: true },
          ]}
          footer={<Pagination from={pager.from} to={pager.to} total={pager.total} noun="quotes" onPrev={pager.onPrev} onNext={pager.onNext} />} />
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- census helpers

const FIRST = ['Wanjiku', 'Otieno', 'Akinyi', 'Kiprotich', 'Mwende', 'Barasa', 'Njoki', 'Omondi', 'Chebet', 'Mutua', 'Atieno', 'Kamau', 'Nyambura', 'Wekesa', 'Jepkosgei', 'Muthoni'];
const LAST = ['Mwangi', 'Ochieng', 'Kibet', 'Wairimu', 'Odhiambo', 'Njeri', 'Mutiso', 'Koech', 'Wanyama', 'Kariuki'];

/** A small synthetic census: six families, some with spouses and children. */
export function sampleCensus(start: string): CensusLine[] {
  const y = Number(start.slice(0, 4));
  const out: CensusLine[] = [];
  const fam = [[34, true, 2], [41, true, 1], [29, false, 0], [52, true, 0], [26, false, 0], [38, true, 3]] as const;
  fam.forEach(([age, spouse, kids], i) => {
    const p = out.length;
    const sex: Sex = i % 2 ? 'F' : 'M';
    out.push({ name: `${FIRST[i * 2]} ${LAST[i]}`, relation: 'principal', sex, dob: `${y - age}-0${(i % 8) + 1}-1${i}`, family: p });
    if (spouse) out.push({ name: `${FIRST[i * 2 + 1]} ${LAST[i]}`, relation: 'spouse', sex: sex === 'M' ? 'F' : 'M', dob: `${y - age + 2}-1${i % 3}-0${i + 1}`, family: p });
    for (let k = 0; k < kids; k++) out.push({ name: `${FIRST[(i + k + 3) % FIRST.length]} ${LAST[i]}`, relation: 'child', sex: k % 2 ? 'F' : 'M', dob: `${y - 3 - k * 4}-0${k + 2}-2${k}`, family: p });
  });
  return out;
}

function CensusEditor({ census, setCensus, start }: { census: CensusLine[]; setCensus: (c: CensusLine[]) => void; start: string }) {
  const issues = checkCensus(census, start);
  const set = (i: number, patch: Partial<CensusLine>) => {
    const next = census.map((l, j) => (j === i ? { ...l, ...patch } : l));
    // Keep each dependant on the nearest principal above it.
    let p = -1;
    next.forEach((l, j) => { if (l.relation === 'principal') { p = j; l.family = j; } else l.family = p; });
    setCensus(next);
  };
  const remove = (i: number) => {
    const next = census.filter((_, j) => j !== i);
    let p = -1;
    setCensus(next.map((l, j) => { if (l.relation === 'principal') p = j; return { ...l, family: l.relation === 'principal' ? j : p }; }));
  };
  const add = (relation: Relation) => {
    const p = [...census].map((l, i) => ({ l, i })).reverse().find((x) => x.l.relation === 'principal')?.i ?? -1;
    setCensus([...census, { name: '', relation, sex: 'F', dob: '', family: relation === 'principal' ? census.length : p }]);
  };
  return (
    <Stack gap={4}>
      <Row wrap>
        <Button variant="secondary" icon="users" onClick={() => setCensus(sampleCensus(start))}>Load a sample census</Button>
        <Button variant="secondary" icon="plus" onClick={() => add('principal')}>Add principal</Button>
        <Button variant="ghost" icon="plus" onClick={() => add('spouse')} disabled={!census.length}>Add spouse</Button>
        <Button variant="ghost" icon="plus" onClick={() => add('child')} disabled={!census.length}>Add child</Button>
      </Row>
      {census.length ? (
        <div className="census">
          <div className="census-head"><span>Name</span><span>Relation</span><span>Sex</span><span>Date of birth</span><span className="r">Age</span><span /></div>
          {census.map((l, i) => {
            const mine = issues.filter((x) => x.index === i);
            return (
              <div key={i}>
                <div className={`census-row ${l.relation !== 'principal' ? 'census-row--dep' : ''}`}>
                  <TextField aria-label={`Name, row ${i + 1}`} value={l.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Full name" />
                  <SelectField aria-label="Relation" value={l.relation} onChange={(e) => set(i, { relation: e.target.value as Relation })} options={[{ value: 'principal', label: 'Principal' }, { value: 'spouse', label: 'Spouse' }, { value: 'child', label: 'Child' }]} />
                  <SelectField aria-label="Sex" value={l.sex} onChange={(e) => set(i, { sex: e.target.value as Sex })} options={['F', 'M']} />
                  <DateField aria-label="Date of birth" value={l.dob} onChange={(e) => set(i, { dob: e.target.value })} />
                  <span className="num r">{l.dob ? ageAt(l.dob, start) : ''}</span>
                  <IconButton icon="x" label={`Remove row ${i + 1}`} onClick={() => remove(i)} />
                </div>
                {mine.map((x, k) => <p key={k} className={`issue issue--${x.severity}`}>{x.message}</p>)}
              </div>
            );
          })}
        </div>
      ) : <p className="hint">No members yet. Import the client's spreadsheet, load the sample, or add rows.</p>}
      <CensusImport start={start} onAdd={(lines) => setCensus([...census, ...lines.map((l) => ({ ...l, family: l.family + census.length }))])} />
    </Stack>
  );
}

const nextMonth = () => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() + 1, 1); return d.toISOString().slice(0, 10); };

export function NewQuote() {
  const s = useLedger();
  const nav = useNavigate();
  const { persona, run } = useSession();
  const isInt = persona.role === 'intermediary';
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('Retail');
  const [county, setCounty] = useState('Nairobi');
  const [intermediaryId, setInt] = useState(isInt ? persona.scope! : 'INT-000');
  const [start, setStart] = useState(nextMonth());
  const [census, setCensus] = useState<CensusLine[]>([]);
  const [plan, setPlan] = useState<PlanCode>('STD');
  const [discount, setDiscount] = useState(0);
  // UW-08: an optional proposal form, read into the scheme details and the declared conditions.
  const [form, setForm] = useState('');
  const formFile = useRef<HTMLInputElement>(null);
  const [formMsg, setFormMsg] = useState<{ tone: 'error' | 'note'; text: string } | null>(null);
  const [reading, setReading] = useState<ProposalReading | null>(null);
  const [draft, setDraft] = useState<DeclarationDraft>(emptyDraft());
  const aiOutcome = useAiOutcome();
  const people = [...new Set([...(reading?.people ?? []), ...census.map((c) => c.name)])];
  const problem = draft.text.trim() ? draftProblem(draft, people, s.guide.entries) : null;
  const decl = useMemo(() => {
    const input = draft.text.trim() && census.length && !problem ? draftInput(draft, people, s.guide.entries) : undefined;
    if (!input) return undefined;
    try { return { input, q: quoteDeclarations(input, census, plan, start, persona.name, '', s.guide) }; } catch { return undefined; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, census, plan, start, problem]);
  const loading = decl?.q.loadingPct ?? 0;
  const issues = checkCensus(census, start);
  const errors = issues.filter((i) => i.severity === 'error');
  const r = census.length ? rateCensus(census, plan, start, discount, loading) : null;
  // DQ-01: people listed twice in the census, and people already on cover elsewhere.
  const repeats = useMemo(() => censusRepeats(census), [census]);
  const already = useMemo(() => census.slice(0, 300).flatMap((c, i) => matchesFor(s, { name: c.name, dob: c.dob, sex: c.sex }, todayIso()).slice(0, 1).map((m) => ({ line: i + 1, c, ...m }))), [census, s]);
  const principals = census.filter((c) => c.relation === 'principal').length;
  const mandate = isInt ? 0 : RULES.underwriterDiscountMandatePct;
  const steps = ['Scheme details', 'Census', 'Plan and price', 'Review'];
  const canNext = [name.trim().length > 1 && !!start, census.length > 0 && !errors.length, discount >= 0 && discount <= RULES.maxDiscountPct && !problem, true][step];
  const readForm = () => {
    const rd = readProposal(form, Object.values(s.intermediaries), new Date().getUTCFullYear(), s.guide.entries);
    setReading(rd);
    setDraft({ ...emptyDraft(form), decisions: draft.decisions });
  };
  const useReading = () => {
    if (!reading) return;
    if (reading.schemeName) setName(reading.schemeName.value);
    if (reading.industry) setIndustry(reading.industry.value);
    if (reading.county) setCounty(reading.county.value);
    if (reading.intermediary && !isInt) setInt(reading.intermediary.value);
    if (reading.startDate) setStart(reading.startDate.value);
  };

  const submit = () => {
    const before = new Set(Object.keys(s.quotes));
    const ok = run((st, a, now) => createQuote(st, a, { schemeName: name, industry, county, intermediaryId, plan, startDate: start, census, discountPct: discount, declarations: decl?.input }, now), discount > mandate ? 'Quote sent for approval' : 'Quote created');
    if (ok) {
      aiOutcome(draft, people);
      const id = Object.keys(store.state.quotes).find((k) => !before.has(k));
      nav(id ? `/quotes/${id}` : '/quotes');
    }
  };

  return (
    <div className="page page--narrow">
      <PageHeader title="New quote" description="A census, a plan and a price. Binding comes after, from the quote." />
      <Stepper steps={steps.map((label, i) => ({ label, status: i < step ? 'complete' : i === step ? 'current' : 'upcoming' }))} />
      {step === 0 && (
        <Panel title="Start from a proposal form" description="Optional. Open the form as a PDF or text file, or paste its text: the details below are filled from it, and declared conditions come up for your decision on the price step. Read in this browser; nothing is uploaded.">
          <Stack gap={3}>
            <TextArea label="Proposal form text" optional rows={5} value={form} onChange={(e) => { setForm(e.target.value); setReading(null); }} placeholder="Name of company: …&#10;Nature of business: …&#10;Medical declarations: …" />
            <Row wrap>
              <Button variant="secondary" icon="policy" disabled={!form.trim()} onClick={readForm}>Read the form</Button>
              <input ref={formFile} type="file" accept=".pdf,.txt,application/pdf,text/plain" hidden onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setFormMsg({ tone: 'note', text: `Reading ${f.name}…` });
                try { const r = await readTextFile(f); setForm(r.text); setReading(null); setFormMsg({ tone: 'note', text: `Read ${f.name}.${r.note ? ` ${r.note}` : ''} Check the text, then read the form.` }); }
                catch (err) { setFormMsg({ tone: 'error', text: err instanceof PdfReadError ? err.message : `${f.name} could not be read.` }); }
              }} />
              <Button variant="ghost" onClick={() => formFile.current?.click()}>Open a PDF or text file</Button>
              <button type="button" className="link-button" onClick={() => { setForm(SAMPLE_PROPOSAL); setReading(null); setFormMsg(null); }}>Try a synthetic sample form</button>
              <button type="button" className="link-button" onClick={downloadSampleProposal}>or download it as a PDF</button>
            </Row>
            {formMsg ? <p className={formMsg.tone === 'error' ? 'issue issue--error' : 'hint'} role="status">{formMsg.text}</p> : null}
            {reading ? (
              <div className="proposal-read">
                {[['Scheme name', reading.schemeName?.value, reading.schemeName?.source], ['Industry', reading.industry?.value, reading.industry?.source], ['County', reading.county?.value, reading.county?.source],
                  ['Intermediary', reading.intermediary ? s.intermediaries[reading.intermediary.value]?.name : undefined, reading.intermediary?.source], ['Cover starts', reading.startDate ? date(reading.startDate.value) : undefined, reading.startDate?.source],
                  ['Employees', reading.employees?.value, reading.employees?.source]].map(([label, value, src]) => (
                  <div key={String(label)} className="proposal-read__row"><span className="muted">{label}</span><strong>{value ?? <span className="muted">Not found</span>}</strong>{src ? <small className="muted">from “{String(src)}”</small> : null}</div>
                ))}
                <p className="hint">{reading.findings.length ? `${reading.findings.length} declared condition${reading.findings.length > 1 ? 's' : ''} for ${new Set(reading.findings.map((f) => f.person ?? '')).size} ${new Set(reading.findings.map((f) => f.person ?? '')).size === 1 ? 'person' : 'people'}: you decide the terms on the Plan and price step.` : 'No declared conditions found.'} {reading.people.length ? `${reading.people.length} people named on the form.` : ''}</p>
                <Row><Button icon="check" onClick={useReading} disabled={!reading.schemeName && !reading.industry && !reading.county && !reading.startDate && !reading.intermediary}>Use these details</Button></Row>
              </div>
            ) : null}
          </Stack>
        </Panel>
      )}
      {step === 0 && (
        <FormSection title="Scheme details" description="Who the cover is for and when it starts." columns={2}>
          <TextField className="bs-span-full" label="Scheme name" value={name} onChange={(e) => setName(e.target.value)} placeholder="For example, Kisumu Fresh Produce" />
          <SelectField label="Industry" value={industry} onChange={(e) => setIndustry(e.target.value)} options={QUOTE_INDUSTRIES} />
          <SelectField label="County" value={county} onChange={(e) => setCounty(e.target.value)} options={QUOTE_COUNTIES} />
          <SelectField label="Intermediary" value={intermediaryId} disabled={isInt} onChange={(e) => setInt(e.target.value)} options={Object.values(s.intermediaries).map((i) => ({ value: i.id, label: i.name }))} />
          <DateField label="Cover starts" value={start} onChange={(e) => setStart(e.target.value)} />
        </FormSection>
      )}
      {step === 1 && (
        <Panel title="Census" description={`Principals must be 18 to ${RULES.maxPrincipalAge}; children are covered to ${RULES.maxChildAge}. Under ${RULES.minSmeLives} principals is rated as Micro.`}>
          <CensusEditor census={census} setCensus={setCensus} start={start} />
          {census.length ? <p className="hint">{census.length} lives, {principals} principals · {principals < RULES.minSmeLives ? 'Micro' : 'SME'} · {errors.length} errors, {issues.length - errors.length} warnings</p> : null}
          {repeats.length ? <Callout tone="warning" title={`${repeats.length} ${repeats.length === 1 ? 'person looks' : 'people look'} to be listed twice`}><ul className="signal-list">{repeats.map((x) => <li key={`${x.first}-${x.second}`}>Lines {x.first} and {x.second}: {census[x.first - 1].name} and {census[x.second - 1].name} ({x.reasons.join(', ').toLowerCase()}).</li>)}</ul></Callout> : null}
          {already.length ? <Callout tone="info" title={`${already.length} ${already.length === 1 ? 'person is' : 'people are'} already on cover elsewhere`}><ul className="signal-list">{already.slice(0, 8).map((x) => <li key={x.line}>Line {x.line}, {x.c.name}: looks like <IdLink to={`/members/${x.member.id}`}>{x.member.id}</IdLink> on {s.schemes[x.member.schemeId]?.name} ({x.reasons.join(', ').toLowerCase()}).</li>)}</ul>Check with the client: they may have moved jobs, or be covered twice.</Callout> : null}
        </Panel>
      )}
      {step === 2 && r && (
        <TwoCol
          main={<Stack gap={4}>
            <Panel title="Plan">
              <div className="option-grid">
                {(Object.keys(PLANS) as PlanCode[]).map((code) => (
                  <OptionCard key={code} name="plan" value={code} checked={plan === code} onChange={() => setPlan(code)} title={PLANS[code].name}
                    description={`Inpatient ${kes(PLANS[code].limits.inpatient)} · outpatient ${kes(PLANS[code].limits.outpatient)}${PLANS[code].limits.maternity ? ` · maternity ${kes(PLANS[code].limits.maternity)}` : ' · no maternity'}`} icon="shield" />
                ))}
              </div>
            </Panel>
            {draft.text.trim() ? (
              <Panel title="Declared conditions" description="From the proposal form. The guide proposes terms; you decide each one. Loadings are weighted by each person’s book rate to give the scheme loading.">
                <DeclarationEditor draft={draft} onDraft={setDraft} people={people} showText={false} />
                {decl ? <p className="hint">Scheme loading from declarations: <strong>{decl.q.loadingPct}%</strong>{decl.q.findings.filter((f) => !census.some((c) => c.name.toLowerCase() === f.person.toLowerCase())).length ? '. People not found in the census are rated at the average rate.' : '.'}</p> : null}
              </Panel>
            ) : null}
            <Panel title="Discount" description={isInt ? 'Intermediaries quote at book rates. Any discount goes to underwriting as a referral.' : `Your mandate is up to ${mandate}%. Above that, the quote waits for management.`}>
              <TextField label="Discount" type="number" min={0} max={RULES.maxDiscountPct} width="short" suffix="%" value={discount} onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                hint={discount > mandate ? `Above the ${mandate}% ${isInt ? 'band' : 'mandate'}: this quote will need management approval before it can be bound.` : undefined} />
            </Panel>
          </Stack>}
          rail={<Panel title="Price" description="Annual premium, per person by age band.">
            <table className="simple-table">
              <tbody>
                <tr><td>Gross premium</td><td className="r num">{kes(r.gross)}</td></tr>
                {loading ? <tr><td>Loading {loading}% for declarations</td><td className="r num">{kes(r.loading)}</td></tr> : null}
                <tr><td>Discount {discount}%</td><td className="r num">−{kes(r.discount)}</td></tr>
                <tr><th>Annual premium</th><th className="r num">{kes(r.net)}</th></tr>
                <tr><td>Per life</td><td className="r num">{kes(r.net / Math.max(1, r.lives))}</td></tr>
              </tbody>
            </table>
            <details className="breakdown"><summary>Premium by age band</summary>
              <table className="simple-table"><tbody>{r.lines.map((l) => <tr key={l.band}><td>{l.band}<small> · {l.principals} principal{l.principals === 1 ? '' : 's'}, {l.dependants} dependant{l.dependants === 1 ? '' : 's'}</small></td><td className="r num">{kes(l.premium)}</td></tr>)}</tbody></table>
            </details>
          </Panel>}
        />
      )}
      {step === 3 && r && (
        <Panel title="Review">
          <DescriptionList columns={2} items={[
            { label: 'Scheme', value: name }, { label: 'Segment', value: principals < RULES.minSmeLives ? 'Micro' : 'SME' },
            { label: 'Industry and county', value: `${industry}, ${county}` }, { label: 'Intermediary', value: s.intermediaries[intermediaryId].name },
            { label: 'Cover starts', value: date(start) }, { label: 'Plan', value: PLANS[plan].name },
            { label: 'Lives', value: `${census.length} (${principals} principals)` }, { label: 'Annual premium', value: <strong className="num">{kes(r.net)}</strong> },
            ...(decl ? [{ label: 'Declared conditions', value: decl.q.findings.map((f) => `${f.person ? `${f.person}: ` : ''}${f.name}, ${termText({ action: f.action, loadingPct: f.loadingPct, until: f.months ? `${f.months} months from the start` : undefined })}`).join('; ') }] : []),
          ]} />
          {issues.some((i) => i.severity === 'warning') ? <Callout tone="info" title="Warnings carried on the quote">{issues.filter((i) => i.severity === 'warning').map((i) => i.message).join(' ')}</Callout> : null}
          {discount > mandate ? <Callout tone="warning" title="This quote needs approval">A {discount}% discount is above the {mandate}% {isInt ? 'intermediary band' : 'underwriter mandate'}. Management will see it in their approvals.</Callout> : null}
        </Panel>
      )}
      <ActionBar status={step === 1 && errors.length ? `${errors.length} census error${errors.length > 1 ? 's' : ''} to fix` : undefined}>
        <Button variant="ghost" onClick={() => (step ? setStep(step - 1) : nav('/quotes'))}>{step ? 'Back' : 'Cancel'}</Button>
        {step < 3 ? <Button disabled={!canNext} iconRight="arrow-right" onClick={() => setStep(step + 1)}>Continue</Button>
          : <Button icon="check" onClick={submit}>{discount > mandate ? 'Send for approval' : 'Create quote'}</Button>}
      </ActionBar>
    </div>
  );
}

export function QuoteDetail() {
  const { id = '' } = useParams();
  const s = useLedger();
  const nav = useNavigate();
  const { persona, run } = useSession();
  const [pricing, setPricing] = useState(false);
  const q = s.quotes[id];
  if (!q) return <NotFound what="quote" />;
  if (persona.role === 'intermediary' && q.intermediaryId !== persona.scope) return <NotFound what="quote" />;
  const r = rateCensus(q.census, q.plan, q.startDate, q.discountPct, q.loadingPct);
  const approval = q.approvalId ? s.approvals[q.approvalId] : undefined;
  const plan = PLANS[q.plan];
  const canBind = can(persona.role, 'quote.bind') && q.status === 'quoted';
  return (
    <div className="page">
      <PricingDrawer target={pricing ? { kind: 'quote', quote: q } : null} open={pricing} onClose={() => setPricing(false)} />
      <PageHeader title={q.schemeName} meta={<><span className="mono">{q.id}</span> · <QuoteBadge q={q} /></>}
        description={`${q.segment} · ${q.industry}, ${q.county} · raised by ${q.createdBy} on ${dateTime(q.createdAt)}`}
        actions={<>
          {q.schemeId ? <Button variant="secondary" iconRight="arrow-right" onClick={() => nav(`/policies/${q.schemeId}`)}>Open policy</Button> : null}
          {can(persona.role, 'pricing.adjust') && ['quoted', 'pending'].includes(q.status) ? <Button variant="secondary" icon="sliders" onClick={() => setPricing(true)}>Adjust pricing</Button> : null}
          {canBind ? <Button icon="check" onClick={() => { if (run((st, a, now) => bindQuote(st, a, q.id, now), 'Scheme bound')) nav(`/policies/${store.state.quotes[q.id]?.schemeId ?? ''}`); }}>Bind cover</Button> : null}
        </>} />
      {q.status === 'pending' && approval ? (
        <Callout tone="warning" title="Waiting for management">
          <div className="stack" style={{ gap: 'var(--space-2)' }}>
            <span>{approval.summary} Raised by {approval.requestedBy} {dateTime(approval.requestedAt)}{(approval.payload as { reason?: string } | undefined)?.reason ? `: ${(approval.payload as { reason: string }).reason}` : ''}.</span>
            <ApprovalActions approval={approval} />
          </div>
        </Callout>
      ) : null}
      {approval && (approval.status === 'approved' || approval.status === 'rejected') ? <DecidedCallout approval={approval} discountPct={q.discountPct} /> : null}
      {canBind ? <Callout tone="info" title="Binding starts a 12-hour failsafe window">Cover is live straight away. Until the window ends, you can correct or reverse the scheme without approval, as long as no claims or payments are attached.</Callout> : null}
      <TwoCol
        main={<>
          {q.declarations ? (
            <Panel title="Declared conditions" description={`From the proposal form, decided by ${q.declarations.by}. They add a ${q.declarations.loadingPct}% loading, weighted by each person’s book rate; each term goes to its member when the quote is bound.`}>
              <table className="simple-table"><tbody>
                {q.declarations.findings.map((f, i) => (
                  <tr key={i}><td><strong>{f.name}</strong>{f.person ? <> · {f.person}</> : null}<br /><small className="muted">Declared as “{f.source}”</small></td>
                    <td>{termText({ action: f.action, loadingPct: f.loadingPct, until: f.months ? `${f.months} months after the start` : undefined })}{f.guide ? <><br /><small className="muted">Guide said: {f.guide.toLowerCase()}</small></> : null}</td></tr>
                ))}
              </tbody></table>
              {q.declarations.aiRecordId ? <p className="hint">Some conditions were pointed out by on-device AI ({q.declarations.aiRecordId}) and checked by {q.declarations.by}.</p> : null}
            </Panel>
          ) : null}
          <Panel title="Census" description={`${q.census.length} lives on ${plan.name}, rated at the start date.`} flush>
            <DataTable rows={q.census.map((c, i) => { const age = Math.max(0, ageAt(c.dob, q.startDate)); return { ...c, id: String(i), premium: annualRate(q.plan, c.relation, age), band: ageBand(age) }; })}
              columns={[
                { key: 'name', header: 'Name', strong: true, render: (c) => c.name },
                { key: 'rel', header: 'Relation', render: (c) => c.relation[0].toUpperCase() + c.relation.slice(1), muted: true },
                { key: 'sex', header: 'Sex', render: (c) => c.sex, muted: true },
                { key: 'dob', header: 'Date of birth', render: (c) => date(c.dob), muted: true },
                { key: 'band', header: 'Age band', render: (c) => c.band },
                { key: 'p', header: 'Book rate', align: 'right', render: (c) => <span className="num">{kes(c.premium)}</span> },
              ]} />
          </Panel>
        </>}
        rail={<>
          <Panel title="Price">
            <table className="simple-table"><tbody>
              <tr><td>Gross</td><td className="r num">{kes(r.gross)}</td></tr>
              <tr><td>Discount {q.discountPct}%</td><td className="r num">−{kes(r.discount)}</td></tr>
              {q.loadingPct ? <tr><td>Loading {q.loadingPct}%</td><td className="r num">+{kes(r.loading)}</td></tr> : null}
              <tr><th>Annual premium</th><th className="r num">{kes(q.premium)}</th></tr>
            </tbody></table>
          </Panel>
          <Panel title={plan.name} description="Annual limits per family, and waiting periods from each member's entry date.">
            <table className="simple-table"><tbody>{BENEFIT_HEADS.map((b) => <tr key={b}><td>{benefitLabel(b)}</td><td className="r num">{plan.limits[b] ? kes(plan.limits[b]) : 'Not covered'}</td><td className="r muted">{plan.limits[b] ? `${plan.waitingDays[b]} days` : ''}</td></tr>)}</tbody></table>
          </Panel>
          <Panel title="Details">
            <DescriptionList items={[{ label: 'Intermediary', value: s.intermediaries[q.intermediaryId].name }, { label: 'Cover starts', value: date(q.startDate) }, { label: 'Created', value: dateTime(q.createdAt) }, ...(q.schemeId ? [{ label: 'Policy', value: <IdLink to={`/policies/${q.schemeId}`}>{q.schemeId}</IdLink> }] : [])]} />
          </Panel>
        </>}
      />
      {q.status === 'bound' ? <p className="hint">Bound as <IdLink to={`/policies/${q.schemeId}`}>{q.schemeId}</IdLink>. <StatusChip status="live" size="sm" /></p> : null}
      {todayIso() > q.startDate && q.status === 'quoted' ? <Callout tone="warning" title="The start date has passed">Binding will backdate cover to {date(q.startDate)}.</Callout> : null}
    </div>
  );
}

/** What management decided on this quote's discount, including any terms it changed on approval. */
function DecidedCallout({ approval, discountPct }: { approval: Approval; discountPct: number }) {
  const asked = approval.payload as { loadingPct?: number; discountPct?: number } | undefined;
  const t = approval.terms;
  const changed = !!t && asked?.loadingPct !== undefined && (t.loadingPct !== asked.loadingPct || t.discountPct !== asked.discountPct);
  if (approval.status === 'rejected') return <Callout tone="info" title={`Discount rejected by ${approval.decidedBy}`}>{approval.decisionNote ? `“${approval.decisionNote}” ` : ''}The quote was repriced at {aPct(discountPct)} discount.</Callout>;
  return (
    <Callout tone="tip" title={changed ? `Approved by ${approval.decidedBy} with changes` : `Discount approved by ${approval.decidedBy}`}>
      {changed ? `Approved at ${aPct(t!.loadingPct)} loading and ${t!.discountPct}% discount, instead of the ${asked!.loadingPct}% loading and ${asked!.discountPct}% discount asked for. ` : ''}
      {approval.decisionNote ? `“${approval.decisionNote}”` : ''}
    </Callout>
  );
}
