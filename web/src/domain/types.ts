// Core records of the BimaStack domain. Every record here is a projection of ledger events (see ledger.ts).

export type RoleId =
  | 'underwriter' | 'claims' | 'finance' | 'management' | 'hr'
  | 'auditor' | 'customer' | 'provider' | 'intermediary';

export type AgeBand = '0-17' | '18-25' | '26-35' | '36-45' | '46-55' | '56-65' | '66+';
export const AGE_BANDS: AgeBand[] = ['0-17', '18-25', '26-35', '36-45', '46-55', '56-65', '66+'];

/** Lifecycle status, as the brand book's StatusChip shows it. */
export type LifecycleStatus =
  | 'quoted' | 'pending' | 'failsafe' | 'live' | 'reversal' | 'suspended'
  | 'renewal' | 'lapsed' | 'cancelled' | 'expired' | 'reversed';

export type PlanCode = 'ESS' | 'STD' | 'CMP';
export type BenefitHead = 'inpatient' | 'outpatient' | 'maternity' | 'dental' | 'optical';
export const BENEFIT_HEADS: BenefitHead[] = ['inpatient', 'outpatient', 'maternity', 'dental', 'optical'];

export interface Plan {
  code: PlanCode;
  name: string;
  /** Annual limit per family, by benefit head. 0 means not covered. */
  limits: Record<BenefitHead, number>;
  /** Waiting period in days from the member's own entry date. */
  waitingDays: Record<BenefitHead, number>;
  /** Annual premium per person, by age band, for a principal and a dependant. */
  rates: Record<AgeBand, { principal: number; dependant: number }>;
}

export type Segment = 'SME' | 'Micro';
export type Relation = 'principal' | 'spouse' | 'child';
export type Sex = 'F' | 'M';

export interface Intermediary { id: string; name: string; kind: 'agency' | 'broker' | 'direct'; commissionPct: number }
export interface Provider { id: string; name: string; tier: 1 | 2 | 3; county: string }
export interface Category { id: string; name: string; plan: PlanCode }

/** The window a record sits in before it turns fully live. */
export interface Failsafe { kind: FailsafeKind; startedAt: string; endsAt: string; by: string }
export type FailsafeKind =
  | 'scheme_bound' | 'member_add' | 'member_delete' | 'category_move'
  | 'plan_change' | 'renewal' | 'premium_adjustment' | 'attribution';

export interface Quote {
  id: string;              // BS-SME-26-0187
  schemeName: string;
  segment: Segment;
  industry: string;
  county: string;
  intermediaryId: string;
  plan: PlanCode;
  startDate: string;       // ISO date
  census: CensusLine[];
  discountPct: number;
  loadingPct: number;
  premium: number;         // annual, after discount and loading
  status: 'quoted' | 'pending' | 'bound' | 'declined';
  createdBy: string;
  createdAt: string;
  approvalId?: string;     // set when the discount needs management approval
  schemeId?: string;       // set once bound
  declarations?: QuoteDeclarations;
}

export interface CensusLine {
  name: string;
  relation: Relation;
  sex: Sex;
  dob: string;
  /** Principal's census index, for dependants. */
  family: number;
}

export interface Scheme {
  id: string;              // POL-SME-2026-00418
  quoteId?: string;
  name: string;
  segment: Segment;
  industry: string;
  county: string;
  intermediaryId: string;
  underwriter: string;
  categories: Category[];
  startDate: string;
  endDate: string;
  status: LifecycleStatus;
  failsafe?: Failsafe;
  discountPct: number;
  loadingPct: number;
  /** Set when the scheme has a renewal bound for the next year. */
  renewedTo?: string;
  migrated?: boolean;
}

export interface Member {
  id: string;              // MBR-118203
  schemeId: string;
  principalId: string;     // own id for a principal
  relation: Relation;
  name: string;
  sex: Sex;
  dob: string;
  categoryId: string;
  entryDate: string;       // the waiting clock runs from here, and never resets
  startDate: string;       // cover start on this scheme
  endDate?: string;        // set on deletion
  status: LifecycleStatus;
  failsafe?: Failsafe;
  phone?: string;
  declaredConditions: string[];
  /** UW-08: terms set for conditions declared on joining: a loading, a waiting period, an exclusion. */
  terms?: MemberTerm[];
}

