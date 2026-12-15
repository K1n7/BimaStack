import { describe, expect, it } from 'vitest';
import { LedgerStore } from '../store';
import * as cmd from '../commands';
import { noteDocument, receiptDocument, receiptsForScheme, paymentsOn, DEMO_NOTICE, documentFileName, type BillingDoc } from '../documents';
import type { Actor } from '../types';

const NOW = Date.parse('2026-12-15T07:00:00Z');
const TODAY = '2026-12-15';
const make = () => new LedgerStore({ storage: null, anchor: NOW });
const achieng: Actor = { name: 'Achieng Otieno', role: 'underwriter' };
const faith: Actor = { name: 'Faith Njeri', role: 'finance' };
const ok = (r: { error: string | null }) => expect(r.error).toBeNull();
/** The breakdown has to add up to what the ledger billed. */
const linesTotal = (d: BillingDoc) => d.lines.reduce((a, l) => a + (l.negative ? -l.amount : l.amount), 0);

describe('debit notes', () => {
  it('break new business down into book premium, loading and discount that add up to the note', () => {
    const s = make();
    const q = Object.values(s.state.quotes).find((x) => x.status === 'quoted')!;
    ok(s.run((st, t) => cmd.adjustQuotePricing(st, achieng, q.id, 20, 5, 'Manual work; volume discount', t)));
    ok(s.run((st, t) => cmd.bindQuote(st, achieng, q.id, t)));
    const note = Object.values(s.state.notes).find((n) => n.sourceId === q.id)!;
    const d = noteDocument(s.state, note.id, TODAY);
    expect(d).toMatchObject({ kind: 'debit_note', title: 'Debit note', number: note.id, status: { label: 'Due', tone: 'due' } });
    expect(d.lines.map((l) => l.label)).toEqual(['New business: annual premium', 'Loading 20%', 'Discount 5%']);
    expect(linesTotal(d)).toBe(note.amount);
    expect(d.totals).toEqual([
      { label: 'Note total', amount: note.amount }, { label: 'Paid to date', amount: 0 }, { label: 'Balance due', amount: note.amount, strong: true },
    ]);
    expect(d.notes[0]).toMatch(/paybill 000000 \(demo\), account POL-/);
    expect(d.party).toMatchObject({ heading: 'Bill to', name: q.schemeName });
  });

  it('show a repriced endorsement as base premium, loading and discount', () => {
    const s = make();
    const e = Object.values(s.state.endorsements).find((x) => x.premiumDelta > 0 && x.status !== 'reversed' && !x.pricing
      && Object.values(s.state.notes).some((n) => n.sourceId === x.id && n.kind === 'debit' && n.paid === 0))!;
    ok(s.run((st, t) => cmd.adjustEndorsementPricing(st, achieng, e.id, 25, 10, 'Pre-existing condition declared', t)));
    const note = Object.values(s.state.notes).find((n) => n.sourceId === e.id && n.kind === 'debit')!;
    const d = noteDocument(s.state, note.id, TODAY);
    expect(d.lines[0]).toMatchObject({ amount: e.premiumDelta });
    expect(d.lines.slice(1).map((l) => l.label)).toEqual(['Loading 25%', 'Discount 10%']);
    expect(linesTotal(d)).toBe(note.amount);
    expect(d.facts.find((f) => f.label === 'Raised for')?.value).toEqual({ text: e.id });
  });

  it('list the receipts paid against the note, and say when it is paid', () => {
    const s = make();
    const paid = Object.values(s.state.notes).find((n) => n.kind === 'debit' && n.paid >= n.amount && paymentsOn(s.state, n.id).length)!;
    const d = noteDocument(s.state, paid.id, TODAY);
    expect(d.status).toEqual({ label: 'Paid', tone: 'paid' });
    expect(d.table!.rows.length).toBe(paymentsOn(s.state, paid.id).length);
    expect(d.totals.at(-1)).toEqual({ label: 'Balance due', amount: 0, strong: true });
  });

  it('calls an unpaid note past its due date overdue', () => {
    const s = make();
    const late = Object.values(s.state.notes).find((n) => n.kind === 'debit' && n.paid === 0 && n.dueDate < TODAY);
    if (late) expect(noteDocument(s.state, late.id, TODAY).status.tone).toBe('overdue');
  });
});

describe('credit notes', () => {
  it('show the amount credited and no payment instructions', () => {
    const s = make();
    const cn = Object.values(s.state.notes).find((n) => n.kind === 'credit')!;
    const d = noteDocument(s.state, cn.id, TODAY);
    expect(d).toMatchObject({ kind: 'credit_note', title: 'Credit note', status: { tone: 'credit' }, party: { heading: 'Credit to' } });
    expect(d.totals).toEqual([{ label: 'Amount credited', amount: cn.amount, strong: true }]);
    expect(d.table).toBeUndefined();
    expect(d.notes.join(' ')).not.toMatch(/paybill/);
  });
});

describe('receipts', () => {
  it('show what was received and where it went, and hold the rest on account', () => {
    const s = make();
    const r = Object.values(s.state.receipts).find((x) => x.allocations.length === 0)!;
    const owing = Object.values(s.state.notes).filter((n) => n.kind === 'debit' && n.amount - n.paid > 0)
      .sort((a, b) => (a.amount - a.paid) - (b.amount - b.paid)).find((n) => n.amount - n.paid < r.amount);
    if (!owing) return;
    ok(s.run((st, t) => cmd.allocateReceipt(st, faith, r.id, owing.id, t)));
    const d = receiptDocument(s.state, r.id);
    const owed = owing.amount - owing.paid;
    expect(d).toMatchObject({ kind: 'receipt', title: 'Receipt', number: r.id, status: { label: 'Part allocated' }, party: { heading: 'Received from', name: r.payer } });
    expect(d.lines).toHaveLength(1);
    expect(d.lines[0]).toMatchObject({ amount: owed });
    expect(d.totals).toEqual([
      { label: 'Applied to notes', amount: owed }, { label: 'Held on account', amount: r.amount - owed }, { label: 'Amount received', amount: r.amount, strong: true },
    ]);
  });

  it('only gives a scheme the receipts that went wholly to its own notes', () => {
    const s = make();
    const r = Object.values(s.state.receipts).find((x) => x.allocations.length > 0)!;
    const schemeId = s.state.notes[r.allocations[0].noteId].schemeId;
    const mine = receiptsForScheme(s.state, schemeId);
    expect(mine.map((x) => x.id)).toContain(r.id);
    for (const x of mine) for (const a of x.allocations) expect(s.state.notes[a.noteId].schemeId).toBe(schemeId);
    const other = Object.values(s.state.schemes).find((x) => x.id !== schemeId)!;
    expect(receiptsForScheme(s.state, other.id).map((x) => x.id)).not.toContain(r.id);
  });
});

describe('every document', () => {
  it('carries the synthetic-data notice and a safe file name', () => {
    expect(DEMO_NOTICE).toMatch(/synthetic/);
    expect(documentFileName({ number: 'DN-26-01022' })).toBe('DN-26-01022.pdf');
  });
});
