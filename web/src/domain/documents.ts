// What goes on a debit note, credit note or receipt. Plain data: lib/billing-pdf.ts draws it.
// Every amount here comes from the ledger; nothing is recomputed in a way that could disagree with it.
import type { State } from './ledger';
import type { DebitNote, Receipt, Scheme } from './types';
import { PLANS, rateCensus } from './rating';

export type BillingDocKind = 'debit_note' | 'credit_note' | 'receipt';

export type DocValue = { text: string } | { date: string } | { from: string; to: string };

export interface DocLine {
  label: string;
  /** Second line in smaller type, such as how the amount was worked out. */
  detail?: string;
  amount: number;
  /** Shown with a minus sign. */
  negative?: boolean;
  /** A sub-line of the breakdown, shown indented and muted. */
  sub?: boolean;
}

export interface DocTable { title: string; columns: string[]; align: ('left' | 'right')[]; rows: (string | { date: string } | { amount: number })[][]; empty: string }

export interface BillingDoc {
  kind: BillingDocKind;
  title: string;
  number: string;
  issued: string;
  status: { label: string; tone: 'paid' | 'due' | 'overdue' | 'credit' | 'partial' | 'open' };
  party: { heading: string; name: string; lines: string[] };
  facts: { label: string; value: DocValue }[];
  linesHeading: string;
  lines: DocLine[];
  totals: { label: string; amount: number; strong?: boolean }[];
  table?: DocTable;
  notes: string[];
  schemeId?: string;
}

/** Shown on every document so a download can never pass for a real record. */
export const DEMO_NOTICE = 'BimaStack is a demonstration system. Every name, amount and number on this document is synthetic. It is not a tax invoice or a contract of insurance.';
export const PAYBILL = '000000 (demo)';

const ENDORSEMENT_LABEL: Record<string, string> = {
  member_add: 'Member addition', member_delete: 'Member deletion', category_move: 'Category move',
  premium_adjustment: 'Premium adjustment', plan_change: 'Plan change',
};

function schemeFacts(s: State, scheme: Scheme): BillingDoc['facts'] {
  const plans = [...new Set(scheme.categories.map((c) => c.plan))].map((p) => PLANS[p].name).join(', ');
  return [
    { label: 'Policy', value: { text: scheme.id } },
    { label: 'Cover period', value: { from: scheme.startDate, to: scheme.endDate } },
    ...(plans ? [{ label: 'Plan', value: { text: plans } }] : []),
    { label: 'Intermediary', value: { text: s.intermediaries[scheme.intermediaryId]?.name ?? scheme.intermediaryId } },
  ];
}

const party = (heading: string, scheme: Scheme) => ({ heading, name: scheme.name, lines: [`Policy ${scheme.id}`, `${scheme.industry}, ${scheme.county} County`] });

/** Receipts that put money on this note, oldest first. */
export function paymentsOn(s: State, noteId: string) {
  return Object.values(s.receipts)
    .flatMap((r) => r.allocations.filter((a) => a.noteId === noteId).map((a) => ({ receipt: r, amount: a.amount })))
    .sort((a, b) => a.receipt.date.localeCompare(b.receipt.date));
}

/** How the amount on a note was built up, when the ledger says so exactly; otherwise one line. */
function noteLines(s: State, note: DebitNote): DocLine[] {
  const one: DocLine[] = [{ label: note.reason, amount: note.amount }];
  const q = note.sourceId ? s.quotes[note.sourceId] : undefined;
  if (q) {
    const r = rateCensus(q.census, q.plan, q.startDate, q.discountPct, q.loadingPct);
    if (r.net !== note.amount) return one;
    return [
      { label: note.reason, detail: `${r.lives} lives (${r.principals} principals) on ${PLANS[q.plan].name}, from quote ${q.id}`, amount: r.gross },
      ...(r.loading ? [{ label: `Loading ${q.loadingPct}%`, amount: r.loading, sub: true }] : []),
      ...(r.discount ? [{ label: `Discount ${q.discountPct}%`, amount: r.discount, negative: true, sub: true }] : []),
    ];
  }
  const e = note.sourceId ? s.endorsements[note.sourceId] : undefined;
  if (e) {
    const label = `${ENDORSEMENT_LABEL[e.type] ?? 'Endorsement'} ${e.id}`;
    const detail = e.details?.member ? `${e.details.member}. ${e.basis}` : e.basis;
    const p = e.pricing;
    if (p && note.amount === Math.abs(e.premiumDelta) && note.kind === 'debit') {
      const loading = Math.round(p.basePremium * p.loadingPct / 100);
      const discount = p.basePremium + loading - note.amount;
      return [
        { label, detail, amount: p.basePremium },
        ...(loading ? [{ label: `Loading ${p.loadingPct}%`, amount: loading, sub: true }] : []),
        ...(discount ? [{ label: `Discount ${p.discountPct}%`, amount: discount, negative: true, sub: true }] : []),
      ];
    }
    return [{ label: note.reason === `Refund for ${e.id}` || note.reason.startsWith('Reversal') ? note.reason : label, detail, amount: note.amount }];
  }
  return one;
}