/** What can be done about a declared condition. medical and refer are for a person to resolve, never applied. */
export type TermAction = 'standard' | 'load' | 'wait' | 'exclude' | 'medical' | 'refer';

export interface GuideOutcome { action: TermAction; loadingPct?: number; months?: number }

/** UW-08: one condition in the underwriting guide. */
export interface GuideEntry {
  code: string;
  name: string;
  /** ICD-10 prefixes: a claim whose code starts with one of these is for this condition. */
  icd10: string[];
  /** Words and phrases that name the condition, English and Swahili, lower case. */
  words: string[];
  outcome: GuideOutcome;
  /** What applies when the declaration describes the condition as severe or recent. */
  severe?: GuideOutcome;
  note: string;
}

/** UW-09: the guide in force. Changed only by one manager proposing and a second approving. */
export interface GuideConfig {
  version: number;
  effectiveFrom: string;
  entries: GuideEntry[];
  history: { version: number; from: string; requestedBy: string; approvedBy: string; reason: string; summary: string[] }[];
}
export interface PendingGuide { entries: GuideEntry[]; requestedBy: string; requestedAt: string; reason: string; summary: string[] }

/** A decided term for one declared condition on one member. */
export interface MemberTerm {
  code: string;
  name: string;
  /** ICD-10 prefixes the term covers, so a claim for the condition can be recognised. */
  icd10: string[];
  action: 'standard' | 'load' | 'wait' | 'exclude';
  loadingPct?: number;
  /** For a waiting period: the condition is not covered before this date. */
  until?: string;
  /** The declaration's own words for the condition. */
  source: string;
  /** What the underwriting guide said, when the person chose differently. */
  guide?: string;
  /** The version of the guide in force when the terms were set. */
  guideVersion?: number;
  by: string;
  at: string;
  aiRecordId?: string;
}

/** Conditions declared on a quote's proposal form, read and decided before the quote was priced. */
export interface QuoteDeclarations {
  findings: { person: string; code: string; name: string; icd10: string[]; action: MemberTerm['action']; loadingPct?: number; months?: number; source: string; guide?: string }[];
  /** The loading the declarations add to the scheme, weighted by each person's book rate. */
  loadingPct: number;
  guideVersion?: number;
  by: string;
  at: string;
  aiRecordId?: string;
}

/** AI-02: one suggestion from on-device AI, and what the person did with it. */
export type AiFeature = 'census_mapping' | 'search_reading' | 'declaration_reading';
export interface AiRecord {
  id: string;              // AI-26-00012
  feature: AiFeature;
  at: string;
  by: string;
  role: RoleId;
  model: string;
  subject?: { type: string; id: string; label?: string };
  /** What the model was shown, described: never the raw text of a declaration. */
  input: string;
  output: string;
  /** shown: used to read or find, deciding nothing. pending: waiting for the person. */
  outcome: 'shown' | 'pending' | 'accepted' | 'edited' | 'rejected';
  outcomeBy?: string;
  outcomeAt?: string;
  detail?: string;
}

/** AI-03: a client's or member's request for a person to look again at a decision about them. */
export interface ReviewRequest {
  id: string;              // RVW-26-0003
  subject: { type: 'claim' | 'member'; id: string; label: string };
  raisedBy: string;
  role: RoleId;
  raisedAt: string;
  reason: string;
  status: 'open' | 'closed';
  outcome?: 'upheld' | 'changed';
  response?: string;
  closedBy?: string;
  closedAt?: string;
}

/** DQ-01: a person's decision on a possible duplicate pair of member records. */
export interface DuplicateReview {
  id: string;              // the pair key: both member numbers, sorted, joined with "~"
  a: string;
  b: string;
  outcome: 'not_duplicate' | 'same_person';
  note: string;
  by: string;
  at: string;
}

