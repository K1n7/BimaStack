// Natural-language search (AN-08). Turns a question such as "SME schemes in Nakuru renewing in January above
// 80%" into filters a person can see and remove, then runs them. The words it knows come from the book itself:
// its counties, industries, intermediaries, providers, schemes and underwriters. The rules here understand the
// common phrasings; the on-device assistant can propose filters for the rest, and validateQuery checks every
// one before use. Plain TypeScript; the question never leaves the browser.
import type { State } from './ledger';
import type { BenefitHead, Claim, ClaimStatus, LifecycleStatus, Relation, Sex } from './types';
import { RULES, ageAt, benefitLabel } from './rating';
import { bookRates, daysToExpiry, displayStatus, onCover, schemeExperience, schemeOutlook } from './analytics';
import { LARGE_CLAIM, scoreBand } from './fraud';

const DAY = 86_400_000;

export type Entity = 'schemes' | 'claims' | 'members';
export type FilterField =
  | 'segment' | 'county' | 'industry' | 'intermediary' | 'underwriter' | 'provider' | 'scheme' | 'status'
  | 'lossRatio' | 'renewal' | 'amount' | 'premium' | 'lives' | 'serviceDate' | 'benefit' | 'risk' | 'outlook'
  | 'age' | 'relation' | 'sex' | 'text';
export type Op = 'is' | 'gt' | 'gte' | 'lt' | 'lte' | 'between';

/** One condition. Values are plain data (ids, numbers, ISO dates), so they can be shown, removed and checked. */
export interface Filter { field: FilterField; op: Op; value: string | number; value2?: string | number }

export interface ParsedQuery {
  entity: Entity;
  filters: Filter[];
  /** Words the rules could not place. A question with these left over may be worth asking the assistant. */
  unknown: string[];
  /** 'rules' when parsed here, 'assistant' when proposed by on-device AI and validated here. */
  by: 'rules' | 'assistant';
}

/** Which filters make sense for which kind of record. Anything else is refused, from rules or assistant. */
export const FIELDS: Record<Entity, FilterField[]> = {
  schemes: ['segment', 'county', 'industry', 'intermediary', 'underwriter', 'status', 'lossRatio', 'renewal', 'premium', 'lives', 'outlook', 'text'],
  claims: ['segment', 'county', 'intermediary', 'provider', 'scheme', 'status', 'amount', 'serviceDate', 'benefit', 'risk', 'text'],
  members: ['segment', 'county', 'industry', 'intermediary', 'scheme', 'status', 'age', 'relation', 'sex', 'text'],
};

// ---------------------------------------------------------------- editing filters by hand

/**
 * How a person edits each field: tick any of several values ('many', matched as OR), pick one ('one'),
 * set a number range, set a date range, or type text.
 */
export type FieldKind = 'many' | 'one' | 'range' | 'dates' | 'text';
export function fieldKind(field: FilterField, entity: Entity): FieldKind {
  switch (field) {
    case 'lossRatio': case 'amount': case 'premium': case 'lives': case 'age': return 'range';
    case 'renewal': case 'serviceDate': return 'dates';
    case 'text': return 'text';
    case 'risk': case 'outlook': return 'one';
    case 'status': return entity === 'members' ? 'one' : 'many';
    default: return 'many';
  }
}

const LABELS: Record<FilterField, string> = {
  segment: 'Segment', county: 'County', industry: 'Industry', intermediary: 'Intermediary', underwriter: 'Underwriter',
  provider: 'Provider', scheme: 'Scheme', status: 'Status', lossRatio: 'Loss ratio', renewal: 'Renews', amount: 'Billed',
  premium: 'Annual premium', lives: 'Lives', serviceDate: 'Treated', benefit: 'Benefit', risk: 'Fraud score', outlook: 'Early warning',
  age: 'Age', relation: 'Relationship', sex: 'Sex', text: 'Name contains',
};
export const fieldLabel = (field: FilterField, entity: Entity) => (field === 'county' && entity === 'claims' ? 'Provider county' : LABELS[field]);

export interface Choice { value: string; label: string }
const SCHEME_STATUS_CHOICES: Choice[] = [
  { value: 'live', label: 'Live' }, { value: 'renewal', label: 'Renewal due' }, { value: 'failsafe', label: 'In failsafe' },
  { value: 'lapsed', label: 'Lapsed' }, { value: 'expired', label: 'Expired' }, { value: 'cancelled', label: 'Cancelled' },
  { value: 'suspended', label: 'Suspended' }, { value: 'reversed', label: 'Reversed' },
];
const CLAIM_STATUS_CHOICES: Choice[] = [
  { value: 'received', label: 'Received' }, { value: 'in_review', label: 'In review' }, { value: 'investigation', label: 'Under investigation' },
  { value: 'approved', label: 'Approved' }, { value: 'partial', label: 'Partly approved' }, { value: 'declined', label: 'Declined' }, { value: 'paid', label: 'Paid' },
];
const byLabel = (a: Choice, b: Choice) => a.label.localeCompare(b.label);
const plain = (list: string[]) => [...new Set(list)].map((v) => ({ value: v, label: v })).sort(byLabel);

