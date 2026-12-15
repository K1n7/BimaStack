import { describe, expect, it } from 'vitest';
import { fieldLine, linesFromItems } from '../pdf-read';
import { readProposal } from '../../domain/underwriting';

describe('reading a PDF', () => {
  it('rebuilds lines from positioned text, top to bottom and left to right', () => {
    const items = [
      { str: 'Kisumu Fresh Produce Ltd', x: 160, y: 700, w: 120 },
      { str: 'Name of company:', x: 48, y: 700.6, w: 90 },
      { str: '1. Jane Wairimu - asthma', x: 48, y: 650, w: 110 },
      { str: 'MEDICAL DECLARATIONS', x: 48, y: 670, w: 120 },
      { str: '', x: 0, y: 0, w: 0 },
    ];
    expect(linesFromItems(items)).toEqual(['Name of company: Kisumu Fresh Produce Ltd', 'MEDICAL DECLARATIONS', '1. Jane Wairimu - asthma']);
  });

  it('turns filled form fields into lines, and skips empty ones and unticked boxes', () => {
    expect(fieldLine({ subtype: 'Widget', fieldName: 'company_name', fieldValue: 'Kisumu Fresh Produce Ltd' })).toBe('company name: Kisumu Fresh Produce Ltd');
    expect(fieldLine({ subtype: 'Widget', fieldName: 'f1', alternativeText: 'Name of company', fieldValue: 'Test Ltd' })).toBe('Name of company: Test Ltd');
    expect(fieldLine({ subtype: 'Widget', fieldName: 'asthma', checkBox: true, fieldValue: 'Yes' })).toBe('asthma: Yes');
    expect(fieldLine({ subtype: 'Widget', fieldName: 'diabetes', checkBox: true, fieldValue: 'Off' })).toBeNull();
    expect(fieldLine({ subtype: 'Widget', fieldName: 'blank', fieldValue: '' })).toBeNull();
    expect(fieldLine({ subtype: 'Link' })).toBeNull();
  });

  it('gives the proposal reader lines it can use', () => {
    const lines = linesFromItems([{ str: 'Name of company:', x: 48, y: 700, w: 90 }, { str: 'Kisumu Fresh Produce Ltd', x: 160, y: 700, w: 120 }]);
    expect(readProposal(lines.join('\n'), [], 2026).schemeName?.value).toBe('Kisumu Fresh Produce Ltd');
  });
});
