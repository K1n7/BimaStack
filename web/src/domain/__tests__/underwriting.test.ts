import { describe, expect, it } from 'vitest';
import {
  GUIDE, checkDecision, declarationsLoading, defaultDecision, readDeclarations, readProposal, termBlocking, termsFrom, termsLoading, validateAiFindings,
} from '../underwriting';

const codes = (text: string, people: string[] = []) => readDeclarations(text, people).map((f) => f.code);

describe('reading declarations', () => {
  it('finds conditions in plain words, English and Swahili, and keeps the exact words', () => {
    const f = readDeclarations('Has high blood pressure, on tablets since 2019. Also asthma as a child.');
    expect(f.map((x) => [x.code, x.quote])).toEqual([['HTN', 'high blood pressure'], ['AST', 'asthma']]);
    expect(codes('Ana kisukari na presha')).toEqual(['T2D', 'HTN']);
    expect(codes('Type 2 diabetes, metformin')).toEqual(['T2D']);    // the longer phrase wins, found once
    expect(readDeclarations('Asthma since childhood, uses an inhaler')[0].quote).toBe('Asthma');   // the first mention
  });

  it('takes a later severe mention of the same condition into account', () => {
    expect(readDeclarations('Asthma. Admitted for asthma in March.')[0]).toMatchObject({ severe: true, outcome: { action: 'load', loadingPct: 15 } });
  });

  it('skips what is denied, answered no, or someone else\'s', () => {
    expect(codes('No history of diabetes or epilepsy.')).toEqual([]);
    expect(codes('Asthma: No\nHypertension: Yes\nEpilepsy: None')).toEqual(['HTN']);
    expect(codes('[ ] Cancer\n[x] Asthma')).toEqual(['AST']);
    expect(codes('Family history of cancer. Mother is diabetic.')).toEqual([]);
    expect(codes('Blood pressure: normal')).toEqual([]);
  });

  it('uses the guide\'s severe terms when the line says so', () => {
    const [htn] = readDeclarations('Hypertension, uncontrolled, admitted in March');
    expect(htn).toMatchObject({ code: 'HTN', severe: true, outcome: { action: 'refer' } });
    const [ast] = readDeclarations('Asthma, admitted twice last year');
    expect(ast.outcome).toEqual({ action: 'load', loadingPct: 15 });
  });

  it('says whose condition it is when a listed name is on the line', () => {
    const f = readDeclarations('Mary Atieno Otieno - asthma\nJames Otieno: high blood pressure', ['Mary Atieno Otieno', 'James Otieno']);
    expect(f.map((x) => [x.person, x.code])).toEqual([['Mary Atieno Otieno', 'AST'], ['James Otieno', 'HTN']]);
  });
});

describe('on-device AI findings', () => {
  const text = 'Peter Kamau: on treatment for his heart after a heart attack in 2024.\nGrace Wanjiru: fine.';
  it('keeps a finding only if it quotes the text word for word and names a condition in the guide', () => {
    const raw = { findings: [
      { code: 'IHD', quote: 'heart attack in 2024', person: 'Peter Kamau', reason: 'Past heart attack' },
      { code: 'CAN', quote: 'tumour removed', person: 'Grace Wanjiru' },           // not in the text: dropped
      { code: 'XYZ', quote: 'fine' },                                                 // not in the guide: dropped
      { code: 'AST', quote: 'heart', person: 'Someone Else' },                        // not a listed person: dropped
    ] };
    const f = validateAiFindings(raw, text, ['Peter Kamau', 'Grace Wanjiru'], []);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ code: 'IHD', person: 'Peter Kamau', by: 'assistant', quote: 'heart attack in 2024', outcome: { action: 'medical' } });
    expect(validateAiFindings('nonsense', text, [], [])).toEqual([]);
    // Not again for a condition the rules already found for that person.
    expect(validateAiFindings(raw, text, ['Peter Kamau', 'Grace Wanjiru'], f)).toEqual([]);
  });
});

