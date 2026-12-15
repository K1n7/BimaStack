// UW-08: the underwriting guide and the declaration reader. A declaration is read into findings (a condition,
// whose it is, and the exact words it came from); the guide says what each finding normally means for terms;
// a person decides. On-device AI may suggest findings the word list missed, but each must quote the text
// word for word and name a condition in the guide, or it is dropped. Plain TypeScript; nothing leaves the browser.
import type { GuideEntry, GuideOutcome, MemberTerm, QuoteDeclarations, TermAction } from './types';
import { RULES } from './rating';
import { parseDate } from './census-import';

export type { GuideEntry, GuideOutcome };

/**
 * The first version of the demo guide, with synthetic terms, for illustration only. The guide in force lives in
 * the ledger (state.guide) and changes only by one manager proposing and a second approving (UW-09). The
 * functions here take the guide to use, and default to this one.
 */
export const GUIDE: GuideEntry[] = [
  { code: 'HTN', name: 'Hypertension', icd10: ['I10', 'I11', 'I12', 'I13', 'I15'], words: ['hypertension', 'hypertensive', 'high blood pressure', 'high bp', 'raised blood pressure', 'blood pressure', 'presha', 'shinikizo la damu', 'bp'],
    outcome: { action: 'load', loadingPct: 10 }, severe: { action: 'refer' }, note: 'Controlled on treatment: load. Uncontrolled, or with a stroke or kidney damage: refer.' },
  { code: 'T2D', name: 'Type 2 diabetes', icd10: ['E11', 'E14'], words: ['type 2 diabetes', 'type ii diabetes', 't2dm', 'diabetes', 'diabetic', 'sugar disease', 'kisukari', 'ugonjwa wa sukari'],
    outcome: { action: 'load', loadingPct: 15 }, severe: { action: 'refer' }, note: 'On tablets: load. On insulin, or with complications: refer.' },
  { code: 'T1D', name: 'Type 1 diabetes', icd10: ['E10'], words: ['type 1 diabetes', 'type i diabetes', 't1dm', 'juvenile diabetes'],
    outcome: { action: 'load', loadingPct: 25 }, severe: { action: 'refer' }, note: 'Load. Recent admissions: refer.' },
  { code: 'AST', name: 'Asthma', icd10: ['J45', 'J46'], words: ['asthma', 'asthmatic', 'pumu', 'inhaler'],
    outcome: { action: 'load', loadingPct: 5 }, severe: { action: 'load', loadingPct: 15 }, note: 'Mild: small load. Admitted in the last year: larger load.' },
  { code: 'EPI', name: 'Epilepsy', icd10: ['G40', 'G41'], words: ['epilepsy', 'epileptic', 'seizures', 'seizure', 'fits', 'kifafa'],
    outcome: { action: 'load', loadingPct: 10 }, severe: { action: 'refer' }, note: 'Controlled: load. Frequent seizures: refer.' },
  { code: 'SCD', name: 'Sickle cell disease', icd10: ['D57'], words: ['sickle cell', 'sickle-cell', 'sickler', 'anaemia ya sickle'],
    outcome: { action: 'wait', months: 12 }, severe: { action: 'refer' }, note: 'Not covered for the first 12 months. Frequent crises: refer.' },
  { code: 'IHD', name: 'Heart disease', icd10: ['I20', 'I21', 'I22', 'I25', 'I50'], words: ['heart disease', 'heart attack', 'heart failure', 'angina', 'cardiac', 'bypass', 'stent', 'ugonjwa wa moyo'],
    outcome: { action: 'medical' }, note: 'A medical report is needed before terms.' },
  { code: 'CKD', name: 'Kidney disease', icd10: ['N18', 'N19'], words: ['kidney disease', 'kidney failure', 'renal failure', 'renal disease', 'dialysis', 'ckd', 'ugonjwa wa figo'],
    outcome: { action: 'refer' }, note: 'Refer to a senior underwriter.' },
  { code: 'CAN', name: 'Cancer', icd10: ['C'], words: ['cancer', 'tumour', 'tumor', 'malignant', 'malignancy', 'chemotherapy', 'radiotherapy', 'saratani'],
    outcome: { action: 'refer' }, note: 'Any history of cancer: refer.' },
  { code: 'ART', name: 'Arthritis', icd10: ['M05', 'M06', 'M15', 'M16', 'M17', 'M19', 'M10'], words: ['arthritis', 'rheumatoid', 'osteoarthritis', 'gout', 'baridi yabisi'],
    outcome: { action: 'load', loadingPct: 5 }, note: 'Small load.' },
  { code: 'OBS', name: 'Obesity', icd10: ['E66'], words: ['obesity', 'obese', 'morbidly overweight'],
    outcome: { action: 'load', loadingPct: 10 }, note: 'Load.' },
  { code: 'THY', name: 'Thyroid disorder', icd10: ['E01', 'E02', 'E03', 'E04', 'E05', 'E06'], words: ['thyroid', 'hypothyroid', 'hyperthyroid', 'goitre', 'goiter'],
    outcome: { action: 'standard' }, note: 'Accept at standard terms.' },
  { code: 'ULC', name: 'Peptic ulcer', icd10: ['K25', 'K26', 'K27', 'K29'], words: ['peptic ulcer', 'stomach ulcer', 'ulcers', 'ulcer', 'gastritis', 'vidonda vya tumbo'],
    outcome: { action: 'standard' }, note: 'Accept at standard terms.' },
  { code: 'PRG', name: 'Pregnancy', icd10: ['O', 'Z33', 'Z34', 'Z35'], words: ['pregnant', 'pregnancy', 'expecting a baby', 'mjamzito'],
    outcome: { action: 'standard' }, note: 'Standard: the plan’s maternity waiting period already applies.' },
  { code: 'SRG', name: 'Planned surgery', icd10: [], words: ['planned surgery', 'awaiting surgery', 'scheduled for surgery', 'planned operation', 'awaiting an operation', 'booked for surgery'],
    outcome: { action: 'exclude' }, note: 'Exclude the planned procedure.' },
];
export const guideByCode = (guide: GuideEntry[]) => Object.fromEntries(guide.map((g) => [g.code, g])) as Record<string, GuideEntry>;
export const GUIDE_BY_CODE = guideByCode(GUIDE);