export type EndorsementType = 'member_add' | 'member_delete' | 'category_move' | 'premium_adjustment' | 'plan_change';

export interface Endorsement {
  id: string;              // END-26-00412
  schemeId: string;
  type: EndorsementType;
  memberIds: string[];
  effectiveDate: string;
  /** Positive: debit to the client. Negative: refund. */
  premiumDelta: number;
  basis: string;           // how the amount was worked out, in words
  status: LifecycleStatus;
  failsafe?: Failsafe;
  createdBy: string;
  createdAt: string;
  details?: Record<string, string>;
  /** UW-07: a loading or discount applied after the endorsement was raised, on top of the scheme's own terms. */
  pricing?: EndorsementPricing;
  /** Set while a discount on this endorsement waits for management. */
  approvalId?: string;
}

export interface EndorsementPricing { basePremium: number; loadingPct: number; discountPct: number; reason: string; by: string; at: string }

export type ReasonCode =
  | 'wrong_intermediary' | 'wrong_plan' | 'data_entry' | 'duplicate'
  | 'client_request' | 'underwriting_error' | 'suspected_fraud';

export interface ReversalRequest {
  id: string;              // REV-26-0031
  target: { type: 'scheme' | 'endorsement' | 'member'; id: string };
  schemeId: string;
  reason: ReasonCode;
  note: string;
  evidence?: string;
  correctIntermediaryId?: string;
  requestedBy: string;
  requestedAt: string;
  expiresAt: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  impact: ImpactLine[];
  /** Status the record held before the request, restored if it is rejected or expires. */
  priorStatus?: LifecycleStatus;
}

export interface ImpactLine { label: string; before: string; after: string; amount?: number }

export interface Approval {
  id: string;              // APR-26-0009
  /** discount: a quote or endorsement priced beyond the requester's authority. renewal_discount: the same for a renewal. */
  kind: 'discount' | 'renewal_discount' | 'refund' | 'member_request';
  subjectId: string;
  /** What subjectId points at. Older requests have none and are quotes. */
  subjectType?: 'quote' | 'endorsement' | 'scheme';
  summary: string;
  amount?: number;
  requestedBy: string;
  requestedAt: string;
  /** withdrawn: replaced by a newer request for the same record before anyone decided it. */
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  payload?: Record<string, unknown>;
  /** For a pricing request: the loading and discount management approved, which may differ from those asked for. */
  terms?: PricingTerms;
}

export interface PricingTerms { loadingPct: number; discountPct: number }

export type ClaimStatus = 'received' | 'in_review' | 'investigation' | 'approved' | 'partial' | 'declined' | 'paid';

export interface RuleHit { rule: string; title: string; reason: string; weight: number }

export interface Claim {
  id: string;              // CLM-77120
  schemeId: string;
  memberId: string;
  providerId: string;
  benefit: BenefitHead;
  serviceDate: string;
  submittedAt: string;
  icd10: string;
  diagnosis: string;
  billed: number;
  tariff: number;
  invoiceNo: string;
  status: ClaimStatus;
  approved?: number;
  hits: RuleHit[];
  score: number;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  /** Set when the amount is above the officer's authority (CL-03). */
  referredTo?: string;
  planted?: string;        // synthetic only: the planted fraud pattern, never shown to rules
}

export interface DebitNote {
  id: string;              // DN-26-01022 or CN-26-00031 for credit notes
  schemeId: string;
  kind: 'debit' | 'credit';
  amount: number;
  date: string;
  dueDate: string;
  reason: string;
  sourceId?: string;       // endorsement, quote or renewal
  paid: number;
}

export interface Receipt {
  id: string;              // RCT-26-04411
  date: string;
  amount: number;
  narration: string;
  payer: string;
  status: 'matched' | 'suggested' | 'unallocated';
  allocations: { noteId: string; amount: number }[];
  suggestedNoteId?: string;
}

export interface FailsafeConfig { windows: Record<FailsafeKind, number>; effectiveFrom: string; version: number }

export interface Actor { name: string; role: RoleId }
