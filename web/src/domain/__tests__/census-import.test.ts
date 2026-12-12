import { describe, expect, it } from 'vitest';
import { applySuggestions, importCensus, parseDate, profileColumns, proposeMapping, setMapping } from '../census-import';

const START = '2027-01-01';
const fieldOf = (p: ReturnType<typeof proposeMapping>, header: string) => p.mappings.find((m) => m.header === header)?.field;

describe('reading dates of birth', () => {
  it('reads Kenyan day-first dates and the other common shapes', () => {
    expect(parseDate('04/05/1988', 'dmy', 2026)?.iso).toBe('1988-05-04');
    expect(parseDate('04/05/1988', 'mdy', 2026)?.iso).toBe('1988-04-05');
    expect(parseDate('12-Apr-88', 'dmy', 2026)?.iso).toBe('1988-04-12');
    expect(parseDate('April 12, 1988', 'dmy', 2026)?.iso).toBe('1988-04-12');
    expect(parseDate('1st March 2001', 'dmy', 2026)?.iso).toBe('2001-03-01');
    expect(parseDate('1988-04-12', 'mdy', 2026)?.iso).toBe('1988-04-12');
    expect(parseDate('32245', 'dmy', 2026)?.iso).toBe('1988-04-12');       // an Excel date serial
    expect(parseDate('05/06/24', 'dmy', 2026)?.iso).toBe('2024-06-05');   // two-digit years: this century if not in the future
    expect(parseDate('05/06/30', 'dmy', 2026)?.iso).toBe('1930-06-05');
    expect(parseDate('1975', 'dmy', 2026)).toEqual({ iso: '1975-07-01', estimated: true });
    expect(parseDate('31/02/1990', 'dmy', 2026)).toBeNull();
    expect(parseDate('not a date', 'dmy', 2026)).toBeNull();
  });

  it('switches to month first only when the values demand it', () => {
    const us = [['Name', 'DOB'], ['Jane Doe', '04/23/1988'], ['John Doe', '01/05/1990']];
    expect(proposeMapping(us, START).dateOrder).toBe('mdy');
    const ke = [['Name', 'DOB'], ['Jane Doe', '23/04/1988'], ['John Doe', '01/05/1990']];
    expect(proposeMapping(ke, START).dateOrder).toBe('dmy');
  });
});

