// Failsafe windows (ST-02, ST-03, ST-07). The window decides who may reverse a record, never whether it is on cover.
import type { FailsafeKind } from './types';

export const DEFAULT_WINDOWS: Record<FailsafeKind, number> = {
  scheme_bound: 12, member_add: 6, member_delete: 6, category_move: 6,
  plan_change: 12, renewal: 12, premium_adjustment: 6, attribution: 12,
};

export const WINDOW_LABEL: Record<FailsafeKind, string> = {
  scheme_bound: 'New scheme bound', member_add: 'Member addition', member_delete: 'Member deletion',
  category_move: 'Category move', plan_change: 'Plan or benefit change', renewal: 'Renewal',
  premium_adjustment: 'Premium adjustment, discount or refund', attribution: 'Intermediary attribution',
};

export const REVERSAL_EXPIRY_HOURS = 48;
