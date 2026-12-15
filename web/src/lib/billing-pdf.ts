// Draws debit notes, credit notes and receipts as A4 PDFs, one document per page (more if it runs long).
import { DEMO_NOTICE, type BillingDoc, type DocValue } from '../domain/documents';
import { LOCKUP, MARK_BARS, MARK_TILE, WORDMARK_PATH } from './brand-mark';
import { A4, PdfDocument, PdfPage, fit, rgb, textWidth, wrap, type Rgb } from './pdf';
import { date, dateTime, kes, num } from './format';

const C = {
  ink: rgb('#12201f'), muted: rgb('#4f5d5c'), subtle: rgb('#5e6b6a'), border: rgb('#dbe2e2'),
  sunken: rgb('#f5f7f7'), brand: rgb('#0b5d6b'), brandSubtle: rgb('#e3f0f1'),
  demoBg: rgb('#fcf1dc'), demoInk: rgb('#8a5300'),
};
const TONES: Record<BillingDoc['status']['tone'], [Rgb, Rgb]> = {
  paid: [rgb('#e4f3e9'), rgb('#1b7340')], due: [rgb('#fcf1dc'), rgb('#8a5300')], overdue: [rgb('#fbe9e6'), rgb('#b3382b')],
  partial: [rgb('#e6eef8'), rgb('#24518c')], credit: [rgb('#e3f0f1'), rgb('#0b5d6b')], open: [rgb('#edf1f1'), rgb('#4f5d5c')],
};

const M = 48;                    // page margin
const R = A4.width - M;          // right edge of the text block
const W = R - M;
const FOOT = A4.height - 78;     // content stops above the footer

export interface RenderMeta { generatedBy: string; now: Date }

function lockup(p: PdfPage, x: number, y: number, height: number) {
  const k = height / LOCKUP.height, m = k * LOCKUP.markScale;
  p.rect(x, y, MARK_TILE.size * m, MARK_TILE.size * m, { r: MARK_TILE.r * m, fill: rgb(MARK_TILE.fill) });
  for (const b of MARK_BARS) p.rect(x + b.x * m, y + b.y * m, b.w * m, b.h * m, { r: b.r * m, fill: rgb(b.fill) });
  p.svgPath(WORDMARK_PATH, x + LOCKUP.wordmark.x * k, y + LOCKUP.wordmark.y * k, k, rgb(LOCKUP.wordmark.fill));
}

const valueText = (v: DocValue) => 'text' in v ? v.text : 'date' in v ? date(v.date) : `${date(v.from)} to ${date(v.to)}`;
const cell = (v: string | { date: string } | { amount: number }) => typeof v === 'string' ? v : 'date' in v ? date(v.date) : num(v.amount);
const amount = (n: number, negative?: boolean) => `${negative ? '−' : ''}${num(n)}`;

function pill(p: PdfPage, right: number, y: number, label: string, tone: BillingDoc['status']['tone']) {
  const [bg, ink] = TONES[tone];
  const w = textWidth(label, 8.5, 'bold') + 16;
  p.rect(right - w, y, w, 17, { r: 8.5, fill: bg });
  p.text(right - w / 2, y + 11.6, label, { size: 8.5, font: 'bold', color: ink, align: 'center' });
}

class Cursor {
  page!: PdfPage;
  y = 0;
  constructor(private pdf: PdfDocument, private doc: BillingDoc) {}
  first() { this.page = this.frame(false); }
  ensure(h: number) { if (this.y + h > FOOT) this.page = this.frame(true); }
  private frame(continued: boolean) {
    const p = this.pdf.addPage();
    p.rect(0, 0, A4.width, 22, { fill: C.demoBg });
    p.text(A4.width / 2, 14.5, 'Synthetic demo data  ·  not a real insurance document', { size: 8, font: 'bold', color: C.demoInk, align: 'center' });
    lockup(p, M, 44, continued ? 18 : 26);
    if (continued) {
      p.text(R, 58, `${this.doc.title} ${this.doc.number} (continued)`, { size: 10, font: 'bold', color: C.ink, align: 'right' });
      p.line(M, 76, R, 76, C.border);
      this.y = 96;
    } else this.y = 0;
    return p;
  }
}