export function noteDocument(s: State, noteId: string, today: string): BillingDoc {
  const note = s.notes[noteId];
  if (!note) throw new Error(`No note ${noteId}`);
  const scheme = s.schemes[note.schemeId];
  const lines = noteLines(s, note);
  const sourceFacts: BillingDoc['facts'] = note.sourceId ? [{ label: 'Raised for', value: { text: note.sourceId } }] : [];
  const e = note.sourceId ? s.endorsements[note.sourceId] : undefined;
  if (e) sourceFacts.push({ label: 'Effective', value: { date: e.effectiveDate } });

  if (note.kind === 'credit') {
    return {
      kind: 'credit_note', title: 'Credit note', number: note.id, issued: note.date,
      status: { label: 'Credit', tone: 'credit' },
      party: party('Credit to', scheme),
      facts: [...schemeFacts(s, scheme), ...sourceFacts],
      linesHeading: 'Premium returned', lines,
      totals: [{ label: 'Amount credited', amount: note.amount, strong: true }],
      notes: ['This credit note records premium returned to the policyholder for the change described above.'],
      schemeId: scheme.id,
    };
  }

  const payments = paymentsOn(s, note.id);
  const balance = Math.max(0, note.amount - note.paid);
  const status: BillingDoc['status'] = balance === 0 ? { label: 'Paid', tone: 'paid' }
    : note.paid > 0 ? { label: 'Part-paid', tone: 'partial' }
    : note.dueDate < today ? { label: 'Overdue', tone: 'overdue' }
    : { label: 'Due', tone: 'due' };
  return {
    kind: 'debit_note', title: 'Debit note', number: note.id, issued: note.date, status,
    party: party('Bill to', scheme),
    facts: [...schemeFacts(s, scheme), { label: 'Due date', value: { date: note.dueDate } }, ...sourceFacts],
    linesHeading: 'Premium', lines,
    totals: [
      { label: 'Note total', amount: note.amount },
      { label: 'Paid to date', amount: note.paid },
      { label: 'Balance due', amount: balance, strong: true },
    ],
    table: {
      title: 'Payments received', columns: ['Receipt', 'Date', 'Reference', 'Amount'], align: ['left', 'left', 'left', 'right'],
      rows: payments.map((p) => [p.receipt.id, { date: p.receipt.date }, p.receipt.narration, { amount: p.amount }]),
      empty: 'No payments yet.',
    },
    notes: balance > 0
      ? [`Pay by M-Pesa to paybill ${PAYBILL}, account ${scheme.id}, so the payment matches this policy on its own.`]
      : ['Paid in full. Thank you.'],
    schemeId: scheme.id,
  };
}

export const unallocatedOf = (r: Receipt) => r.amount - r.allocations.reduce((a, x) => a + x.amount, 0);

export function receiptDocument(s: State, receiptId: string): BillingDoc {
  const r = s.receipts[receiptId];
  if (!r) throw new Error(`No receipt ${receiptId}`);
  const applied = r.amount - unallocatedOf(r);
  const left = unallocatedOf(r);
  const schemes = [...new Set(r.allocations.map((a) => s.notes[a.noteId]?.schemeId).filter(Boolean))] as string[];
  const only = schemes.length === 1 ? s.schemes[schemes[0]] : undefined;
  return {
    kind: 'receipt', title: 'Receipt', number: r.id, issued: r.date,
    status: left === 0 ? { label: 'Allocated', tone: 'paid' } : applied > 0 ? { label: 'Part allocated', tone: 'partial' } : { label: 'Not yet allocated', tone: 'open' },
    party: { heading: 'Received from', name: r.payer, lines: only ? [`Policy ${only.id}`, ...(only.name !== r.payer ? [only.name] : [])] : [] },
    facts: [
      { label: 'Date received', value: { date: r.date } },
      { label: 'Reference', value: { text: r.narration } },
      ...(only ? [{ label: 'Intermediary', value: { text: s.intermediaries[only.intermediaryId]?.name ?? only.intermediaryId } }] : []),
    ],
    linesHeading: 'Applied to',
    lines: r.allocations.map((a) => {
      const n = s.notes[a.noteId];
      return { label: `${a.noteId}${n ? ` · ${s.schemes[n.schemeId]?.name ?? n.schemeId}` : ''}`, detail: n?.reason, amount: a.amount };
    }),
    totals: [
      { label: 'Applied to notes', amount: applied },
      ...(left > 0 ? [{ label: 'Held on account', amount: left }] : []),
      { label: 'Amount received', amount: r.amount, strong: true },
    ],
    notes: left > 0
      ? ['The amount held on account stays with us until it is matched to a debit note.']
      : ['Thank you for your payment.'],
    schemeId: only?.id,
  };
}

/** Receipts a scheme's HR contact may download: allocated, and only to that scheme's notes. */
export function receiptsForScheme(s: State, schemeId: string): Receipt[] {
  return Object.values(s.receipts)
    .filter((r) => r.allocations.length > 0 && r.allocations.every((a) => s.notes[a.noteId]?.schemeId === schemeId))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** File name for a download: the document number, which is already safe. */
export const documentFileName = (doc: Pick<BillingDoc, 'number'>) => `${doc.number}.pdf`;
