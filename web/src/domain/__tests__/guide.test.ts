import { describe, expect, it } from 'vitest';
import { LedgerStore } from '../store';
import * as cmd from '../commands';
import { GUIDE, diffGuide, readDeclarations, tidyEntry, validateGuide } from '../underwriting';
import type { Actor, GuideEntry } from '../types';

const NOW = Date.parse('2026-12-15T07:00:00Z');
const make = () => new LedgerStore({ storage: null, anchor: NOW });
const mercy: Actor = { name: 'Mercy Wafula', role: 'management' };
const david: Actor = { name: 'David Mutua', role: 'management' };
const achieng: Actor = { name: 'Achieng Otieno', role: 'underwriter' };
const ok = (r: { error: string | null }) => expect(r.error).toBeNull();
const gla: GuideEntry = { code: 'GLA', name: 'Glaucoma', icd10: ['H40'], words: ['glaucoma', 'raised eye pressure'], outcome: { action: 'load', loadingPct: 5 }, note: 'Small load.' };
const withHtn = (pct: number) => GUIDE.map((e) => (e.code === 'HTN' ? { ...e, outcome: { action: 'load' as const, loadingPct: pct } } : e));

describe('checking a proposed guide', () => {
  it('accepts the demo guide', () => expect(validateGuide(GUIDE)).toBeNull());

  it('refuses codes, words, ICD-10 prefixes and terms that would break the reader or the rules', () => {
    expect(validateGuide([])).toMatch(/at least one/);
    expect(validateGuide([...GUIDE, { ...gla, code: 'HTN' }])).toMatch(/HTN is used twice/);
    expect(validateGuide([{ ...gla, code: 'g' }])).toMatch(/capital letters/);
    expect(validateGuide([{ ...gla, words: [] }])).toMatch(/at least one word/);
    expect(validateGuide([...GUIDE, { ...gla, words: ['glaucoma', 'asthma'] }])).toMatch(/“asthma” names both Asthma and Glaucoma/);
    expect(validateGuide([{ ...gla, icd10: ['eyes'] }])).toMatch(/not an ICD-10 code/);
    expect(validateGuide([{ ...gla, outcome: { action: 'load', loadingPct: 75 } }])).toMatch(/1 to 60%/);
    expect(validateGuide([{ ...gla, severe: { action: 'wait', months: 36 } }])).toMatch(/severe or recent: a waiting period must be 1 to 24 months/);
    expect(validateGuide([{ ...gla, note: ' ' }])).toMatch(/add a note/);
  });

  it('tidies words and codes before saving', () => {
    expect(tidyEntry({ ...gla, code: ' gla ', words: ['Glaucoma ', 'glaucoma', ' RAISED EYE PRESSURE'], icd10: ['h40', ''] })).toMatchObject({ code: 'GLA', words: ['glaucoma', 'raised eye pressure'], icd10: ['H40'] });
  });

  it('describes a change in words a manager can approve', () => {
    const after = [...withHtn(15).filter((e) => e.code !== 'OBS').map((e) => (e.code === 'AST' ? { ...e, words: [...e.words, 'wheezing'] } : e)), gla];
    expect(diffGuide(GUIDE, after)).toEqual([
      'Hypertension (HTN): standard terms load 10% → load 15%.',
      'Asthma (AST): also found by “wheezing”.',
      'Adds Glaucoma (GLA): load 5%.',
      'Removes Obesity (OBS).',
    ]);
    expect(diffGuide(GUIDE, GUIDE)).toEqual([]);
  });
});