function drawDocument(pdf: PdfDocument, doc: BillingDoc) {
  const cur = new Cursor(pdf, doc);
  cur.first();
  let p = cur.page;

  // Title block, top right
  p.text(R, 64, doc.title, { size: 22, font: 'bold', color: C.ink, align: 'right' });
  p.text(R, 82, doc.number, { size: 11, color: C.muted, align: 'right' });
  pill(p, R, 90, doc.status.label, doc.status.tone);
  p.line(M, 122, R, 122, C.border);

  // Party, left; facts, right
  let ly = 146;
  p.text(M, ly, doc.party.heading.toUpperCase(), { size: 7.5, font: 'bold', color: C.subtle });
  ly += 17;
  for (const l of wrap(doc.party.name, 230, 12.5, 'bold')) { p.text(M, ly, l, { size: 12.5, font: 'bold', color: C.ink }); ly += 15; }
  for (const l of doc.party.lines) { p.text(M, ly, fit(l, 230, 9.5), { size: 9.5, color: C.muted }); ly += 13; }

  const fx = 318, vx = 404, vw = R - vx;
  let fy = 146;
  const facts = doc.kind === 'receipt' ? doc.facts : [{ label: 'Date', value: { date: doc.issued } as DocValue }, ...doc.facts];
  for (const f of facts) {
    p.text(fx, fy, f.label, { size: 9, color: C.subtle });
    const lines = wrap(valueText(f.value), vw, 9, 'bold').slice(0, 3);
    lines.forEach((l, i) => p.text(vx, fy + i * 12, l, { size: 9, font: 'bold', color: C.ink }));
    fy += 12 * lines.length + 5;
  }
  cur.y = Math.max(ly, fy) + 18;

  // Lines
  const head = () => {
    p.rect(M, cur.y, W, 22, { fill: C.sunken });
    p.text(M + 10, cur.y + 14.5, doc.linesHeading, { size: 8.5, font: 'bold', color: C.muted });
    p.text(R - 10, cur.y + 14.5, 'Amount (KES)', { size: 8.5, font: 'bold', color: C.muted, align: 'right' });
    cur.y += 22;
  };
  head();
  if (!doc.lines.length) {
    p.text(M + 10, cur.y + 18, 'Nothing applied yet.', { size: 9.5, color: C.subtle });
    cur.y += 28;
  }
  for (const line of doc.lines) {
    const indent = line.sub ? 22 : 10;
    const labelW = W - 130 - indent;
    const details = line.detail ? wrap(line.detail, labelW, 8.5).slice(0, 4) : [];
    const h = 14 + 13 + details.length * 11;
    cur.ensure(h + 4);
    if (cur.page !== p) { p = cur.page; head(); }
    const by = cur.y + 18;
    p.text(M + indent, by, fit(line.label, labelW, line.sub ? 9.5 : 10, line.sub ? 'regular' : 'bold'), { size: line.sub ? 9.5 : 10, font: line.sub ? 'regular' : 'bold', color: line.sub ? C.muted : C.ink });
    p.text(R - 10, by, amount(line.amount, line.negative), { size: 10, color: line.sub ? C.muted : C.ink, align: 'right' });
    details.forEach((d, i) => p.text(M + indent, by + 13 + i * 11, d, { size: 8.5, color: C.subtle }));
    cur.y += h;
    p.line(M, cur.y, R, cur.y, C.border);
  }

  // Totals, right-aligned block
  cur.y += 8;
  cur.ensure(doc.totals.length * 22 + 10);
  p = cur.page;
  const tx = R - 230;
  for (const t of doc.totals) {
    if (t.strong) {
      p.rect(tx, cur.y + 2, 230, 26, { r: 4, fill: C.brandSubtle });
      p.text(tx + 10, cur.y + 19.5, t.label, { size: 10.5, font: 'bold', color: C.brand });
      p.text(R - 10, cur.y + 19.5, kes(t.amount), { size: 12, font: 'bold', color: C.brand, align: 'right' });
      cur.y += 32;
    } else {
      p.text(tx + 10, cur.y + 16, t.label, { size: 9.5, color: C.muted });
      p.text(R - 10, cur.y + 16, kes(t.amount), { size: 9.5, color: C.ink, align: 'right' });
      cur.y += 22;
    }
  }

  // Supporting table, such as payments received on a debit note
  if (doc.table) {
    const t = doc.table;
    cur.y += 16;
    cur.ensure(60);
    p = cur.page;
    p.text(M, cur.y + 10, t.title.toUpperCase(), { size: 7.5, font: 'bold', color: C.subtle });
    cur.y += 18;
    const widths = [100, 80, W - 100 - 80 - 100, 100];
    const xs = widths.map((_, i) => M + widths.slice(0, i).reduce((a, b) => a + b, 0));
    const header = () => {
      p.line(M, cur.y, R, cur.y, C.border);
      t.columns.forEach((c, i) => p.text(t.align[i] === 'right' ? xs[i] + widths[i] - 6 : xs[i] + 6, cur.y + 14, c, { size: 8, font: 'bold', color: C.muted, align: t.align[i] === 'right' ? 'right' : 'left' }));
      cur.y += 20;
      p.line(M, cur.y, R, cur.y, C.border);
    };
    header();
    if (!t.rows.length) { p.text(M + 6, cur.y + 15, t.empty, { size: 9, color: C.subtle }); cur.y += 22; }
    for (const row of t.rows) {
      cur.ensure(20);
      if (cur.page !== p) { p = cur.page; header(); }
      row.forEach((v, i) => {
        const s = fit(cell(v), widths[i] - 12, 9);
        p.text(t.align[i] === 'right' ? xs[i] + widths[i] - 6 : xs[i] + 6, cur.y + 14, s, { size: 9, color: C.ink, align: t.align[i] === 'right' ? 'right' : 'left' });
      });
      cur.y += 20;
      p.line(M, cur.y, R, cur.y, C.border, 0.3);
    }
  }

  // Notes
  if (doc.notes.length) {
    cur.y += 18;
    for (const note of doc.notes) {
      const lines = wrap(note, W, 9.5);
      cur.ensure(lines.length * 13 + 4);
      p = cur.page;
      lines.forEach((l) => { p.text(M, cur.y + 10, l, { size: 9.5, color: C.muted }); cur.y += 13; });
      cur.y += 4;
    }
  }
}

