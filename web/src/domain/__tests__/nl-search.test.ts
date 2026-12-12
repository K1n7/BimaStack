import { describe as group, expect, it } from 'vitest';
import { LedgerStore } from '../store';
import { describe, parseQuestion, runSearch, validateQuery } from '../nl-search';
import { earlyWarning } from '../analytics';
import { ageAt } from '../rating';

// A fixed moment, so "next month" and "last month" have known answers: 12 December 2026.
const NOW = Date.parse('2026-12-12T09:00:00Z');
const store = new LedgerStore({ storage: null, anchor: NOW });
const s = store.state;
const ask = (q: string, me?: string) => parseQuestion(q, s, NOW, me);
const idOf = (name: string, list: { id: string; name: string }[]) => list.find((x) => x.name === name)!.id;

group('reading a question', () => {
  it('reads a portfolio question into filters', () => {
    const q = ask('SME schemes in Nakuru renewing in January above 80%');
    expect(q.entity).toBe('schemes');
    expect(q.unknown).toEqual([]);
    expect(q.filters).toEqual(expect.arrayContaining([
      { field: 'segment', op: 'is', value: 'SME' },
      { field: 'county', op: 'is', value: 'Nakuru' },
      { field: 'renewal', op: 'between', value: '2027-01-01', value2: '2027-01-31' },   // the next January
      { field: 'lossRatio', op: 'gt', value: 0.8 },
    ]));
    expect(q.filters).toHaveLength(4);
  });

  it('reads a claims question, with a provider, money and a date', () => {
    const q = ask('open inpatient claims at Ziwa over KES 50,000 last month');
    expect(q.entity).toBe('claims');
    expect(q.filters).toEqual(expect.arrayContaining([
      { field: 'status', op: 'is', value: 'received|in_review|investigation' },
      { field: 'benefit', op: 'is', value: 'inpatient' },
      { field: 'provider', op: 'is', value: idOf('Ziwa Medical Centre', Object.values(s.providers)) },
      { field: 'amount', op: 'gt', value: 50000 },
      { field: 'serviceDate', op: 'between', value: '2026-11-01', value2: '2026-11-30' },
    ]));
  });

  it('reads a members question, and prefers a scheme name over the county inside it', () => {
    const q = ask('female members over 60 in Kisumu Boda Riders');
    expect(q.entity).toBe('members');
    expect(q.filters).toEqual(expect.arrayContaining([
      { field: 'sex', op: 'is', value: 'F' },
      { field: 'age', op: 'gt', value: 60 },
      { field: 'scheme', op: 'is', value: idOf('Kisumu Boda Riders Sacco', Object.values(s.schemes)) },
    ]));
    expect(q.filters.some((f) => f.field === 'county')).toBe(false);
  });

  it('understands underwriters, plain-English targets and scheme size', () => {
    expect(ask("Achieng's micro schemes that are loss-making").filters).toEqual(expect.arrayContaining([
      { field: 'underwriter', op: 'is', value: 'Achieng Otieno' }, { field: 'segment', op: 'is', value: 'Micro' }, { field: 'lossRatio', op: 'gt', value: 1 },
    ]));
    expect(ask('my schemes renewing next month', 'Peter Kamau').filters).toEqual(expect.arrayContaining([
      { field: 'underwriter', op: 'is', value: 'Peter Kamau' }, { field: 'renewal', op: 'between', value: '2027-01-01', value2: '2027-01-31' },
    ]));
    expect(ask('schemes with more than 20 lives renewing in the next 30 days').filters).toEqual(expect.arrayContaining([
      { field: 'lives', op: 'gt', value: 20 }, { field: 'renewal', op: 'between', value: '2026-12-12', value2: '2027-01-11' },
    ]));
    expect(ask('schemes above target').filters).toEqual([{ field: 'lossRatio', op: 'gt', value: 0.65 }]);
    expect(ask('schemes below 60').filters).toEqual([{ field: 'lossRatio', op: 'lt', value: 0.6 }]);
  });

  it('tells fraud risk on claims from early warning on schemes', () => {
    expect(ask('high risk claims').filters).toEqual([{ field: 'risk', op: 'is', value: 'high' }]);
    expect(ask('schemes at risk').filters).toEqual([{ field: 'outlook', op: 'is', value: 'warning' }]);
    expect(ask('children under 5').filters).toEqual(expect.arrayContaining([{ field: 'relation', op: 'is', value: 'child' }, { field: 'age', op: 'lt', value: 5 }]));
  });

  it('keeps part of a name as a name search, and owns up to words it does not understand', () => {
    expect(ask('mlolongo').filters).toEqual([{ field: 'text', op: 'is', value: 'mlolongo' }]);
    const q = ask('schemes with purple elephants');
    expect(q.filters).toEqual([]);
    expect(q.unknown).toEqual(['purple', 'elephants']);
  });

  it('labels each filter in plain words', () => {
    expect(describe({ field: 'lossRatio', op: 'gt', value: 0.8 }, s, 'schemes')).toEqual({ label: 'Loss ratio', value: 'above 80%' });
    expect(describe({ field: 'county', op: 'is', value: 'Kisumu' }, s, 'claims')).toEqual({ label: 'Provider county', value: 'Kisumu' });
    expect(describe({ field: 'renewal', op: 'between', value: '2027-01-01', value2: '2027-01-31' }, s, 'schemes').value).toBe('1 Jan 2027 to 31 Jan 2027');
  });
});