describe('changing the guide', () => {
  it('needs one manager to propose and a second to approve, and then reads declarations with the new version', () => {
    const s = make();
    expect(s.state.guide.version).toBe(1);
    expect(s.run((st, t) => cmd.requestGuideChange(st, achieng, [...GUIDE, gla], 'Add glaucoma', t)).error).toBeTruthy();
    expect(s.run((st, t) => cmd.requestGuideChange(st, mercy, GUIDE, 'Nothing', t)).error).toMatch(/Nothing in the guide changed/);
    expect(s.run((st, t) => cmd.requestGuideChange(st, mercy, [...GUIDE, gla], '', t)).error).toMatch(/Say why/);
    ok(s.run((st, t) => cmd.requestGuideChange(st, mercy, [...GUIDE, gla], 'Glaucoma claims are rising in the manufacturing book', t)));
    expect(s.state.pendingGuide).toMatchObject({ requestedBy: 'Mercy Wafula', summary: ['Adds Glaucoma (GLA): load 5%.'] });
    expect(s.run((st, t) => cmd.requestGuideChange(st, mercy, withHtn(15), 'Another', t)).error).toMatch(/already waiting/);
    expect(s.run((st, t) => cmd.decideGuideChange(st, mercy, 'approve', '', t)).error).toMatch(/second manager/);
    expect(readDeclarations('Glaucoma in both eyes', [], s.state.guide.entries)).toEqual([]);
    ok(s.run((st, t) => cmd.decideGuideChange(st, david, 'approve', '', t)));
    expect(s.state.guide).toMatchObject({ version: 2, effectiveFrom: '2026-12-15' });
    expect(s.state.guide.history.at(-1)).toMatchObject({ version: 2, requestedBy: 'Mercy Wafula', approvedBy: 'David Mutua' });
    expect(s.state.pendingGuide).toBeUndefined();
    expect(readDeclarations('Glaucoma in both eyes', [], s.state.guide.entries).map((f) => f.code)).toEqual(['GLA']);
    expect(s.events.at(-1)!.changes).toEqual([{ field: 'Change 1', before: '', after: 'Adds Glaucoma (GLA): load 5%.' }]);
  });

  it('records the guide version on terms set after the change', () => {
    const s = make();
    ok(s.run((st, t) => cmd.requestGuideChange(st, mercy, withHtn(15), 'Hypertension claims are above expected', t)));
    ok(s.run((st, t) => cmd.decideGuideChange(st, david, 'approve', '', t)));
    const scheme = Object.values(s.state.schemes).find((x) => x.status === 'live' && x.endDate > '2027-06-01')!;
    const findings = readDeclarations('Hypertension, on treatment', [], s.state.guide.entries);
    expect(findings[0].outcome).toEqual({ action: 'load', loadingPct: 15 });
    ok(s.run((st, t) => cmd.addMember(st, achieng, scheme.id, { name: 'Version Test', sex: 'F', dob: '1985-01-01', relation: 'principal', categoryId: scheme.categories[0].id, effectiveDate: '2026-12-15', declaration: { findings, decisions: [{ action: 'load', loadingPct: 15 }] } }, t)));
    const m = Object.values(s.state.members).find((x) => x.name === 'Version Test')!;
    expect(m.terms![0]).toMatchObject({ code: 'HTN', loadingPct: 15, guideVersion: 2 });
    expect(m.terms![0].guide).toBeUndefined();
  });

  it('lets the proposer withdraw, and asks a reason to reject', () => {
    const s = make();
    ok(s.run((st, t) => cmd.requestGuideChange(st, mercy, [...GUIDE, gla], 'Add glaucoma', t)));
    expect(s.run((st, t) => cmd.decideGuideChange(st, david, 'withdraw', '', t)).error).toMatch(/Only the manager who proposed/);
    expect(s.run((st, t) => cmd.decideGuideChange(st, david, 'reject', '', t)).error).toMatch(/Say why/);
    ok(s.run((st, t) => cmd.decideGuideChange(st, mercy, 'withdraw', '', t)));
    expect(s.state.pendingGuide).toBeUndefined();
    expect(s.state.guide.version).toBe(1);
  });

  it('refuses terms for a condition that is no longer in the guide', () => {
    const s = make();
    const findings = readDeclarations('Obesity', [], s.state.guide.entries);
    ok(s.run((st, t) => cmd.requestGuideChange(st, mercy, GUIDE.filter((e) => e.code !== 'OBS'), 'Obesity is rated through the age bands', t)));
    ok(s.run((st, t) => cmd.decideGuideChange(st, david, 'approve', '', t)));
    const scheme = Object.values(s.state.schemes).find((x) => x.status === 'live' && x.endDate > '2027-06-01')!;
    const r = s.run((st, t) => cmd.addMember(st, achieng, scheme.id, { name: 'Gone Test', sex: 'M', dob: '1985-01-01', relation: 'principal', categoryId: scheme.categories[0].id, effectiveDate: '2026-12-15', declaration: { findings, decisions: [{ action: 'load', loadingPct: 10 }] } }, t));
    expect(r.error).toMatch(/no longer in the underwriting guide/);
  });
});
