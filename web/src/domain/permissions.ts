// The nine users, their personas in the demo, and what each may do. Deployment defaults from the build guidebook.
import type { RoleId } from './types';

export interface Persona { id: string; role: RoleId; name: string; title: string; scope?: string }

export const ROLES: Record<RoleId, { label: string; tier: 'Staff' | 'Client' | 'Partner'; summary: string }> = {
  underwriter: { label: 'Underwriter', tier: 'Staff', summary: 'Quotes, binds and changes schemes.' },
  claims: { label: 'Claims officer', tier: 'Staff', summary: 'Checks eligibility and adjudicates claims.' },
  finance: { label: 'Finance officer', tier: 'Staff', summary: 'Matches receipts, refunds and commission.' },
  management: { label: 'Management', tier: 'Staff', summary: 'Approves reversals and discounts, watches the book.' },
  auditor: { label: 'Auditor', tier: 'Staff', summary: 'Reads the audit log and the register at any point in time.' },
  hr: { label: 'Scheme administrator', tier: 'Client', summary: "Looks after one employer's members." },
  customer: { label: 'Member', tier: 'Client', summary: 'Sees own cover, balances and claims.' },
  provider: { label: 'Provider', tier: 'Partner', summary: 'Verifies members and submits claims.' },
  intermediary: { label: 'Intermediary', tier: 'Partner', summary: 'Quotes within band and sees own book.' },
};

/** Synthetic people. Two underwriters and two managers so the segregation rules can be shown. */
export const PERSONAS: Persona[] = [
  { id: 'uw-1', role: 'underwriter', name: 'Achieng Otieno', title: 'Underwriter, SME and Micro' },
  { id: 'uw-2', role: 'underwriter', name: 'Peter Kamau', title: 'Underwriter, SME and Micro' },
  { id: 'cl-1', role: 'claims', name: 'Brian Kiprono', title: 'Claims officer' },
  { id: 'fn-1', role: 'finance', name: 'Faith Njeri', title: 'Finance officer' },
  { id: 'mg-1', role: 'management', name: 'Mercy Wafula', title: 'Head of SME and Micro' },
  { id: 'mg-2', role: 'management', name: 'David Mutua', title: 'Operations manager' },
  { id: 'au-1', role: 'auditor', name: 'Samuel Ochieng', title: 'Internal audit' },
  { id: 'hr-1', role: 'hr', name: 'Grace Wanjiru', title: 'HR, Eldoret Bakers', scope: 'Eldoret Bakers' },
  { id: 'cu-1', role: 'customer', name: 'Member', title: 'Principal member', scope: 'first-principal' },
  { id: 'pr-1', role: 'provider', name: 'Mji Mpya Hospital', title: 'Front desk', scope: 'PRV-101' },
  { id: 'in-1', role: 'intermediary', name: 'Amani Insurance Agency', title: 'Agent', scope: 'INT-001' },
];

export type Action =
  | 'quote.create' | 'quote.bind' | 'endorse' | 'renew' | 'failsafe.correct' | 'reversal.request'
  | 'reversal.decide' | 'approval.decide' | 'config.request' | 'config.approve'
  | 'claim.decide' | 'claim.decide.high' | 'claim.submit' | 'receipt.allocate' | 'member.request'
  | 'audit.read' | 'portfolio.read' | 'eligibility.check' | 'pricing.adjust'
  | 'review.request' | 'review.close' | 'duplicate.resolve';

const MATRIX: Record<RoleId, Action[]> = {
  underwriter: ['quote.create', 'quote.bind', 'endorse', 'renew', 'failsafe.correct', 'reversal.request', 'portfolio.read', 'eligibility.check', 'pricing.adjust', 'duplicate.resolve'],
  claims: ['claim.decide', 'eligibility.check', 'duplicate.resolve'],
  finance: ['receipt.allocate', 'reversal.request'],
  management: ['reversal.decide', 'approval.decide', 'config.request', 'config.approve', 'claim.decide.high', 'portfolio.read', 'audit.read', 'failsafe.correct', 'pricing.adjust', 'review.close', 'duplicate.resolve'],
  auditor: ['audit.read', 'portfolio.read'],
  hr: ['member.request', 'review.request'],
  customer: ['review.request'],
  provider: ['claim.submit', 'eligibility.check'],
  intermediary: ['quote.create'],
};

export function can(role: RoleId, action: Action): boolean {
  return MATRIX[role].includes(action);
}

/** Claims officers approve up to this amount; above it a claim goes to management (CL-03). */
export const CLAIMS_AUTHORITY_LIMIT = 200_000;
/** Refunds above this need a management approval (FN-03). */
export const REFUND_APPROVAL_THRESHOLD = 50_000;