describe('deciding terms', () => {
  it('takes the guide\'s outcome where it can decide, and asks a person where it cannot', () => {
    const [htn, ckd] = readDeclarations('Hypertension. Kidney disease, on dialysis.');
    expect(defaultDecision(htn)).toEqual({ action: 'load', loadingPct: 10, months: undefined });
    expect(defaultDecision(ckd)).toBeNull();
    expect(checkDecision(null)).toMatch(/person to decide/);
    expect(checkDecision({ action: 'load', loadingPct: 61 })).toMatch(/between 1 and 60/);
    expect(checkDecision({ action: 'wait', months: 30 })).toMatch(/1 to 24 months/);
  });

  it('records the terms, the source words, and what the guide said when the person chose otherwise', () => {
    const f = readDeclarations('Hypertension on tablets. Sickle cell disease.');
    const terms = termsFrom(f, [{ action: 'load', loadingPct: 20 }, { action: 'wait', months: 12 }], '2026-12-15', 'Achieng Otieno', '2026-12-15T07:00:00Z');
    expect(terms[0]).toMatchObject({ code: 'HTN', action: 'load', loadingPct: 20, source: 'Hypertension', guide: 'Load 10%' });
    expect(terms[1]).toMatchObject({ code: 'SCD', action: 'wait', until: '2027-12-15' });
    expect(terms[1].guide).toBeUndefined();
    expect(termsLoading(terms)).toBe(20);
    expect(() => termsFrom(readDeclarations('Cancer in 2020'), [null], '2026-12-15', 'x', 'y')).toThrow(/Cancer: Choose terms/);
  });

  it('keeps a claim for a waiting or excluded condition out of cover', () => {
    const terms = termsFrom(readDeclarations('Sickle cell. Planned surgery for a hernia.'), [{ action: 'wait', months: 12 }, { action: 'exclude' }], '2026-12-15', 'x', 'y');
    expect(termBlocking(terms, 'D57.1', '2027-03-01')?.code).toBe('SCD');
    expect(termBlocking(terms, 'D57.1', '2028-01-01')).toBeUndefined();
    expect(termBlocking(terms, 'J45.9', '2027-03-01')).toBeUndefined();
  });

  it('weights a quote\'s loading by the declared people\'s book rates', () => {
    const census = [{ name: 'A One', rate: 20_000 }, { name: 'B Two', rate: 10_000 }, { name: 'C Three', rate: 10_000 }];
    const findings = [{ person: 'A One', code: 'HTN', name: 'Hypertension', icd10: ['I10'], action: 'load' as const, loadingPct: 10, source: 'bp' }];
    expect(declarationsLoading(findings, census)).toBe(5);       // 2,000 of 40,000
    expect(declarationsLoading([], census)).toBe(0);
  });

  it('has a guide whose every condition can be named and decided', () => {
    for (const g of GUIDE) { expect(g.words.length).toBeGreaterThan(0); expect(g.note).toBeTruthy(); }
  });
});

describe('reading a proposal form', () => {
  const form = [
    'PROPOSAL FOR GROUP MEDICAL INSURANCE (synthetic sample)',
    'Name of company: Kisumu Fresh Produce Ltd',
    'Nature of business: Fresh produce wholesale and retail',
    'Physical location: Kisumu, Oginga Odinga Street',
    'Intermediary: Amani Insurance Agency',
    'Proposed start date: 1st February 2027',
    'Number of employees: 24',
    '',
    'MEDICAL DECLARATIONS',
    '1. Achieng Mary Odhiambo - asthma since childhood, uses an inhaler',
    '2. Otieno Brian Ouma - Hypertension: No. Diabetes: Yes, on metformin',
    '3. Wanjiru Grace Kamau - pregnant, due in May',
  ].join('\n');
  const ints = [{ id: 'INT-000', name: 'Direct' }, { id: 'INT-001', name: 'Amani Insurance Agency' }];

  it('takes the quote fields it can match, each with the line it came from', () => {
    const r = readProposal(form, ints, 2026);
    expect(r.schemeName).toEqual({ value: 'Kisumu Fresh Produce Ltd', source: 'Name of company: Kisumu Fresh Produce Ltd' });
    expect(r.industry?.value).toBe('Retail');
    expect(r.county?.value).toBe('Kisumu');
    expect(r.intermediary?.value).toBe('INT-001');
    expect(r.startDate?.value).toBe('2027-02-01');
    expect(r.employees?.value).toBe(24);
  });

  it('lists the people and reads their declarations', () => {
    const r = readProposal(form, ints, 2026);
    expect(r.people).toEqual(['Achieng Mary Odhiambo', 'Otieno Brian Ouma', 'Wanjiru Grace Kamau']);
    expect(r.findings.map((f) => [f.person, f.code])).toEqual([
      ['Achieng Mary Odhiambo', 'AST'], ['Otieno Brian Ouma', 'T2D'], ['Wanjiru Grace Kamau', 'PRG'],
    ]);
  });
});
