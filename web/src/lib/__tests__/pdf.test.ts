import { describe, expect, it } from 'vitest';
import { PdfDocument, fit, pdfDate, pdfString, svgPathToPdf, textWidth, winAnsi, wrap } from '../pdf';
import { renderBillingPdf } from '../billing-pdf';
import { LedgerStore } from '../../domain/store';
import { noteDocument, receiptDocument } from '../../domain/documents';

const latin1 = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join('');

/** Checks that every xref offset points at the object it names, as a PDF reader would. */
function checkXref(pdf: string) {
  const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(pdf)![1]);
  expect(pdf.slice(start, start + 4)).toBe('xref');
  const [, count] = /^xref\n0 (\d+)\n/.exec(pdf.slice(start))!.map(Number);
  const rows = pdf.slice(start).split('\n').slice(2, 2 + count);
  expect(rows[0]).toBe('0000000000 65535 f ');
  rows.slice(1).forEach((row, i) => {
    const off = Number(row.slice(0, 10));
    expect(pdf.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
  });
  for (const m of pdf.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
    const from = m.index! + m[0].length;
    expect(pdf.slice(from + Number(m[1]), from + Number(m[1]) + 10)).toBe('\nendstream');
  }
  return count - 1;
}

describe('pdf text', () => {
  it('measures Helvetica from the standard metrics', () => {
    expect(textWidth('Hello', 10)).toBeCloseTo(22.78, 2);
    expect(textWidth('KES 1,250', 10, 'bold')).toBeCloseTo(48.36, 2);
    expect(textWidth('1234567890', 10)).toBeCloseTo(55.6, 2); // digits share one width, so amounts line up
  });

  it('encodes to WinAnsi and escapes what a PDF string needs', () => {
    expect(winAnsi('A–B—C…')).toEqual([65, 0x96, 66, 0x97, 67, 0x85]);
    expect(winAnsi('−5')).toEqual([0x96, 53]);
    expect(winAnsi('é')).toEqual([0xe9]);
    expect(winAnsi('漢')).toEqual([0x3f]);
    expect(pdfString('a (b) \\ c')).toBe('(a \\(b\\) \\\\ c)');
    expect(pdfString('café · 2')).toBe('(caf\\351 \\267 2)');
  });

  it('wraps at spaces and fits with an ellipsis', () => {
    const lines = wrap('Pay by M-Pesa to paybill 000000 so the payment matches this policy on its own.', 150, 10);
    expect(lines.length).toBeGreaterThan(1);
    lines.forEach((l) => expect(textWidth(l, 10)).toBeLessThanOrEqual(150));
    expect(lines.join(' ')).toBe('Pay by M-Pesa to paybill 000000 so the payment matches this policy on its own.');
    const f = fit('Ongata Rongai Bakery and Confectioners Limited', 100, 10);
    expect(f.endsWith('…')).toBe(true);
    expect(textWidth(f, 10)).toBeLessThanOrEqual(100);
  });

  it('turns SVG paths into PDF operators, with quadratic curves as cubics', () => {
    expect(svgPathToPdf('M0 0H10V10L0 10Z', (x, y) => [x, y])).toBe('0 0 m 10 0 l 10 10 l 0 10 l h');
    expect(svgPathToPdf('M0 0Q3 3 6 0', (x, y) => [x, y])).toBe('0 0 m 2 2 4 2 6 0 c');
    expect(() => svgPathToPdf('m0 0l5 5', (x, y) => [x, y])).toThrow(/Relative/);
  });

  it('dates the file in East Africa Time', () => {
    expect(pdfDate(new Date('2026-12-15T21:30:05Z'))).toBe("D:20261216003005+03'00'");
  });
});

describe('pdf file', () => {
  it('writes a file whose cross-reference table points at every object', () => {
    const pdf = new PdfDocument({ title: 'Test (one)', created: new Date('2026-12-15T07:00:00Z') });
    pdf.addPage().text(48, 60, 'Hello (world)', { size: 12 }).rect(48, 80, 100, 20, { r: 4, fill: [0, 0.5, 0.5] });
    pdf.addPage().line(48, 48, 200, 48, [0, 0, 0]);
    const out = latin1(pdf.toBytes());
    expect(out.startsWith('%PDF-1.4\n')).toBe(true);
    expect(checkXref(out)).toBe(9); // catalog, pages, two fonts, two pages with contents, info
    expect(out).toContain('/Count 2');
    expect(out).toContain('(Hello \\(world\\)) Tj');
    expect(out).toContain('/Title (Test \\(one\\))');
  });

  it('renders notes and receipts from the synthetic book', () => {
    const NOW = Date.parse('2026-12-15T07:00:00Z');
    const store = new LedgerStore({ storage: null, anchor: NOW });
    const s = store.state;
    const debit = Object.values(s.notes).find((n) => n.kind === 'debit')!;
    const credit = Object.values(s.notes).find((n) => n.kind === 'credit')!;
    const receipt = Object.values(s.receipts).find((r) => r.allocations.length > 0)!;
    const docs = [noteDocument(s, debit.id, '2026-12-15'), noteDocument(s, credit.id, '2026-12-15'), receiptDocument(s, receipt.id)];
    const out = latin1(renderBillingPdf(docs, { generatedBy: 'Faith Njeri', now: new Date(NOW) }));
    expect(checkXref(out)).toBeGreaterThanOrEqual(4 + 2 * 3 + 1);
    for (const id of [debit.id, credit.id, receipt.id]) expect(out).toContain(`(${id}) Tj`);
    expect(out).toContain('(Synthetic demo data  \\267  not a real insurance document) Tj');
    expect(out).toContain('/Title (3 billing documents)');
    expect(/[^\x00-\x7f]/.test(out.slice(15))).toBe(false); // ASCII after the binary marker
  });
});