describe('importing a messy census', () => {
  // Title rows, split names in capitals, a staff number shared by each family, relationships in words,
  // mixed date formats, ID and phone numbers that a quote does not need, and a total row at the bottom.
  const file = [
    ['ACME LTD - STAFF MEDICAL CENSUS 2027'],
    [],
    ['S/No', 'Staff No', 'Surname', 'Name', 'Relationship', 'Gender', 'D.O.B', 'ID No', 'Phone'],
    ['1', 'EMP014', 'WANJIKU', 'JANE', 'Self', 'F', '12/04/1988', '23456789', '0712000000'],
    ['2', 'EMP014', 'WANJIKU', 'PAUL', 'Husband', 'M', '03/09/1986', '', ''],
    ['3', 'EMP014', 'WANJIKU', 'AMANI', 'Daughter', 'F', '20/02/2016', '', ''],
    ['4', 'EMP022', 'Otieno', 'Brian Odhiambo', 'Self', 'Male', '1990-11-30', '', ''],
    ['5', 'EMP022', 'Otieno', 'Kevin', 'Son', '', '15-Mar-19', '', ''],
    ['6', 'EMP022', 'Otieno', 'Grace', 'Mother', 'F', '02/02/1960', '', ''],
    [],
    ['', '', 'TOTAL', '', '', '', '', '', ''],
  ];

  it('finds the header under the title and maps every column, leaving out what a quote does not need', () => {
    const p = proposeMapping(file, START);
    expect(p.headerRow).toBe(2);
    expect(fieldOf(p, 'Staff No')).toBe('family');
    expect(fieldOf(p, 'Surname')).toBe('surname');
    expect(fieldOf(p, 'Name')).toBe('firstName');          // beside a surname column, "Name" is the first names
    expect(fieldOf(p, 'Relationship')).toBe('relation');
    expect(fieldOf(p, 'Gender')).toBe('sex');
    expect(fieldOf(p, 'D.O.B')).toBe('dob');
    for (const h of ['S/No', 'ID No', 'Phone']) expect(fieldOf(p, h)).toBe('ignore');
    expect(p.mappings.find((m) => m.header === 'ID No')!.reason).toContain('Not needed');
  });

  it('builds families with the principal first, reading names, sex and dates', () => {
    const r = importCensus(file, proposeMapping(file, START), START);
    expect(r.lines).toEqual([
      { name: 'Jane Wanjiku', relation: 'principal', sex: 'F', dob: '1988-04-12', family: 0 },
      { name: 'Paul Wanjiku', relation: 'spouse', sex: 'M', dob: '1986-09-03', family: 0 },
      { name: 'Amani Wanjiku', relation: 'child', sex: 'F', dob: '2016-02-20', family: 0 },
      { name: 'Brian Odhiambo Otieno', relation: 'principal', sex: 'M', dob: '1990-11-30', family: 3 },
      { name: 'Kevin Otieno', relation: 'child', sex: 'M', dob: '2019-03-15', family: 3 },   // sex from "Son"
    ]);
    expect(r.families).toBe(2);
    expect(r.skipped.map((x) => x.row)).toEqual([9, 11]);   // "Mother" is not covered; the total row is not a person
    expect(r.skipped[0].reason).toContain('Mother');
  });

  it('groups by member-number suffix and works out relationships, with estimates flagged', () => {
    const members = [
      ['Member No', 'Member Name', 'Sex', 'Date of Birth', 'Age'],
      ['JUB/001/00', 'Mary Akinyi', 'F', '32245', ''],
      ['JUB/001/01', 'John Akinyi', 'M', '', '40'],
      ['JUB/001/02', 'Baby Akinyi', 'F', '2020-05-01', ''],
      ['JUB/002/00', 'Peter Kamau', 'M', '1975', ''],
    ];
    const r = importCensus(members, proposeMapping(members, START), START);
    expect(r.lines.map((l) => [l.name, l.relation, l.family])).toEqual([
      ['Mary Akinyi', 'principal', 0], ['John Akinyi', 'spouse', 0], ['Baby Akinyi', 'child', 0], ['Peter Kamau', 'principal', 3],
    ]);
    expect(r.lines[0].dob).toBe('1988-04-12');
    expect(r.lines[3].dob).toBe('1975-07-01');
    const notes = r.notes.join(' ');
    expect(notes).toContain('family suffix');
    expect(notes).toContain('estimated from age');
    expect(notes).toContain('only a year');
    expect(notes).toContain('worked out from family order');
  });

  it('reads a pasted list with no header row from its values alone', () => {
    const pasted = [['Jane Wairimu', 'principal', 'F', '1988-04-12'], ['Paul Wairimu', 'spouse', 'M', '1986-09-03'], ['Amani Wairimu', 'child', 'F', '2016-02-20']];
    const p = proposeMapping(pasted, START);
    expect(p.headerRow).toBe(-1);
    expect(p.mappings.map((m) => m.field)).toEqual(['name', 'relation', 'sex', 'dob']);
    expect(importCensus(pasted, p, START).lines.map((l) => l.family)).toEqual([0, 0, 0]);
  });
});

describe('a person and the on-device assistant can change the mapping', () => {
  const file = [
    ['Jina', 'Uhusiano', 'Kategoria', 'Mwaka'],
    ['Jane Doe', 'Self', 'Mke', '1988'],
    ['John Doe', 'Husband', 'Mme', '1986'],
    ['Amy Doe', 'Daughter', 'Mke', '2016'],
    ['Sam Roe', 'Self', 'Mme', '1979'],
    ['Ann Roe', 'Wife', 'Mke', '1981'],
  ];

  it('lets a person choose, releasing the column that held the field before', () => {
    const p = proposeMapping(file, START);
    const next = setMapping(p.mappings, 2, 'relation');
    expect(next[2]).toMatchObject({ field: 'relation', source: 'person' });
    expect(next[1].field).toBe('ignore');
  });

  it('shows the assistant headers and value shapes only, never names', () => {
    const p = proposeMapping(file, START);
    const profiles = profileColumns(file, p, START);
    const kategoria = profiles.find((x) => x.header === 'Kategoria')!;
    expect(kategoria.distinct).toEqual(['mke', 'mme']);                  // short repeated codes are fine to show
    expect(JSON.stringify(profiles)).not.toContain('Jane');               // names never leave the mapping step
  });

  it('accepts only valid suggestions for unplaced columns', () => {
    const p = proposeMapping(file, START);
    const kat = p.mappings.find((m) => m.header === 'Kategoria')!;
    expect(kat.source).toBe('none');
    const next = applySuggestions(p.mappings, [
      { column: kat.index, field: 'sex', reason: 'Mke and Mme are Swahili for wife and husband.' },
      { column: 0, field: 'surname' },             // already placed by its header: left alone
      { column: 3, field: 'salary' },              // not a field: rejected
    ]);
    expect(next[kat.index]).toMatchObject({ field: 'sex', source: 'assistant' });
    expect(next[kat.index].reason).toContain('Check it');
    expect(next[0].field).toBe(p.mappings[0].field);
    expect(next[3].field).toBe(p.mappings[3].field);
  });
});