group('running a question', () => {
  it('returns only schemes that pass every filter, worst loss ratio first', () => {
    const r = runSearch(s, ask('SME schemes above 70%'), NOW);
    expect(r.entity).toBe('schemes');
    const rows = r.rows as Extract<typeof r, { entity: 'schemes' }>['rows'];
    expect(rows.length).toBeGreaterThan(0);
    for (const x of rows) { expect(x.segment).toBe('SME'); expect(x.lossRatio!).toBeGreaterThan(0.7); }
    expect(rows.map((x) => x.lossRatio)).toEqual([...rows.map((x) => x.lossRatio)].sort((a, b) => b! - a!));
  });

  it('finds the same schemes as the early-warning list', () => {
    const r = runSearch(s, ask('schemes at risk'), NOW);
    expect(new Set(r.rows.map((x) => x.id))).toEqual(new Set(earlyWarning(s, NOW).rows.map((x) => x.schemeId)));
  });

  it('filters claims and members exactly', () => {
    const held = runSearch(s, ask('claims under investigation'), NOW);
    expect(held.rows.length).toBeGreaterThan(0);
    for (const c of held.rows as { id: string }[]) expect(s.claims[c.id].status).toBe('investigation');
    const kids = runSearch(s, ask('children under 5'), NOW);
    expect(kids.rows.length).toBeGreaterThan(0);
    for (const m of kids.rows as { id: string }[]) {
      expect(s.members[m.id].relation).toBe('child');
      expect(ageAt(s.members[m.id].dob, '2026-12-12')).toBeLessThan(5);
    }
  });
});

group("checking the assistant's reading", () => {
  it('maps names to records and drops anything invalid', () => {
    const q = validateQuery({
      entity: 'claims',
      filters: [
        { field: 'provider', op: 'is', value: 'Ziwa Medical Centre' },        // a name: stored as its id
        { field: 'status', op: 'is', value: 'declined,paid,bogus' },           // unknown status dropped from the list
        { field: 'lossRatio', op: 'gt', value: 80 },                           // not a claims field: dropped
        { field: 'amount', op: 'is', value: 5000 },                            // wrong operator for money: dropped
        { field: 'county', op: 'is', value: 'Atlantis' },                      // not in the book: dropped
        { field: 'serviceDate', op: 'between', value: '2026-11-01', value2: 'soon' },   // not a date: dropped
        { field: 'amount', op: 'between', value: '10000', value2: 50000 },
      ],
    }, s)!;
    expect(q.by).toBe('assistant');
    expect(q.filters).toEqual([
      { field: 'provider', op: 'is', value: idOf('Ziwa Medical Centre', Object.values(s.providers)) },
      { field: 'status', op: 'is', value: 'declined|paid' },
      { field: 'amount', op: 'between', value: 10000, value2: 50000 },
    ]);
    expect(validateQuery({ entity: 'policies', filters: [] }, s)).toBeNull();
    expect(validateQuery({ entity: 'schemes', filters: [{ field: 'lossRatio', op: 'gt', value: 80 }] }, s)!.filters[0].value).toBe(0.8);
  });
});