const SEVERE = /\b(uncontrolled|poorly controlled|not controlled|admitted|admission|hospitali[sz]ed|insulin|complications?|stroke|dialysis|amputation|frequent|recurrent|severe|recently diagnosed|last (?:month|year|6 months))\b/;
const NEGATION = /\b(no|none|nil|not|never|denies|denied|without|negative|normal|hakuna|hana|sina|n\/a)\b/;
/** Someone else's condition: "family history of cancer", "mother is diabetic". */
const FAMILY = /\b(family history|history in the family|mother|father|parents?|brother|sister|grandmother|grandfather|relatives?)\b/;

export interface Finding {
  code: string;
  name: string;
  /** The words in the declaration that named the condition, copied exactly. */
  quote: string;
  /** The whole line it came from, for context. */
  line: string;
  /** Whose condition it is, when a name is on the same line. */
  person?: string;
  severe: boolean;
  outcome: GuideOutcome;
  by: 'rules' | 'assistant';
  reason?: string;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ');
const tokens = (s: string) => s.toLowerCase().split(/[^a-z']+/).filter((w) => w.length > 1);

/** Whose line this is: the listed name sharing the most words with it, if any shares two. */
function personOn(line: string, people: string[]): string | undefined {
  const words = new Set(tokens(line));
  let best: { name: string; n: number } | undefined;
  for (const p of people) {
    const n = tokens(p).filter((w) => words.has(w)).length;
    if (n >= Math.min(2, tokens(p).length) && (!best || n > best.n)) best = { name: p, n };
  }
  return best?.name;
}

/**
 * Whether the words just before a mention, or a Yes/No answer after it, say the condition is absent:
 * "no history of diabetes", "Asthma: No", "[ ] Epilepsy".
 */
function negated(line: string, at: number, length: number): boolean {
  const before = norm(line.slice(Math.max(0, at - 40), at));
  const clause = before.split(/[.,;:()]|\band\b|\bbut\b/).pop() ?? '';
  if (NEGATION.test(clause) || FAMILY.test(clause)) return true;
  if (/\[\s*\]\s*$/.test(line.slice(0, at))) return true;
  const after = norm(line.slice(at + length, at + length + 24));
  return /^\s*[:\-–?|]?\s*(no|none|nil|n\/a|hapana|normal)\b/.test(after) || /^\s*[:\-–]?\s*\[\s*\]/.test(after);
}

/**
 * Reads conditions from declaration text with the guide's word list. A condition is found once per person;
 * negated mentions ("no diabetes", "Asthma: No") are skipped, and severity words on the same line choose the
 * guide's severe outcome.
 */
export function readDeclarations(text: string, people: string[] = [], guide: GuideEntry[] = GUIDE): Finding[] {
  const found: (Finding & { pos: number })[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let lineNo = 0;
  // Longest phrases first, so "type 2 diabetes" wins over "diabetes" and "high blood pressure" over "blood pressure".
  const phrases = guide.flatMap((g) => g.words.map((w) => ({ g, w: w.toLowerCase().trim() }))).filter((x) => x.w.length > 1).sort((a, b) => b.w.length - a.w.length);
  for (const line of lines) {
    lineNo++;
    const lower = norm(line);
    const taken: [number, number][] = [];
    const person = personOn(line, people);
    // Every mention on the line, longest phrases claiming their words first; then, per condition, the first
    // mention in reading order, so "asthma since childhood, uses an inhaler" quotes "asthma".
    const mentions: { g: GuideEntry; at: number; end: number }[] = [];
    for (const { g, w } of phrases) {
      const re = new RegExp(`(?<![a-z])${esc(w)}(?![a-z])`, 'g');
      for (const m of lower.matchAll(re)) {
        const at = m.index!, end = at + w.length;
        if (taken.some(([a, b]) => at < b && end > a)) continue;
        taken.push([at, end]);
        if (!negated(line, at, w.length)) mentions.push({ g, at, end });
      }
    }
    for (const { g, at, end } of mentions.sort((a, b) => a.at - b.at)) {
      // Severity words count in the same sentence only: "Asthma. Diabetes, on insulin." loads the asthma as mild.
      const from = Math.max(lower.lastIndexOf('.', at), lower.lastIndexOf(';', at)) + 1;
      const to = [lower.indexOf('.', end), lower.indexOf(';', end)].filter((x) => x >= 0).reduce((a, b) => Math.min(a, b), lower.length);
      const severe = !!g.severe && SEVERE.test(lower.slice(from, to));
      const seen = found.find((f) => f.code === g.code && f.person === person);
      if (seen) { if (severe && !seen.severe) { seen.severe = true; seen.outcome = g.severe!; } continue; }
      found.push({ pos: lineNo * 10_000 + at, code: g.code, name: g.name, quote: line.slice(at, end), line, person, severe, outcome: severe ? g.severe! : g.outcome, by: 'rules' });
    }
  }
  // In the order they appear, so the list reads like the declaration.
  return found.sort((a, b) => a.pos - b.pos).map(({ pos: _pos, ...f }) => f);
}

/**
 * Checks on-device AI findings before they are shown. Each must name a condition in the guide and quote the
 * declaration word for word; a person, if given, must be one of those listed. Anything else is dropped.
 */
export function validateAiFindings(raw: unknown, text: string, people: string[], already: Finding[], guide: GuideEntry[] = GUIDE): Finding[] {
  const byCode = guideByCode(guide);
  const list = (raw as { findings?: unknown })?.findings;
  if (!Array.isArray(list)) return [];
  const lower = norm(text);
  const out: Finding[] = [];
  for (const x of list as Record<string, unknown>[]) {
    const g = byCode[String(x?.code ?? '')];
    const quote = String(x?.quote ?? '').trim();
    if (!g || quote.length < 3 || quote.length > 120) continue;
    const at = lower.indexOf(norm(quote));
    if (at < 0) continue;
    const person = x?.person ? people.find((p) => norm(p) === norm(String(x.person))) : undefined;
    if (x?.person && !person && people.length) continue;
    if ([...already, ...out].some((f) => f.code === g.code && f.person === person)) continue;
    const line = text.split(/\r?\n/).find((l) => norm(l).includes(norm(quote))) ?? quote;
    const severe = !!g.severe && (x?.severe === true || SEVERE.test(norm(line)));
    out.push({ code: g.code, name: g.name, quote: text.slice(at, at + quote.length), line: line.trim(), person, severe, outcome: severe ? g.severe! : g.outcome, by: 'assistant', reason: typeof x?.reason === 'string' ? x.reason.slice(0, 200) : undefined });
  }
  return out;
}

// ---------------------------------------------------------------- deciding terms

/** A person's decision on one finding. medical and refer cannot be decided: a person must choose. */
export interface Decision { action: MemberTerm['action']; loadingPct?: number; months?: number }

export const outcomeText = (o: GuideOutcome) =>
  o.action === 'load' ? `Load ${o.loadingPct}%` : o.action === 'wait' ? `Not covered for ${o.months} months` : o.action === 'exclude' ? 'Exclude'
    : o.action === 'medical' ? 'Medical report needed' : o.action === 'refer' ? 'Refer to a senior underwriter' : 'Standard terms';

/** The guide's outcome as a decision, when the guide can decide; null when a person must. */
export const defaultDecision = (f: Finding): Decision | null =>
  f.outcome.action === 'medical' || f.outcome.action === 'refer' ? null : { action: f.outcome.action, loadingPct: f.outcome.loadingPct, months: f.outcome.months };

/** Whether a decision is complete and inside the rule book. Returns the problem, or null. */
export function checkDecision(d: Decision | null | undefined): string | null {
  if (!d) return 'Choose terms: the guide asks a person to decide this one.';
  if (d.action === 'load' && (!Number.isFinite(d.loadingPct) || d.loadingPct! <= 0 || d.loadingPct! > RULES.maxLoadingPct)) return `A loading must be between 1 and ${RULES.maxLoadingPct}%.`;
  if (d.action === 'wait' && (!Number.isInteger(d.months) || d.months! < 1 || d.months! > 24)) return 'A waiting period must be 1 to 24 months.';
  return null;
}

const sameAsGuide = (f: Finding, d: Decision) => f.outcome.action === d.action && (f.outcome.loadingPct ?? 0) === (d.loadingPct ?? 0) && (f.outcome.months ?? 0) === (d.months ?? 0);

const addMonths = (iso: string, months: number) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};

/** Turns decided findings into a member's terms. Throws when a decision is missing or outside the rules. */
export function termsFrom(findings: Finding[], decisions: (Decision | null)[], entryDate: string, by: string, at: string, aiRecordId?: string, guide: GuideEntry[] = GUIDE, guideVersion?: number): MemberTerm[] {
  const byCode = guideByCode(guide);
  return findings.map((f, i) => {
    const d = decisions[i];
    const problem = checkDecision(d);
    if (problem) throw new Error(`${f.name}: ${problem}`);
    const g = byCode[f.code];
    if (!g) throw new Error(`${f.name} is no longer in the underwriting guide. Read the declaration again.`);
    return {
      code: f.code, name: f.name, icd10: g.icd10, action: d!.action,
      ...(d!.action === 'load' ? { loadingPct: d!.loadingPct } : {}),
      ...(d!.action === 'wait' ? { until: addMonths(entryDate, d!.months!) } : {}),
      source: f.quote, ...(sameAsGuide(f, d!) ? {} : { guide: outcomeText(f.outcome) }), ...(guideVersion ? { guideVersion } : {}),
      by, at, ...(f.by === 'assistant' && aiRecordId ? { aiRecordId } : {}),
    };
  });
}

/** The loading a member's terms add: their loadings summed, up to the rule book's maximum. */
export const termsLoading = (terms: Pick<MemberTerm, 'action' | 'loadingPct'>[]) =>
  Math.min(RULES.maxLoadingPct, terms.reduce((a, t) => a + (t.action === 'load' ? t.loadingPct ?? 0 : 0), 0));

export const termText = (t: Pick<MemberTerm, 'action' | 'loadingPct' | 'until'>) =>
  t.action === 'load' ? `${t.loadingPct}% loading` : t.action === 'wait' ? `not covered until ${t.until}` : t.action === 'exclude' ? 'excluded' : 'standard terms';

/** The term on a member that keeps a claim's diagnosis out of cover on the service date, if any. */
export function termBlocking(terms: MemberTerm[] | undefined, icd10: string, serviceDate: string): MemberTerm | undefined {
  const code = icd10.toUpperCase();
  return (terms ?? []).find((t) => t.icd10.some((p) => code.startsWith(p)) && (t.action === 'exclude' || (t.action === 'wait' && !!t.until && serviceDate < t.until)));
}

/**
 * The scheme loading a quote's declarations add: each declared person's loading weighted by their book rate,
 * over the whole census's book premium. People not found in the census are rated at the average rate.
 */
export function declarationsLoading(findings: QuoteDeclarations['findings'], census: { name: string; rate: number }[]): number {
  if (!census.length) return 0;
  const total = census.reduce((a, c) => a + c.rate, 0);
  const avg = total / census.length;
  const byPerson = new Map<string, number>();
  for (const f of findings) if (f.action === 'load') byPerson.set(f.person, Math.min(RULES.maxLoadingPct, (byPerson.get(f.person) ?? 0) + (f.loadingPct ?? 0)));
  let extra = 0;
  for (const [person, pct] of byPerson) {
    const rate = census.find((c) => norm(c.name) === norm(person))?.rate ?? avg;
    extra += rate * pct / 100;
  }
  return Math.min(RULES.maxLoadingPct, Math.round((extra / total) * 1000) / 10);
}

// ---------------------------------------------------------------- reading a proposal form

export const QUOTE_INDUSTRIES = ['Retail', 'Hospitality', 'Manufacturing', 'Logistics', 'Professional services', 'Education', 'Agriculture', 'Health', 'Technology', 'Construction'];
export const QUOTE_COUNTIES = ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Uasin Gishu', 'Kiambu', 'Machakos', 'Nyeri', 'Kakamega', 'Kilifi'];
const INDUSTRY_HINTS: [RegExp, string][] = [
  [/retail|shop|supermarket|trade|trading|wholesale|duka/, 'Retail'], [/hotel|restaurant|hospitality|lodge|catering|tourism/, 'Hospitality'],
  [/manufactur|factory|bakery|processing|mill|plant/, 'Manufacturing'], [/logistic|transport|courier|haulage|freight|boda|matatu/, 'Logistics'],
  [/consult|accountan|law firm|advocates|professional|audit/, 'Professional services'], [/school|college|education|academy|training/, 'Education'],
  [/farm|agri|dairy|horticultur|tea|coffee|flower|co-?op/, 'Agriculture'], [/clinic|pharmac|hospital|health|medical|chemist/, 'Health'],
  [/software|technology|\bit\b|digital|tech/, 'Technology'], [/construct|builder|contractor|hardware|engineering/, 'Construction'],
];

export interface ProposalField<T> { value: T; source: string }
export interface ProposalReading {
  schemeName?: ProposalField<string>;
  industry?: ProposalField<string>;
  county?: ProposalField<string>;
  intermediary?: ProposalField<string>;
  startDate?: ProposalField<string>;
  employees?: ProposalField<number>;
  /** The names listed on the form, from a members or declarations section. */
  people: string[];
  findings: Finding[];
}

const LABELS: [keyof Omit<ProposalReading, 'people' | 'findings'>, RegExp][] = [
  ['schemeName', /^(?:name of (?:the )?(?:company|employer|organi[sz]ation|business|proposer|scheme)|company name|employer(?: name)?|proposer(?: name)?|business name|organi[sz]ation(?: name)?|scheme name|jina la kampuni)$/],
  ['industry', /^(?:nature of business|industry|sector|business activity|type of business|line of business|occupation of members)$/],
  ['county', /^(?:county|location|physical location|town|physical address|region|kaunti)$/],
  ['intermediary', /^(?:intermediary|broker|agent|agency|introduced by|insurance agent|wakala)$/],
  ['startDate', /^(?:(?:proposed )?(?:start|commencement|inception|effective)(?: date)?(?: of cover)?|cover (?:start|starts|begins)|date cover (?:starts|begins))$/],
  ['employees', /^(?:number of (?:employees|staff|members|principals|lives)|no\.? of (?:employees|staff|members|lives)|staff (?:size|count)|total (?:staff|employees|lives))$/],
];

/**
 * Reads a proposal form's text: "Label: value" fields for the quote, the names listed, and declared conditions.
 * Only values that match the quote's own choices are taken (an industry or county it offers, an intermediary
 * the book knows); each keeps the words it came from.
 */
export function readProposal(text: string, intermediaries: { id: string; name: string }[], refYear: number, guide: GuideEntry[] = GUIDE): ProposalReading {
  const reading: ProposalReading = { people: [], findings: [] };
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const m = line.match(/^([A-Za-z][A-Za-z .'/()-]{1,60}?)\s*[:\-–]\s+(.+)$/);
    if (!m) continue;
    const label = norm(m[1]).replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
    const raw = m[2].trim();
    for (const [key, re] of LABELS) {
      if (!re.test(label) || reading[key]) continue;
      if (key === 'schemeName' && raw.length >= 2) reading.schemeName = { value: raw.replace(/\s+/g, ' ').slice(0, 80), source: line };
      if (key === 'industry') { const hit = QUOTE_INDUSTRIES.find((i) => norm(raw).includes(norm(i))) ?? INDUSTRY_HINTS.find(([r]) => r.test(norm(raw)))?.[1]; if (hit) reading.industry = { value: hit, source: line }; }
      if (key === 'county') { const hit = QUOTE_COUNTIES.find((c) => norm(raw).includes(norm(c))); if (hit) reading.county = { value: hit, source: line }; }
      if (key === 'intermediary') {
        const v = norm(raw);
        const hit = /\b(none|direct|no intermediary|nil)\b/.test(v) ? intermediaries.find((i) => i.id === 'INT-000') : intermediaries.find((i) => v.includes(norm(i.name)) || norm(i.name).includes(v));
        if (hit) reading.intermediary = { value: hit.id, source: line };
      }
      if (key === 'startDate') { const d = parseDate(raw, 'dmy', refYear); if (d) reading.startDate = { value: d.iso, source: line }; }
      if (key === 'employees') { const n = parseInt(raw.replace(/[, ]/g, ''), 10); if (Number.isFinite(n) && n > 0 && n < 100_000) reading.employees = { value: n, source: line }; }
    }
  }
  // Names: lines in a members or declarations section that start with two or three capitalised words.
  const people = new Set<string>();
  for (const line of lines) {
    const m = line.match(/^(?:\d+[.)]\s*)?([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){1,2})\s*(?:[,|:\-–(]|\t|\s{2,}|$)/);
    if (!m) continue;
    const name = m[1].trim();
    if (LABELS.some(([, re]) => re.test(norm(name)))) continue;
    if (guide.some((g) => g.words.some((w) => norm(name).includes(w)))) continue;
    if (/^(Medical|Declaration|Declarations|Members|Staff|Section|Name|Signature|Date|Company|Proposal|Health|Conditions?|Details|Total|Yes|No)\b/.test(name)) continue;
    people.add(name);
  }
  reading.people = [...people];
  reading.findings = readDeclarations(text, reading.people, guide);
  return reading;
}

// ---------------------------------------------------------------- changing the guide (UW-09)

const ACTIONS: TermAction[] = ['standard', 'load', 'wait', 'exclude', 'medical', 'refer'];

function outcomeProblem(o: GuideOutcome | undefined, label: string): string | null {
  if (!o) return null;
  if (!ACTIONS.includes(o.action)) return `${label}: choose what the guide says to do.`;
  if (o.action === 'load' && !(Number.isFinite(o.loadingPct) && o.loadingPct! >= 1 && o.loadingPct! <= RULES.maxLoadingPct)) return `${label}: a loading must be 1 to ${RULES.maxLoadingPct}%.`;
  if (o.action === 'wait' && !(Number.isInteger(o.months) && o.months! >= 1 && o.months! <= 24)) return `${label}: a waiting period must be 1 to 24 months.`;
  return null;
}

/**
 * The first problem with a proposed guide, or null. Each condition needs a unique code, a name, at least one
 * word to find it by, terms inside the rule book and a note; no word may name two conditions, and ICD-10
 * prefixes must look like codes.
 */
export function validateGuide(entries: GuideEntry[]): string | null {
  if (!entries.length) return 'The guide needs at least one condition.';
  const codes = new Set<string>();
  const owner = new Map<string, string>();
  for (const e of entries) {
    const who = e.name.trim() || e.code || 'A condition';
    if (!/^[A-Z][A-Z0-9]{1,5}$/.test(e.code)) return `${who}: the code must be 2 to 6 capital letters or digits, starting with a letter.`;
    if (codes.has(e.code)) return `The code ${e.code} is used twice.`;
    codes.add(e.code);
    if (!e.name.trim()) return `${e.code}: give the condition a name.`;
    if (e.name.length > 60) return `${who}: keep the name under 60 characters.`;
    const words = e.words.map((w) => w.trim().toLowerCase()).filter(Boolean);
    if (!words.length) return `${who}: add at least one word or phrase that names it.`;
    for (const w of words) {
      if (w.length < 2) return `${who}: “${w}” is too short to look for.`;
      const other = owner.get(w);
      if (other && other !== e.code) return `“${w}” names both ${entries.find((x) => x.code === other)?.name} and ${e.name}. Give each word to one condition.`;
      owner.set(w, e.code);
    }
    for (const c of e.icd10) if (!/^[A-Z](\d{1,2}(\.\d{1,2})?)?$/.test(c)) return `${who}: “${c}” is not an ICD-10 code or prefix, such as I10 or E11.`;
    const p = outcomeProblem(e.outcome, `${who}, standard terms`) ?? outcomeProblem(e.severe, `${who}, severe or recent`);
    if (p) return p;
    if (!e.note.trim()) return `${who}: add a note explaining the terms, for the underwriter reading it.`;
  }
  return null;
}

/** A guide entry cleaned for saving: trimmed, words lower case and unique, codes upper case. */
export function tidyEntry(e: GuideEntry): GuideEntry {
  const tidyOutcome = (o: GuideOutcome): GuideOutcome => ({ action: o.action, ...(o.action === 'load' ? { loadingPct: Number(o.loadingPct) } : {}), ...(o.action === 'wait' ? { months: Number(o.months) } : {}) });
  return {
    code: e.code.trim().toUpperCase(), name: e.name.trim(),
    icd10: [...new Set(e.icd10.map((c) => c.trim().toUpperCase()).filter(Boolean))],
    words: [...new Set(e.words.map((w) => w.trim().toLowerCase()).filter(Boolean))],
    outcome: tidyOutcome(e.outcome), ...(e.severe ? { severe: tidyOutcome(e.severe) } : {}), note: e.note.trim(),
  };
}

const sameOutcome = (a?: GuideOutcome, b?: GuideOutcome) => (a?.action ?? '') === (b?.action ?? '') && (a?.loadingPct ?? 0) === (b?.loadingPct ?? 0) && (a?.months ?? 0) === (b?.months ?? 0);
const listDiff = (a: string[], b: string[]) => ({ added: b.filter((x) => !a.includes(x)), removed: a.filter((x) => !b.includes(x)) });

/** What a proposed guide changes, one line per change, in words a manager can approve. */
export function diffGuide(before: GuideEntry[], after: GuideEntry[]): string[] {
  const out: string[] = [];
  const old = guideByCode(before);
  for (const e of after) {
    const o = old[e.code];
    if (!o) { out.push(`Adds ${e.name} (${e.code}): ${outcomeText(e.outcome).toLowerCase()}${e.severe ? `; if severe or recent, ${outcomeText(e.severe).toLowerCase()}` : ''}.`); continue; }
    const parts: string[] = [];
    if (o.name !== e.name) parts.push(`renamed from ${o.name}`);
    if (!sameOutcome(o.outcome, e.outcome)) parts.push(`standard terms ${outcomeText(o.outcome).toLowerCase()} → ${outcomeText(e.outcome).toLowerCase()}`);
    if (!sameOutcome(o.severe, e.severe)) parts.push(`severe or recent ${o.severe ? outcomeText(o.severe).toLowerCase() : 'same as standard'} → ${e.severe ? outcomeText(e.severe).toLowerCase() : 'same as standard'}`);
    const w = listDiff(o.words, e.words);
    if (w.added.length) parts.push(`also found by ${w.added.map((x) => `“${x}”`).join(', ')}`);
    if (w.removed.length) parts.push(`no longer found by ${w.removed.map((x) => `“${x}”`).join(', ')}`);
    const c = listDiff(o.icd10, e.icd10);
    if (c.added.length || c.removed.length) parts.push(`ICD-10 ${[...c.added.map((x) => `+${x}`), ...c.removed.map((x) => `−${x}`)].join(' ')}`);
    if (o.note !== e.note) parts.push('note reworded');
    if (parts.length) out.push(`${e.name} (${e.code}): ${parts.join('; ')}.`);
  }
  for (const o of before) if (!after.some((e) => e.code === o.code)) out.push(`Removes ${o.name} (${o.code}).`);
  return out;
}
