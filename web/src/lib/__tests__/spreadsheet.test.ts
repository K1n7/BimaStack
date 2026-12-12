import { describe, expect, it } from 'vitest';
import { parseDelimited, readSpreadsheet, SpreadsheetError } from '../spreadsheet';
import { importCensus, proposeMapping } from '../../domain/census-import';
// Vite inlines each workbook as a data URL, so the tests need no Node file APIs.
import messy from './fixtures/census-messy.xlsx?inline';
import shared from './fixtures/census-shared-strings.xlsx?inline';

const FIXTURES: Record<string, string> = { 'census-messy.xlsx': messy, 'census-shared-strings.xlsx': shared };
const fixture = async (name: string) => (await fetch(FIXTURES[name])).blob();

describe('reading Excel files', () => {
  it('reads cell text, numbers, entities and gaps from a workbook written by openpyxl', async () => {
    const rows = await readSpreadsheet(await fixture('census-messy.xlsx'));
    expect(rows[0][0]).toBe('SUNRISE LOGISTICS LTD – MEDICAL CENSUS');
    expect(rows[1]).toEqual([]);                                   // the blank row under the title is kept
    expect(rows[2]).toEqual(['Member No', 'Surname', 'Other Names', 'Relationship', 'Sex', 'Date of Birth', 'ID Number', 'Mobile']);
    expect(rows[3][5]).toBe('31120');                              // a date cell is a serial number
    expect(rows[6][2]).toBe('Faith & Joy');
  });

  it('reads shared and rich-text strings the way Excel itself writes them', async () => {
    const rows = await readSpreadsheet(await fixture('census-shared-strings.xlsx'));
    expect(rows[1]).toEqual(['Staff No', 'Name', 'Gender', 'DOB', 'Relation']);
    expect(rows[2][1]).toBe('Wanjiru Kamau');                      // two formatted runs, one name
    expect(rows[3].slice(3)).toEqual(['31120.5', 'Husband', 'TRUE', '2']);
  });

  it('turns the messy workbook into a census end to end', async () => {
    const rows = await readSpreadsheet(await fixture('census-messy.xlsx'));
    const r = importCensus(rows, proposeMapping(rows, '2027-01-01'), '2027-01-01');
    expect(r.lines).toEqual([
      { name: 'James Kioko Mutua', relation: 'principal', sex: 'M', dob: '1985-03-14', family: 0 },
      { name: 'Esther Mwende Mutua', relation: 'spouse', sex: 'F', dob: '1987-11-02', family: 0 },
      { name: 'Brian Mutua', relation: 'child', sex: 'M', dob: '2015-06-05', family: 0 },
      { name: 'Faith & Joy Chebet', relation: 'principal', sex: 'F', dob: '1992-07-30', family: 3 },
    ]);
  });

  it('explains what to do with an old .xls file', async () => {
    const xls = new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])]);
    await expect(readSpreadsheet(xls)).rejects.toThrow(SpreadsheetError);
    await expect(readSpreadsheet(xls)).rejects.toThrow('.xlsx or .csv');
  });
});

describe('reading CSV and pasted text', () => {
  it('honours quotes, doubled quotes and Windows line ends', () => {
    expect(parseDelimited('﻿Name,Note\r\n"Wanjiku, Jane","said ""hi"""\r\nOtieno,\r\n')).toEqual([
      ['Name', 'Note'], ['Wanjiku, Jane', 'said "hi"'], ['Otieno', ''],
    ]);
  });

  it('detects tab and semicolon separators', () => {
    expect(parseDelimited('Name\tDOB\nJane\t1988-04-12')).toEqual([['Name', 'DOB'], ['Jane', '1988-04-12']]);
    expect(parseDelimited('Name;DOB\nJane;12/04/1988')).toEqual([['Name', 'DOB'], ['Jane', '12/04/1988']]);
  });
});
