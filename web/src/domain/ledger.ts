// The event ledger. Every change is an appended event; the screens read projections built from it.
// Events are never edited or deleted. A reversal is a new, compensating event.
import type {
  Actor, AiRecord, Approval, Claim, DebitNote, DuplicateReview, Endorsement, FailsafeConfig, GuideConfig, Intermediary, PendingGuide,
  Member, Provider, Quote, Receipt, ReversalRequest, ReviewRequest, Scheme,
} from './types';

export interface State {
  quotes: Record<string, Quote>;
  schemes: Record<string, Scheme>;
  members: Record<string, Member>;
  endorsements: Record<string, Endorsement>;
  reversals: Record<string, ReversalRequest>;
  approvals: Record<string, Approval>;
  claims: Record<string, Claim>;
  notes: Record<string, DebitNote>;
  receipts: Record<string, Receipt>;
  intermediaries: Record<string, Intermediary>;
  providers: Record<string, Provider>;
  /** AI-02: every on-device AI suggestion and what was done with it. */
  aiRecords: Record<string, AiRecord>;
  /** AI-03: requests for a person to review a decision. */
  reviews: Record<string, ReviewRequest>;
  /** DQ-01: decisions on possible duplicate members. */
  duplicateReviews: Record<string, DuplicateReview>;
  config: FailsafeConfig;
  pendingConfig?: { windows: FailsafeConfig['windows']; requestedBy: string; requestedAt: string; reason: string };
  /** UW-09: the underwriting guide in force, and a change waiting for a second manager. */
  guide: GuideConfig;
  pendingGuide?: PendingGuide;
  counters: Record<string, number>;
  /** Intermediary commission entries, including clawbacks. */
  commission: CommissionEntry[];
}

export interface CommissionEntry {
  id: string; intermediaryId: string; schemeId: string; date: string; amount: number;
  kind: 'earned' | 'clawback' | 'reattributed'; note: string;
}

export type Collections = Omit<State, 'config' | 'counters' | 'commission' | 'pendingConfig' | 'guide' | 'pendingGuide'>;
export type Put = { [K in keyof Collections]?: Collections[K][keyof Collections[K]][] };

export type EventType =
  | 'quote_created' | 'quote_updated' | 'approval_requested' | 'approval_decided'
  | 'scheme_bound' | 'status_changed' | 'failsafe_started' | 'failsafe_promoted'
  | 'failsafe_corrected' | 'member_added' | 'member_deleted' | 'category_moved'
  | 'premium_adjusted' | 'renewal_bound' | 'reversal_requested' | 'reversal_decided'
  | 'reversal_executed' | 'reversal_expired' | 'attribution_changed' | 'failsafe_config_changed'
  | 'failsafe_config_requested' | 'claim_submitted' | 'claim_decided' | 'receipt_allocated'
  | 'note_issued' | 'endorsement_requested' | 'eligibility_checked' | 'data_seeded' | 'pricing_adjusted'
  | 'ai_suggested' | 'ai_resolved' | 'review_requested' | 'review_closed' | 'duplicate_resolved'
  | 'guide_change_requested' | 'guide_changed';

export interface Change { field: string; before: string; after: string }

export interface LedgerEvent {
  seq: number;
  id: string;
  at: string;               // ISO time
  actor: Actor;
  type: EventType;
  subject: { type: string; id: string; label?: string };
  schemeId?: string;
  summary: string;
  reason?: string;
  mandate?: string;
  changes?: Change[];
  /** Records written by this event, whole. Applying an event replaces these records. */
  put?: Put;
  /** Other state the event moves. */
  patch?: {
    counters?: Record<string, number>;
    config?: FailsafeConfig;
    pendingConfig?: State['pendingConfig'] | null;
    guide?: GuideConfig;
    pendingGuide?: PendingGuide | null;
    commission?: CommissionEntry[];
  };
  /** Synthetic history: shown in the log but already part of the seeded state. */
  history?: boolean;
}

export function apply(state: State, e: LedgerEvent): State {
  if (e.history) return state;
  const next: State = { ...state };
  if (e.put) {
    for (const key of Object.keys(e.put) as (keyof Put)[]) {
      const list = e.put[key] as { id: string }[] | undefined;
      if (!list?.length) continue;
      const coll = { ...(state[key] as Record<string, unknown>) };
      for (const rec of list) coll[rec.id] = rec;
      (next as unknown as Record<string, unknown>)[key] = coll;
    }
  }
  if (e.patch) {
    if (e.patch.counters) next.counters = { ...state.counters, ...e.patch.counters };
    if (e.patch.config) next.config = e.patch.config;
    if (e.patch.pendingConfig !== undefined) next.pendingConfig = e.patch.pendingConfig ?? undefined;
    if (e.patch.guide) next.guide = e.patch.guide;
    if (e.patch.pendingGuide !== undefined) next.pendingGuide = e.patch.pendingGuide ?? undefined;
    if (e.patch.commission) next.commission = [...state.commission, ...e.patch.commission];
  }
  return next;
}

export function replay(genesis: State, events: LedgerEvent[], until?: number): State {
  let s = genesis;
  for (const e of events) {
    if (until !== undefined && Date.parse(e.at) > until) break;
    s = apply(s, e);
  }
  return s;
}