/** The values a person can tick or pick for a field, taken from the book itself. Empty for ranges, dates and text. */
export function choices(field: FilterField, entity: Entity, state: State): Choice[] {
  const schemes = Object.values(state.schemes);
  switch (field) {
    case 'segment': return [{ value: 'SME', label: 'SME' }, { value: 'Micro', label: 'Micro' }];
    case 'county': return plain(entity === 'claims' ? Object.values(state.providers).map((p) => p.county) : schemes.map((s) => s.county));
    case 'industry': return plain(schemes.map((s) => s.industry));
    case 'underwriter': return plain(schemes.map((s) => s.underwriter));
    case 'intermediary': return Object.values(state.intermediaries).map((i) => ({ value: i.id, label: i.name })).sort(byLabel);
    case 'provider': return Object.values(state.providers).map((p) => ({ value: p.id, label: p.name })).sort(byLabel);
    case 'scheme': return schemes.map((s) => ({ value: s.id, label: s.name })).sort(byLabel);
    case 'status': return entity === 'claims' ? CLAIM_STATUS_CHOICES : entity === 'members'
      ? [{ value: 'on', label: 'On cover' }, { value: 'off', label: 'No longer covered' }] : SCHEME_STATUS_CHOICES;
    case 'benefit': return (['inpatient', 'outpatient', 'maternity', 'dental', 'optical'] as BenefitHead[]).map((b) => ({ value: b, label: benefitLabel(b) }));
    case 'relation': return [{ value: 'principal', label: 'Principals' }, { value: 'spouse', label: 'Spouses' }, { value: 'child', label: 'Children' }];
    case 'sex': return [{ value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }];
    case 'risk': return [{ value: 'flagged', label: 'Flagged (20 or more)' }, { value: 'medium', label: 'Medium (20 to 49)' }, { value: 'high', label: 'High (50 or more)' }];
    case 'outlook': return [{ value: 'warning', label: 'Act or watch' }, { value: 'act', label: 'Act now' }];
    default: return [];
  }
}

/** The values a filter holds. A "many" filter keeps them joined with "|" and matches any of them. */
export function valuesOf(f: Filter): string[] {
  const v = String(f.value).split('|').filter(Boolean);
  return f.field === 'relation' ? [...new Set(v.flatMap((x) => (x === 'dependant' ? ['spouse', 'child'] : [x])))] : v;
}
export const withValues = (f: Filter, values: string[]): Filter => ({ field: f.field, op: 'is', value: values.join('|') });

/** A filter that restricts nothing yet: a "many" filter with nothing ticked, or empty text. */
export const isBlank = (f: Filter, entity: Entity) => (fieldKind(f.field, entity) === 'many' || f.field === 'text') && !String(f.value).trim();

/** A starting point when a person adds a filter by hand, for them to adjust. */
export function blankFilter(field: FilterField, entity: Entity, state: State, now: number): Filter {
  switch (fieldKind(field, entity)) {
    case 'one': return { field, op: 'is', value: choices(field, entity, state)[0]?.value ?? '' };
    case 'dates': return field === 'renewal' ? { field, op: 'between', value: iso(now), value2: iso(now + 60 * DAY) } : { field, op: 'between', value: iso(now - 30 * DAY), value2: iso(now) };
    case 'range': return {
      lossRatio: { field, op: 'gt', value: RULES.targetLossRatio }, amount: { field, op: 'gte', value: LARGE_CLAIM },
      premium: { field, op: 'gte', value: 1_000_000 }, lives: { field, op: 'gte', value: 20 }, age: { field, op: 'between', value: 18, value2: 60 },
    }[field as 'lossRatio' | 'amount' | 'premium' | 'lives' | 'age'] as Filter;
    default: return { field, op: 'is', value: '' };
  }
}

/** Filters as they travel in the address bar, so an edited search survives reloads and the back button. */
export const encodeFilters = (filters: Filter[]) => JSON.stringify(filters.map((f) => (f.value2 === undefined ? [f.field, f.op, f.value] : [f.field, f.op, f.value, f.value2])));

/** Reads filters from the address bar, checking every one as strictly as the assistant's. Null if unreadable. */
export function decodeFilters(text: string, entity: Entity, state: State, vocab?: Vocabulary): Filter[] | null {
  try {
    const raw = JSON.parse(text);
    if (!Array.isArray(raw)) return null;
    const filters = raw.filter(Array.isArray).map(([field, op, value, value2]) => ({ field, op, value, ...(value2 !== undefined ? { value2 } : {}) }));
    return validateQuery({ entity, filters }, state, vocab, { drafts: true })?.filters ?? null;
  } catch { return null; }
}

// ---------------------------------------------------------------- the book's own words

interface Named { id: string; name: string; keys: string[] }
export interface Vocabulary {
  counties: string[]; industries: string[];
  intermediaries: Named[]; providers: Named[]; schemes: Named[]; underwriters: string[];
}

const GENERIC = new Set(['insurance', 'agency', 'brokers', 'broker', 'hospital', 'clinic', 'centre', 'center', 'medical', 'nursing', 'home', 'limited', 'ltd', 'company', 'sacco', 'scheme', 'staff', 'group', 'services', 'supplies', 'dental', 'partners', 'traders', 'women', 'school', 'chama', 'the', 'and', 'eye', 'co-op']);