function footers(pdf: PdfDocument, meta: RenderMeta) {
  const total = pdf.pages.length;
  const notice = wrap(DEMO_NOTICE, W, 7.5);
  pdf.pages.forEach((p, i) => {
    const top = A4.height - 62;
    p.line(M, top, R, top, C.border);
    notice.forEach((l, k) => p.text(M, top + 13 + k * 10, l, { size: 7.5, color: C.subtle }));
    const y = top + 13 + notice.length * 10 + 4;
    p.text(M, y, `Generated ${dateTime(meta.now.toISOString())} EAT by ${meta.generatedBy} · BimaStack`, { size: 7.5, color: C.subtle });
    p.text(R, y, `Page ${i + 1} of ${total}`, { size: 7.5, color: C.subtle, align: 'right' });
  });
}

/** One PDF holding every document given, each starting on a new page. */
export function renderBillingPdf(docs: BillingDoc[], meta: RenderMeta): Uint8Array<ArrayBuffer> {
  const title = docs.length === 1 ? `${docs[0].title} ${docs[0].number}` : `${docs.length} billing documents`;
  const pdf = new PdfDocument({ title, subject: 'Synthetic demo data', author: 'BimaStack', created: meta.now });
  for (const d of docs) drawDocument(pdf, d);
  footers(pdf, meta);
  return pdf.toBytes();
}
