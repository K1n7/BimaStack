// Identifier formats, kept in one place so every screen and test agrees.
import type { State } from './ledger';

export type IdKind = 'quote' | 'policy' | 'member' | 'claim' | 'endorsement' | 'reversal' | 'approval' | 'debit' | 'credit' | 'receipt' | 'event' | 'commission' | 'ai' | 'review';

const START: Record<IdKind, number> = {
  quote: 180, policy: 400, member: 118_000, claim: 77_000, endorsement: 400, reversal: 20,
  approval: 5, debit: 1000, credit: 20, receipt: 4400, event: 0, commission: 0, ai: 0, review: 0,
};

export function nextIds(state: Pick<State, 'counters'>, kind: IdKind, count = 1, opts: { at?: string; segment?: string } = {}) {
  const yearIso = opts.at ?? new Date().toISOString();
  const current = state.counters[kind] ?? START[kind];
  const ids: string[] = [];
  for (let i = 1; i <= count; i++) ids.push(format(kind, current + i, yearIso, opts.segment));
  return { ids, counters: { [kind]: current + count } as Record<string, number> };
}

export function format(kind: IdKind, n: number, yearIso: string, segment: string = 'SME'): string {
  const yyyy = yearIso.slice(0, 4), yy = yearIso.slice(2, 4);
  const pad = (v: number, w: number) => String(v).padStart(w, '0');
  switch (kind) {
    case 'quote': return `BS-${segment}-${yy}-${pad(n, 4)}`;
    case 'policy': return `POL-${segment}-${yyyy}-${pad(n, 5)}`;
    case 'member': return `MBR-${n}`;
    case 'claim': return `CLM-${n}`;
    case 'endorsement': return `END-${yy}-${pad(n, 5)}`;
    case 'reversal': return `REV-${yy}-${pad(n, 4)}`;
    case 'approval': return `APR-${yy}-${pad(n, 4)}`;
    case 'debit': return `DN-${yy}-${pad(n, 5)}`;
    case 'credit': return `CN-${yy}-${pad(n, 5)}`;
    case 'receipt': return `RCT-${yy}-${pad(n, 5)}`;
    case 'commission': return `COM-${pad(n, 6)}`;
    case 'event': return `EVT-${pad(n, 7)}`;
    case 'ai': return `AI-${yy}-${pad(n, 5)}`;
    case 'review': return `RVW-${yy}-${pad(n, 4)}`;
  }
}