function named(list: { id: string; name: string }[], avoid: Set<string>): Named[] {
  const count = new Map<string, number>();
  const words = (n: string) => n.toLowerCase().split(/[^a-z']+/).filter((w) => w.length >= 4 && !GENERIC.has(w) && !avoid.has(w));
  for (const x of list) for (const w of new Set(words(x.name))) count.set(w, (count.get(w) ?? 0) + 1);
  // Keys: the full name, its leading words ("Kisumu Boda Riders" for "Kisumu Boda Riders Sacco"), and any word
  // only this record uses. Longest first when matching, so the fullest form of a name wins.
  return list.map((x) => {
    const all = x.name.toLowerCase().split(/\s+/);
    const leads = all.slice(2).map((_, i) => all.slice(0, all.length - 1 - i).join(' ')).filter((k) => k.split(' ').length >= 2);
    return { id: x.id, name: x.name, keys: [x.name.toLowerCase(), ...leads, ...words(x.name).filter((w) => count.get(w) === 1)] };
  });
}

export function vocabulary(state: State): Vocabulary {
  const schemes = Object.values(state.schemes);
  const counties = [...new Set([...schemes.map((s) => s.county), ...Object.values(state.providers).map((p) => p.county)])];
  const industries = [...new Set(schemes.map((s) => s.industry))];
  const avoid = new Set([...counties, ...industries].flatMap((x) => x.toLowerCase().split(/\s+/)));
  return {
    counties, industries,
    intermediaries: named(Object.values(state.intermediaries), avoid),
    providers: named(Object.values(state.providers), avoid),
    schemes: named(schemes, avoid),
    underwriters: [...new Set(schemes.map((s) => s.underwriter))],
  };
}

// ---------------------------------------------------------------- reading a question

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const monthIndex = (m: string) => MONTHS.findIndex((x) => x.startsWith(m.slice(0, 3)));
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const startOfMonth = (y: number, m: number) => Date.UTC(y, m, 1);
const endOfMonth = (y: number, m: number) => Date.UTC(y, m + 1, 0);

const MORE = '(?:above|over|greater than|more than|higher than|exceeding|at least|>=|>)';
const LESS = '(?:below|under|less than|lower than|fewer than|at most|<=|<)';
const opOf = (w: string): Op => (/least|>=/.test(w) ? 'gte' : /most|<=/.test(w) ? 'lte' : new RegExp(`^${MORE}$`).test(w.trim()) ? 'gt' : 'lt');

const CLAIM_STATUS: [RegExp, ClaimStatus[]][] = [
  [/\b(open|pending|outstanding|unpaid|undecided|awaiting (?:a )?decision)\b/, ['received', 'in_review', 'investigation']],
  [/\b(?:in|under|being) review\b/, ['in_review']],
  [/\b(?:under investigation|being investigated|investigated|on hold|held)\b/, ['investigation']],
  [/\bpartial(?:ly)?(?: approved| paid)?\b/, ['partial']],
  [/\b(approved|accepted)\b/, ['approved', 'partial']],
  [/\b(declined|rejected|denied|turned down)\b/, ['declined']],
  [/\b(paid|settled)\b/, ['paid']],
  [/\b(new|received|just in)\b/, ['received']],
];
const SCHEME_STATUS: [RegExp, LifecycleStatus[]][] = [
  [/\b(live|active|in force|current)\b/, ['live', 'renewal']],
  [/\blapsed\b/, ['lapsed']],
  [/\b(cancell?ed)\b/, ['cancelled']],
  [/\bexpired\b/, ['expired']],
  [/\bsuspended\b/, ['suspended']],
  [/\breversed\b/, ['reversed']],
  [/\b(in failsafe|failsafe|newly bound|just bound)\b/, ['failsafe']],
];
const BENEFITS: [RegExp, BenefitHead][] = [
  [/\b(in-?patient|admissions?|hospitali[sz]ations?)\b/, 'inpatient'],
  [/\b(out-?patient)\b/, 'outpatient'],
  [/\b(maternity|deliver(?:y|ies)|births?)\b/, 'maternity'],
  [/\b(dental|dentist|teeth)\b/, 'dental'],
  [/\b(optical|eyes?|glasses|spectacles|vision)\b/, 'optical'],
];
const INDUSTRY_WORDS: Record<string, string[]> = {
  agriculture: ['farms', 'farming', 'agri', 'agricultural', 'co-ops'], transport: ['logistics', 'transporters', 'boda bodas', 'matatus'],
  manufacturing: ['manufacturers', 'factories'], education: ['schools'], hospitality: ['hotels', 'restaurants'],
  healthcare: ['health'], trade: ['traders', 'retail', 'shops'], 'motor services': ['garages'], 'professional services': ['consultants', 'consultancies'],
};
const STOP = new Set(('show me list find get give all any the a an of in on at for with which that who whose are is were was have has had and or by from to our my their ' +
  'schemes scheme policies policy clients groups companies employers claims claim members member people persons please what where how many much there than more less ' +
  'currently now only also them they ones those these with whose where whom renewing renewal due ever every each per being been do does did can could would should ' +
  'than its it rate ratio loss years year old aged age days months weeks above below over under between and which i we us see me tell let').split(' '));

/** Turns a question into filters. `me` is the asker's name, for "my schemes". */
export function parseQuestion(question: string, state: State, now: number, me?: string, vocab: Vocabulary = vocabulary(state)): ParsedQuery {
  // "Achieng's schemes" reads as "by achieng schemes", so the possessive still names the underwriter.
  let rest = ` ${question.toLowerCase().replace(/\b([a-z]+)[’']s\b/g, 'by $1').replace(/[“”"?!]/g, ' ')
    .replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\b(?:kes|kshs?|sh)\.?\s*(?=\d)/g, '')
    .replace(/(\d+(?:\.\d+)?)\s*(k|thousand|m|million)\b/g, (_, n: string, u: string) => String(Math.round(+n * (u[0] === 'k' || u[0] === 't' ? 1_000 : 1_000_000))))
    .replace(/\s+/g, ' ')} `;
  const filters: Filter[] = [];
  const add = (f: Filter) => { if (!filters.some((x) => x.field === f.field && x.value === f.value && x.op === f.op)) filters.push(f); };
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    rest = rest.replace(g, (...args) => { fn(args.slice(0, -2) as unknown as RegExpMatchArray); return ' '; });
  };
  const today = new Date(now), y = today.getUTCFullYear(), mo = today.getUTCMonth();

  // Scheme size first, so "more than 20 lives" does not read as a question about members.
  take(new RegExp(`(${MORE}|${LESS})\\s*(\\d+)\\s*(?:lives|members|people|staff|employees)\\b`), (m) => add({ field: 'lives', op: opOf(m[1]), value: +m[2] }));

  // What the question is about.
  let entity: Entity = 'schemes';
  if (/\b(claims?|bills?|invoices?|visits?)\b/.test(rest)) entity = 'claims';
  else if (/\b(members?|people|persons?|principals?|spouses?|wives|husbands|children|kids|sons|daughters|dependants?|dependents?|employees|women|men|females?|males?)\b/.test(rest)) entity = 'members';

  if (me) take(/\bmy (?=schemes|policies|clients|book|portfolio|renewals)/, () => add({ field: 'underwriter', op: 'is', value: me }));

  // Fraud risk and early warning.
  take(/\b(high[- ]risk|suspicious|fraud\w*|red[- ]flag\w*)\b/, () => add(entity === 'claims' ? { field: 'risk', op: 'is', value: 'high' } : { field: 'outlook', op: 'is', value: 'warning' }));
  take(/\b(medium[- ]risk)\b/, () => entity === 'claims' && add({ field: 'risk', op: 'is', value: 'medium' }));
  take(/\b(flagged|risky)\b/, () => entity === 'claims' && add({ field: 'risk', op: 'is', value: 'flagged' }));
  take(/\b(at risk|early warning|on track to (?:miss|exceed|go over)(?: target)?|heading (?:over|above) target|need(?:s|ing)? action|to act on|act now)\b/, () => add({ field: 'outlook', op: 'is', value: 'warning' }));

  // Loss ratio, in words and in numbers.
  take(/\b(loss[- ]making|losing money|unprofitable|in the red)\b/, () => add({ field: 'lossRatio', op: 'gt', value: 1 }));
  take(/\b(profitable|making money)\b/, () => add({ field: 'lossRatio', op: 'lt', value: RULES.targetLossRatio }));
  take(/\b(above|over|worse than|exceeding|beyond) (?:the )?target\b/, () => add({ field: 'lossRatio', op: 'gt', value: RULES.targetLossRatio }));
  take(/\b(below|under|within|better than) (?:the )?target\b/, () => add({ field: 'lossRatio', op: 'lt', value: RULES.targetLossRatio }));
  const ratio = (n: string) => (+n <= 3 && n.includes('.') ? +n : +n / 100);
  take(/\b(?:loss ratios?|lr|claims ratio)\s*(?:is |of |at )?between\s*(\d+(?:\.\d+)?)\s*%?\s*(?:and|to|-)\s*(\d+(?:\.\d+)?)\s*%?/, (m) => add({ field: 'lossRatio', op: 'between', value: ratio(m[1]), value2: ratio(m[2]) }));
  take(new RegExp(`\\b(?:with (?:a |an )?)?(?:loss ratios?|lr|claims ratio)\\s*(?:is |of |at )?(${MORE}|${LESS})\\s*(\\d+(?:\\.\\d+)?)\\s*(?:%|percent)?`), (m) => add({ field: 'lossRatio', op: opOf(m[1]), value: ratio(m[2]) }));
  take(new RegExp(`(${MORE}|${LESS})\\s*(\\d+(?:\\.\\d+)?)\\s*(?:%|percent)(?:\\s*(?:loss ratio|lr))?`), (m) => add({ field: 'lossRatio', op: opOf(m[1]), value: +m[2] / 100 }));
  // For schemes, a small bare number after "above" or "below" can only be a loss ratio: "above 80", "below 0.6".
  if (entity === 'schemes') take(new RegExp(`(${MORE}|${LESS})\\s*(\\d{1,3}(?:\\.\\d+)?)(?!\\s*(?:\\d|lives|members|people|staff|employees|days|weeks|months))\\b`), (m) => add({ field: 'lossRatio', op: opOf(m[1]), value: ratio(m[2]) }));

  // Renewal windows.
  const renew = '(?:renew\\w*|expir\\w*|due(?: for renewal)?|up for renewal|ending|ends?)';
  take(new RegExp(`\\b${renew}\\s+(?:in |within )?(?:the )?(?:next|coming)\\s+(\\d+)\\s+(days?|weeks?|months?)`), (m) => {
    const days = +m[1] * (m[2].startsWith('w') ? 7 : m[2].startsWith('m') ? 30 : 1);
    add({ field: 'renewal', op: 'between', value: iso(now), value2: iso(now + days * DAY) });
  });
  take(new RegExp(`\\b${renew}\\s+(this|next)\\s+(month|week|year)`), (m) => {
    const next = m[1] === 'next';
    if (m[2] === 'month') { const mm = mo + (next ? 1 : 0); add({ field: 'renewal', op: 'between', value: iso(next ? startOfMonth(y, mm) : now), value2: iso(endOfMonth(y, mm)) }); }
    else if (m[2] === 'week') add({ field: 'renewal', op: 'between', value: iso(now + (next ? 7 : 0) * DAY), value2: iso(now + (next ? 14 : 7) * DAY) });
    else add({ field: 'renewal', op: 'between', value: iso(next ? Date.UTC(y + 1, 0, 1) : now), value2: iso(Date.UTC(y + (next ? 1 : 0), 11, 31)) });
  });
  take(new RegExp(`\\b${renew}\\s+(in|during|by|before)\\s+${MONTH_RE}(?:\\s+(\\d{4}))?`), (m) => {
    const mi = monthIndex(m[2]);
    const yy = m[3] ? +m[3] : mi < mo ? y + 1 : y;          // the next one, looking forward
    if (m[1] === 'before') add({ field: 'renewal', op: 'between', value: iso(now), value2: iso(startOfMonth(yy, mi) - DAY) });
    else if (m[1] === 'by') add({ field: 'renewal', op: 'between', value: iso(now), value2: iso(endOfMonth(yy, mi)) });
    else add({ field: 'renewal', op: 'between', value: iso(startOfMonth(yy, mi)), value2: iso(endOfMonth(yy, mi)) });
  });
  take(new RegExp(`\\b(?:renewing|expiring|due for renewal|up for renewal|renewals?)(?: soon)?\\b`), () => {
    if (!filters.some((f) => f.field === 'renewal')) add({ field: 'renewal', op: 'between', value: iso(now), value2: iso(now + 60 * DAY) });
  });

  // When treatment happened (claims).
  if (entity === 'claims') {
    take(/\b(?:in the |over the )?(?:last|past|previous)\s+(\d+)\s+(days?|weeks?|months?)\b/, (m) => {
      const days = +m[1] * (m[2].startsWith('w') ? 7 : m[2].startsWith('m') ? 30 : 1);
      add({ field: 'serviceDate', op: 'between', value: iso(now - days * DAY), value2: iso(now) });
    });
    take(/\b(this|last)\s+(week|month|year)\b/, (m) => {
      const last = m[1] === 'last';
      if (m[2] === 'month') { const mm = mo - (last ? 1 : 0); add({ field: 'serviceDate', op: 'between', value: iso(startOfMonth(y, mm)), value2: iso(last ? endOfMonth(y, mm) : now) }); }
      else if (m[2] === 'week') add({ field: 'serviceDate', op: 'between', value: iso(now - (last ? 14 : 7) * DAY), value2: iso(now - (last ? 7 : 0) * DAY) });
      else add({ field: 'serviceDate', op: 'between', value: iso(Date.UTC(y - (last ? 1 : 0), 0, 1)), value2: iso(last ? Date.UTC(y - 1, 11, 31) : now) });
    });
    take(/\b(today)\b/, () => add({ field: 'serviceDate', op: 'between', value: iso(now), value2: iso(now) }));
    take(/\b(yesterday)\b/, () => add({ field: 'serviceDate', op: 'between', value: iso(now - DAY), value2: iso(now - DAY) }));
    take(new RegExp(`\\b(in|during|since|from|after|before)\\s+${MONTH_RE}(?:\\s+(\\d{4}))?\\b`), (m) => {
      const mi = monthIndex(m[2]);
      const yy = m[3] ? +m[3] : mi > mo ? y - 1 : y;         // the last one, looking back
      if (m[1] === 'since' || m[1] === 'from' || m[1] === 'after') add({ field: 'serviceDate', op: 'between', value: iso(startOfMonth(yy, mi)), value2: iso(now) });
      else if (m[1] === 'before') add({ field: 'serviceDate', op: 'lt', value: iso(startOfMonth(yy, mi)) });
      else add({ field: 'serviceDate', op: 'between', value: iso(startOfMonth(yy, mi)), value2: iso(endOfMonth(yy, mi)) });
    });
    take(/\b(?:in|during)\s+(20\d\d)\b/, (m) => add({ field: 'serviceDate', op: 'between', value: `${m[1]}-01-01`, value2: `${m[1]}-12-31` }));
    take(/\b(large|big|expensive|high[- ]value)\b/, () => add({ field: 'amount', op: 'gte', value: LARGE_CLAIM }));
  }

  // Ages (members).
  if (entity === 'members') {
    take(/\b(?:aged?\s*)?(?:between|from)\s*(\d{1,3})\s*(?:and|to|-)\s*(\d{1,3})(?:\s*(?:years?|yrs)(?: old)?)?/, (m) => add({ field: 'age', op: 'between', value: +m[1], value2: +m[2] }));
    take(/\bin (?:their|his|her) (\d)0s\b/, (m) => add({ field: 'age', op: 'between', value: +m[1] * 10, value2: +m[1] * 10 + 9 }));
    take(new RegExp(`\\b(?:aged?\\s*)?(older than|${MORE})\\s*(\\d{1,3})(?:\\s*(?:years?|yrs)(?: old)?)?\\b`), (m) => +m[2] <= 110 && add({ field: 'age', op: m[1] === 'older than' ? 'gt' : opOf(m[1]), value: +m[2] }));
    take(new RegExp(`\\b(?:aged?\\s*)?(younger than|${LESS})\\s*(\\d{1,3})(?:\\s*(?:years?|yrs)(?: old)?)?\\b`), (m) => +m[2] <= 110 && add({ field: 'age', op: m[1] === 'younger than' ? 'lt' : opOf(m[1]), value: +m[2] }));
    take(/\baged\s*(\d{1,3})\b/, (m) => add({ field: 'age', op: 'between', value: +m[1], value2: +m[1] }));
  }

  // Money left in the question: bills for claims, annual premium for schemes.
  take(/\bbetween\s*(\d{3,})\s*(?:and|to|-)\s*(\d{3,})\b/, (m) => add({ field: entity === 'claims' ? 'amount' : 'premium', op: 'between', value: +m[1], value2: +m[2] }));
  take(new RegExp(`\\b(?:premium|premiums|billed|bills?|amount|costing|worth)?\\s*(${MORE}|${LESS})\\s*(\\d{3,})\\b(?:\\s*(?:in )?(?:annual )?premiums?)?`), (m) => entity !== 'members' && add({ field: entity === 'claims' ? 'amount' : 'premium', op: opOf(m[1]), value: +m[2] }));

  // Statuses.
  if (entity === 'claims') for (const [re, st] of CLAIM_STATUS) take(re, () => add({ field: 'status', op: 'is', value: st.join('|') }));
  if (entity === 'schemes') for (const [re, st] of SCHEME_STATUS) take(re, () => add({ field: 'status', op: 'is', value: st.join('|') }));
  if (entity === 'members') {
    take(/\b(on cover|active|current)\b/, () => add({ field: 'status', op: 'is', value: 'on' }));
    take(/\b(left|removed|deleted|inactive|no longer covered)\b/, () => add({ field: 'status', op: 'is', value: 'off' }));
  }

  // Segment, benefit, relationship and sex.
  take(/\b(smes?)\b/, () => add({ field: 'segment', op: 'is', value: 'SME' }));
  take(/\b(micro)\b/, () => add({ field: 'segment', op: 'is', value: 'Micro' }));
  if (entity === 'claims') for (const [re, b] of BENEFITS) take(re, () => add({ field: 'benefit', op: 'is', value: b }));
  if (entity === 'members') {
    take(/\b(wives)\b/, () => { add({ field: 'relation', op: 'is', value: 'spouse' }); add({ field: 'sex', op: 'is', value: 'F' }); });
    take(/\b(husbands)\b/, () => { add({ field: 'relation', op: 'is', value: 'spouse' }); add({ field: 'sex', op: 'is', value: 'M' }); });
    take(/\b(daughters)\b/, () => { add({ field: 'relation', op: 'is', value: 'child' }); add({ field: 'sex', op: 'is', value: 'F' }); });
    take(/\b(sons)\b/, () => { add({ field: 'relation', op: 'is', value: 'child' }); add({ field: 'sex', op: 'is', value: 'M' }); });
    take(/\b(principals?|employees|staff members|main members)\b/, () => add({ field: 'relation', op: 'is', value: 'principal' }));
    take(/\b(spouses?|partners)\b/, () => add({ field: 'relation', op: 'is', value: 'spouse' }));
    take(/\b(children|kids|child)\b/, () => add({ field: 'relation', op: 'is', value: 'child' }));
    take(/\b(dependants?|dependents?)\b/, () => add({ field: 'relation', op: 'is', value: 'dependant' }));
    take(/\b(women|females?|ladies|girls)\b/, () => add({ field: 'sex', op: 'is', value: 'F' }));
    take(/\b(men|males?|gentlemen|boys)\b/, () => add({ field: 'sex', op: 'is', value: 'M' }));
  }

  // Names from the book, longest first so "Mji Mpya Hospital" wins over "Mpya".
  const phrase = (k: string) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
  const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tryNames = (list: Named[], field: FilterField) => {
    for (const x of list) for (const k of [...x.keys].sort((a, b) => b.length - a.length))
      if (phrase(k).test(rest)) {
        // Take the neighbouring words of the same name too: "boda riders" names one scheme, not "riders" plus a stray "boda".
        const own = `(?:${x.name.toLowerCase().split(/\s+/).map(esc).join('|')})`;
        take(new RegExp(`\\b(?:${own}\\s+)*${esc(k)}(?:\\s+${own})*\\b`), () => add({ field, op: 'is', value: x.id }));
        break;
      }
  };
  take(/\b(direct business|direct clients|no intermediary|no broker|direct)\b/, () => add({ field: 'intermediary', op: 'is', value: 'INT-000' }));
  tryNames(vocab.intermediaries, 'intermediary');
  if (entity === 'claims') tryNames(vocab.providers, 'provider');
  if (entity !== 'schemes') tryNames(vocab.schemes, 'scheme');
  for (const u of vocab.underwriters) {
    const [first, ...others] = u.toLowerCase().split(' ');
    const last = others.join(' ');
    take(new RegExp(`\\b(?:underwritten by |handled by |by |for |underwriter )?${u.toLowerCase()}\\b`), () => add({ field: 'underwriter', op: 'is', value: u }));
    take(new RegExp(`\\b(?:underwritten by|handled by|by|underwriter)\\s+(?:${first}|${last})\\b`), () => add({ field: 'underwriter', op: 'is', value: u }));
  }
  if (entity !== 'claims')
    for (const ind of vocab.industries) {
      const words = [ind.toLowerCase(), ...(INDUSTRY_WORDS[ind.toLowerCase()] ?? [])].sort((a, b) => b.length - a.length);
      for (const w of words) take(phrase(w), () => add({ field: 'industry', op: 'is', value: ind }));
    }
  for (const c of [...vocab.counties].sort((a, b) => b.length - a.length)) take(phrase(c.toLowerCase()), () => add({ field: 'county', op: 'is', value: c }));

  // What is left: either part of a name to look for, or words the rules did not understand.
  const left = rest.split(/[^a-z0-9/-]+/).filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w));
  const unknown: string[] = [];
  if (left.length) {
    const text = left.join(' ');
    const hay = entity === 'schemes' ? Object.values(state.schemes).map((s) => `${s.name} ${s.id}`)
      : entity === 'members' ? Object.values(state.members).map((m) => `${m.name} ${m.id}`)
        : Object.values(state.claims).map((c) => `${c.id} ${c.invoiceNo} ${state.members[c.memberId]?.name ?? ''} ${c.diagnosis}`);
    if (hay.some((h) => left.every((w) => h.toLowerCase().includes(w)))) add({ field: 'text', op: 'is', value: text });
    else unknown.push(...left);
  }
  return { entity, filters: filters.filter((f) => FIELDS[entity].includes(f.field)), unknown, by: 'rules' };
}

// ---------------------------------------------------------------- describing a filter

const pct = (n: number) => `${Math.round(n * 100)}%`;
const kesN = (n: number) => `KES ${Math.round(n).toLocaleString('en-KE')}`;
const day = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const OP_WORDS: Record<Op, string> = { is: '', gt: 'above', gte: 'at least', lt: 'below', lte: 'at most', between: 'between' };
const STATUS_WORDS: Record<string, string> = {
  'received|in_review|investigation': 'open', in_review: 'in review', investigation: 'under investigation', partial: 'partly approved',
  'approved|partial': 'approved', declined: 'declined', paid: 'paid', received: 'received', 'live|renewal': 'live', lapsed: 'lapsed',
  cancelled: 'cancelled', expired: 'expired', suspended: 'suspended', reversed: 'reversed', failsafe: 'in failsafe', on: 'on cover', off: 'no longer covered',
};

/** A filter as a label and a value, for a chip a person can read and remove. */
export function describe(f: Filter, state: State, entity: Entity): { label: string; value: string } {
  const range = (fmt: (v: number) => string) => (f.op === 'between' ? `${fmt(+f.value)} to ${fmt(+f.value2!)}` : `${OP_WORDS[f.op]} ${fmt(+f.value)}`);
  const label = fieldLabel(f.field, entity);
  const names = (name: (v: string) => string) => {
    const v = valuesOf(f).map(name);
    return { label, value: !v.length ? 'any' : v.length === 1 ? v[0] : v.length === 2 ? `${v[0]} or ${v[1]}` : `${v[0]} + ${v.length - 1} more` };
  };
  switch (f.field) {
    case 'segment': case 'county': case 'industry': case 'underwriter': return names((v) => v);
    case 'intermediary': return names((v) => state.intermediaries[v]?.name ?? v);
    case 'provider': return names((v) => state.providers[v]?.name ?? v);
    case 'scheme': return names((v) => state.schemes[v]?.name ?? v);
    case 'status': return STATUS_WORDS[String(f.value)] ? { label, value: STATUS_WORDS[String(f.value)] } : names((v) => STATUS_WORDS[v] ?? v.replace(/_/g, ' '));
    case 'lossRatio': return { label: 'Loss ratio', value: range(pct) };
    case 'renewal': return { label: 'Renews', value: `${day(String(f.value))} to ${day(String(f.value2))}` };
    case 'serviceDate': return { label: 'Treated', value: f.op === 'between' ? (f.value === f.value2 ? day(String(f.value)) : `${day(String(f.value))} to ${day(String(f.value2))}`) : `before ${day(String(f.value))}` };
    case 'amount': return { label: 'Billed', value: range(kesN) };
    case 'premium': return { label: 'Annual premium', value: range(kesN) };
    case 'lives': return { label: 'Lives', value: range((n) => String(n)) };
    case 'benefit': return names((v) => v);
    case 'risk': return { label: 'Fraud score', value: f.value === 'high' ? 'high (50 or more)' : f.value === 'medium' ? 'medium (20 to 49)' : 'flagged (20 or more)' };
    case 'outlook': return { label: 'Early warning', value: f.value === 'act' ? 'act' : 'act or watch' };
    case 'age': return { label: 'Age', value: f.op === 'between' && f.value === f.value2 ? String(f.value) : range((n) => String(n)) };
    case 'relation': return f.value === 'dependant' ? { label, value: 'spouses and children' } : names((v) => (v === 'child' ? 'children' : `${v}s`));
    case 'sex': return names((v) => (v === 'F' ? 'female' : 'male'));
    case 'text': return { label: 'Name contains', value: String(f.value) };
  }
}

// ---------------------------------------------------------------- running the search

export interface SchemeHit { id: string; name: string; segment: string; county: string; industry: string; underwriter: string; status: LifecycleStatus; endDate: string; daysToRenewal: number; lives: number; premium: number; lossRatio: number | null; projected: number | null }
export interface ClaimHit { id: string; memberName: string; schemeName: string; providerName: string; benefit: BenefitHead; billed: number; status: ClaimStatus; score: number; serviceDate: string }
export interface MemberHit { id: string; name: string; schemeName: string; relation: Relation; sex: Sex; age: number; onCover: boolean }
export type SearchResult =
  | { entity: 'schemes'; rows: SchemeHit[]; total: number }
  | { entity: 'claims'; rows: ClaimHit[]; total: number }
  | { entity: 'members'; rows: MemberHit[]; total: number };

const cmp = (x: number, f: Filter) => {
  const v = +f.value;
  switch (f.op) {
    case 'gt': return x > v; case 'gte': return x >= v; case 'lt': return x < v; case 'lte': return x <= v;
    case 'between': return x >= Math.min(v, +f.value2!) && x <= Math.max(v, +f.value2!);
    default: return x === v;
  }
};
const within = (d: string, f: Filter) => (f.op === 'lt' ? d < String(f.value) : d >= String(f.value) && d <= String(f.value2 ?? f.value));
const textHit = (f: Filter, ...fields: string[]) => String(f.value).toLowerCase().split(/\s+/).every((w) => fields.join(' ').toLowerCase().includes(w));
const LIMIT = 200;

/** Runs a parsed question over the book. The caller decides which kinds of record the asker may see. */
export function runSearch(state: State, query: Pick<ParsedQuery, 'entity' | 'filters'>, now: number): SearchResult {
  const q = { entity: query.entity, filters: query.filters.filter((f) => !isBlank(f, query.entity)) };
  const has = (f: Filter, x: string | undefined) => x !== undefined && valuesOf(f).includes(x);
  const by = (field: FilterField) => q.filters.filter((f) => f.field === field);
  const nowIso = new Date(now).toISOString().slice(0, 10);

  if (q.entity === 'claims') {
    const rows = Object.values(state.claims).filter((c: Claim) => {
      const scheme = state.schemes[c.schemeId], provider = state.providers[c.providerId];
      return q.filters.every((f) => {
        switch (f.field) {
          case 'segment': return has(f, scheme?.segment);
          case 'county': return has(f, provider?.county);
          case 'intermediary': return has(f, scheme?.intermediaryId);
          case 'provider': return has(f, c.providerId);
          case 'scheme': return has(f, c.schemeId);
          case 'status': return has(f, c.status);
          case 'amount': return cmp(c.billed, f);
          case 'serviceDate': return within(c.serviceDate, f);
          case 'benefit': return has(f, c.benefit);
          case 'risk': return f.value === 'high' ? scoreBand(c.score) === 'high' : f.value === 'medium' ? scoreBand(c.score) === 'medium' : c.score >= 20;
          case 'text': return textHit(f, c.id, c.invoiceNo, state.members[c.memberId]?.name ?? '', c.diagnosis);
          default: return true;
        }
      });
    }).sort((a, b) => (by('amount').length ? b.billed - a.billed : by('risk').length ? b.score - a.score : b.serviceDate.localeCompare(a.serviceDate)));
    return {
      entity: 'claims', total: rows.length,
      rows: rows.slice(0, LIMIT).map((c) => ({ id: c.id, memberName: state.members[c.memberId]?.name ?? '', schemeName: state.schemes[c.schemeId]?.name ?? '', providerName: state.providers[c.providerId]?.name ?? '', benefit: c.benefit, billed: c.billed, status: c.status, score: c.score, serviceDate: c.serviceDate })),
    };
  }

  if (q.entity === 'members') {
    const rows = Object.values(state.members).filter((m) => {
      const scheme = state.schemes[m.schemeId];
      return q.filters.every((f) => {
        switch (f.field) {
          case 'segment': return has(f, scheme?.segment);
          case 'county': return has(f, scheme?.county);
          case 'industry': return has(f, scheme?.industry);
          case 'intermediary': return has(f, scheme?.intermediaryId);
          case 'scheme': return has(f, m.schemeId);
          case 'status': return f.value === 'on' ? onCover(m) : !onCover(m);
          case 'age': return cmp(ageAt(m.dob, nowIso), f);
          case 'relation': return has(f, m.relation);
          case 'sex': return has(f, m.sex);
          case 'text': return textHit(f, m.name, m.id);
          default: return true;
        }
      });
    }).sort((a, b) => (by('age').length ? a.dob.localeCompare(b.dob) : a.name.localeCompare(b.name)));
    return {
      entity: 'members', total: rows.length,
      rows: rows.slice(0, LIMIT).map((m) => ({ id: m.id, name: m.name, schemeName: state.schemes[m.schemeId]?.name ?? '', relation: m.relation, sex: m.sex, age: ageAt(m.dob, nowIso), onCover: onCover(m) })),
    };
  }

  // Schemes. Experience and outlook are worked out only for schemes that pass the cheaper filters.
  const needOutlook = by('outlook').length > 0;
  const book = needOutlook ? bookRates(state, now) : null;
  const statusAsked = by('status').length > 0;
  const hits: { h: SchemeHit; band: string }[] = [];
  for (const s of Object.values(state.schemes)) {
    const status = displayStatus(s, now);
    if (!statusAsked && ['reversed', 'quoted'].includes(status)) continue;
    const cheap = q.filters.every((f) => {
      switch (f.field) {
        case 'segment': return has(f, s.segment);
        case 'county': return has(f, s.county);
        case 'industry': return has(f, s.industry);
        case 'intermediary': return has(f, s.intermediaryId);
        case 'underwriter': return has(f, s.underwriter);
        case 'status': return has(f, status);
        case 'renewal': return ['live', 'renewal'].includes(status) && s.endDate >= String(f.value) && s.endDate <= String(f.value2);
        case 'text': return textHit(f, s.name, s.id);
        default: return true;
      }
    });
    if (!cheap) continue;
    const e = schemeExperience(state, s.id, now);
    const lossRatio = e.earned > 0 ? e.lossRatio : null;
    const outlook = needOutlook ? schemeOutlook(state, s.id, now, book!) : null;
    const ok = q.filters.every((f) => {
      switch (f.field) {
        case 'lossRatio': return lossRatio !== null && cmp(lossRatio, f);
        case 'premium': return cmp(e.billed, f);
        case 'lives': return cmp(e.lives, f);
        case 'outlook': return !!outlook && (f.value === 'act' ? outlook.band === 'act' : outlook.band !== 'ok');
        default: return true;
      }
    });
    if (!ok) continue;
    hits.push({ band: outlook?.band ?? '', h: { id: s.id, name: s.name, segment: s.segment, county: s.county, industry: s.industry, underwriter: s.underwriter, status, endDate: s.endDate, daysToRenewal: daysToExpiry(s, now), lives: e.lives, premium: e.billed, lossRatio, projected: outlook?.projected ?? null } });
  }
  const rows = hits.map((x) => x.h).sort((a, b) =>
    needOutlook ? (b.projected ?? 0) - (a.projected ?? 0)
      : by('lossRatio').length ? (b.lossRatio ?? -1) - (a.lossRatio ?? -1)
        : by('renewal').length ? a.endDate.localeCompare(b.endDate)
          : by('premium').length ? b.premium - a.premium
            : a.name.localeCompare(b.name));
  return { entity: 'schemes', rows: rows.slice(0, LIMIT), total: rows.length };
}

// ---------------------------------------------------------------- checking the assistant's answer

const OPS_FOR: Partial<Record<FilterField, Op[]>> = {
  lossRatio: ['gt', 'gte', 'lt', 'lte', 'between'], amount: ['gt', 'gte', 'lt', 'lte', 'between'], premium: ['gt', 'gte', 'lt', 'lte', 'between'],
  lives: ['gt', 'gte', 'lt', 'lte', 'between'], age: ['gt', 'gte', 'lt', 'lte', 'between'], renewal: ['between'], serviceDate: ['between', 'lt'],
};
const isoOk = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/**
 * Accepts the assistant's reading of a question only where every part is valid: a known kind of record, fields
 * that apply to it, operators that suit each field, names that exist in the book (given by name, stored by id),
 * sane numbers and real dates. Invalid filters are dropped, never guessed at.
 */
export function validateQuery(raw: unknown, state: State, vocab: Vocabulary = vocabulary(state), opts: { drafts?: boolean } = {}): ParsedQuery | null {
  const r = raw as { entity?: unknown; filters?: unknown };
  if (!r || !['schemes', 'claims', 'members'].includes(r.entity as string) || !Array.isArray(r.filters)) return null;
  const entity = r.entity as Entity;
  const filters: Filter[] = [];
  for (const x of r.filters as Record<string, unknown>[]) {
    const field = x?.field as FilterField, op = (x?.op ?? 'is') as Op;
    if (!FIELDS[entity].includes(field)) continue;
    if (!(OPS_FOR[field] ?? ['is']).includes(op)) continue;
    let value = x.value as string | number, value2 = x.value2 as string | number | undefined;
    if (op === 'between' && value2 === undefined) continue;
    if (['lossRatio', 'amount', 'premium', 'lives', 'age'].includes(field)) {
      value = Number(value); if (value2 !== undefined) value2 = Number(value2);
      if (!Number.isFinite(value) || value < 0 || (value2 !== undefined && !Number.isFinite(value2))) continue;
      if (field === 'lossRatio' && value > 3) { value /= 100; if (value2 !== undefined) value2 = +value2 / 100; }
      if (field === 'age' && value > 110) continue;
    } else if (field === 'renewal' || field === 'serviceDate') {
      if (!isoOk(value) || (value2 !== undefined && !isoOk(value2))) continue;
    } else if (fieldKind(field, entity) !== 'text') {
      // Ticked or picked values: each must be one of the book's own, given by value or by name.
      const kind = fieldKind(field, entity);
      const list = field === 'county' ? plain(vocab.counties) : choices(field, entity, state);
      const pick = (p: string) => list.find((c) => c.value === p || c.value.toLowerCase() === p.toLowerCase() || c.label.toLowerCase() === p.toLowerCase())?.value
        ?? (field === 'relation' && p === 'dependant' ? p : undefined);
      const whole = pick(String(value ?? '').trim());
      const parts = whole ? [whole] : [...new Set(String(value ?? '').split(/[|,]/).map((p) => p.trim()).filter(Boolean).map(pick).filter((p): p is string => !!p))];
      if (!parts.length) { if (opts.drafts && kind === 'many') filters.push({ field, op: 'is', value: '' }); continue; }
      if (kind === 'one' && parts.length > 1) continue;
      value = parts.join('|');
    } else { value = String(value ?? '').trim().slice(0, 60); if (!value && !opts.drafts) continue; }
    filters.push({ field, op, value, ...(value2 !== undefined ? { value2 } : {}) });
  }
  return { entity, filters, unknown: [], by: 'assistant' };
}
