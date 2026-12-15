// On-device AI (AI-01). Where the browser has a built-in language model (Chrome's Prompt API, on capable
// desktops), it suggests fields for census columns the rules could not place. It is shown only each column's
// header and the shape of its values (profileColumns), never names, dates or numbers, and its answer is checked
// by applySuggestions before anything changes. Nothing is sent to a server, and the app works fully without it.
import { FIELD_LABELS, type ColumnProfile, type Suggestion } from '../domain/census-import';

export type AssistantStatus = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface Session { prompt(input: string, options?: { responseConstraint?: object; signal?: AbortSignal }): Promise<string>; destroy(): void }
interface LanguageModelApi {
  availability(options?: object): Promise<AssistantStatus>;
  create(options?: object): Promise<Session>;
}

const LANGUAGES = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };
const api = () => (globalThis as { LanguageModel?: LanguageModelApi }).LanguageModel ?? null;

/** Whether this browser can run the on-device model now, after a one-time download, or not at all. */
export async function assistantStatus(): Promise<AssistantStatus> {
  const lm = api();
  if (!lm) return 'unavailable';
  try { return await lm.availability(LANGUAGES); } catch { return 'unavailable'; }
}

const SCHEMA = {
  type: 'object', required: ['suggestions'],
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object', required: ['column', 'field', 'reason'],
        properties: { column: { type: 'integer' }, field: { type: 'string', enum: Object.keys(FIELD_LABELS) }, reason: { type: 'string' } },
      },
    },
  },
};

/** The whole prompt: the task, the allowed fields, and the column profiles. Nothing else about the file. */
export function censusPrompt(profiles: ColumnProfile[]): string {
  return [
    'These columns come from a staff census spreadsheet for a group medical insurance quote in Kenya.',
    'For each column, choose the field it most likely holds:',
    ...Object.entries(FIELD_LABELS).map(([k, v]) => `- ${k}: ${v}`),
    'Use "ignore" for anything a quote does not need (ID numbers, phone numbers, salaries, departments) or when you cannot tell.',
    'Headers may be abbreviated, misspelt or in Swahili. You see each header and the shape of its values: the share filled, the share that are dates or numbers, the number range, and short repeated codes.',
    'Give a short reason for each choice. Answer with JSON only.',
    '',
    JSON.stringify(profiles),
  ].join('\n');
}

/** Reads the model's answer, keeping only well-formed suggestions. Anything else is dropped, never guessed at. */
export function parseSuggestions(raw: string): Suggestion[] {
  try {
    const list: unknown = JSON.parse(raw)?.suggestions;
    if (!Array.isArray(list)) return [];
    return list
      .filter((x): x is { column: number; field: string; reason?: unknown } => typeof x?.column === 'number' && typeof x?.field === 'string')
      .map((x) => ({ column: x.column, field: x.field, reason: typeof x.reason === 'string' ? x.reason : '' }));
  } catch { return []; }
}

/**
 * Asks the on-device model about the given columns. Call it from a click: the first use downloads the model,
 * which the browser allows only after the person acts. `onProgress` receives the download share, 0 to 1.
 */
export async function suggestColumns(profiles: ColumnProfile[], onProgress?: (share: number) => void, signal?: AbortSignal): Promise<Suggestion[]> {
  const lm = api();
  if (!lm || !profiles.length) return [];
  const session = await lm.create({
    ...LANGUAGES, signal,
    monitor(m: EventTarget) { m.addEventListener('downloadprogress', (e) => onProgress?.((e as ProgressEvent).loaded)); },
  });
  try {
    return parseSuggestions(await session.prompt(censusPrompt(profiles), { responseConstraint: SCHEMA, signal }));
  } finally {
    session.destroy();
  }
}

// ---------------------------------------------------------------- reading a search question (AN-08)

const FILTER_FIELDS = ['segment', 'county', 'industry', 'intermediary', 'underwriter', 'provider', 'scheme', 'status', 'lossRatio', 'renewal', 'amount', 'premium', 'lives', 'serviceDate', 'benefit', 'risk', 'outlook', 'age', 'relation', 'sex', 'text'];
const QUERY_SCHEMA = {
  type: 'object', required: ['entity', 'filters'],
  properties: {
    entity: { type: 'string', enum: ['schemes', 'claims', 'members'] },
    filters: {
      type: 'array',
      items: {
        type: 'object', required: ['field', 'op', 'value'],
        properties: {
          field: { type: 'string', enum: FILTER_FIELDS },
          op: { type: 'string', enum: ['is', 'gt', 'gte', 'lt', 'lte', 'between'] },
          value: { type: ['string', 'number'] }, value2: { type: ['string', 'number'] },
        },
      },
    },
  },
};

export interface QueryWords { counties: string[]; industries: string[]; intermediaries: string[]; providers: string[]; schemes: string[]; underwriters: string[] }

/** The prompt for a search question: the fields allowed, the book's own names, today's date, and the question. */
export function queryPrompt(question: string, words: QueryWords, today: string): string {
  return [
    'Turn a search question about a health insurance book into filters. Today is ' + today + '.',
    'entity: schemes (group policies), claims, or members (people covered).',
    'Fields for schemes: segment (SME or Micro), county, industry, intermediary, underwriter, status (live, lapsed, cancelled, expired, suspended, failsafe), lossRatio (a fraction: 0.8 means 80%), renewal (dates the policy ends, op between, YYYY-MM-DD), premium (KES), lives, outlook (warning or act), text.',
    'Fields for claims: segment, county (of the provider), intermediary, provider, scheme, status (received, in_review, investigation, approved, partial, declined, paid; join several with |), amount (KES billed), serviceDate (treatment dates, op between, YYYY-MM-DD), benefit (inpatient, outpatient, maternity, dental, optical), risk (high, medium, flagged), text.',
    'Fields for members: segment, county, industry, intermediary, scheme, status (on or off cover), age, relation (principal, spouse, child, dependant), sex (F or M), text.',
    'Operators: is, gt, gte, lt, lte, between (with value2). Use names exactly as listed below; leave out anything you cannot match.',
    `Counties: ${words.counties.join(', ')}.`,
    `Industries: ${words.industries.join(', ')}.`,
    `Intermediaries: ${words.intermediaries.join(', ')}.`,
    `Providers: ${words.providers.join(', ')}.`,
    `Underwriters: ${words.underwriters.join(', ')}.`,
    `Schemes: ${words.schemes.slice(0, 80).join(', ')}.`,
    'Answer with JSON only.',
    '',
    `Question: ${question.slice(0, 300)}`,
  ].join('\n');
}

/**
 * Asks the on-device model to read a search question the rules could not. Returns its raw answer, which the
 * caller must pass through validateQuery before using any of it. Call it from a click.
 */
export async function suggestQuery(question: string, words: QueryWords, today: string, onProgress?: (share: number) => void, signal?: AbortSignal): Promise<unknown> {
  const lm = api();
  if (!lm || !question.trim()) return null;
  const session = await lm.create({
    ...LANGUAGES, signal,
    monitor(m: EventTarget) { m.addEventListener('downloadprogress', (e) => onProgress?.((e as ProgressEvent).loaded)); },
  });
  try {
    try { return JSON.parse(await session.prompt(queryPrompt(question, words, today), { responseConstraint: QUERY_SCHEMA, signal })); }
    catch { return null; }
  } finally {
    session.destroy();
  }
}

// ---------------------------------------------------------------- reading a medical declaration (AI-03)

export const MODEL_NAME = 'Chrome built-in model, on this device';

/** The prompt for a declaration: the guide's conditions, the people named, what the rules found, and the text. */
export function declarationPrompt(text: string, people: string[], guide: { code: string; name: string }[], found: { code: string; person?: string }[]): string {
  return [
    'You read medical declarations from a group health insurance proposal in Kenya. The text may mix English and Swahili.',
    'List each medical condition that a person says they have now, or had in the past. For each, choose the closest code from this list:',
    ...guide.map((g) => `- ${g.code}: ${g.name}`),
    'Leave out: conditions a person says they do not have; conditions of relatives ("mother had cancer"); anything not on the list; anything you are unsure of.',
    'quote must copy the exact words from the text that name the condition, no more than 12 words. person must be one of these names, or left out: ' + (people.length ? people.join('; ') : '(none listed)') + '.',
    'severe is true only if the text says the condition is uncontrolled, recent, or needed a hospital admission.',
    found.length ? 'These were already found; do not repeat them: ' + found.map((f) => `${f.code}${f.person ? ` for ${f.person}` : ''}`).join(', ') + '.' : '',
    'Answer with JSON only.',
    '',
    'Text:',
    text.slice(0, 4000),
  ].filter(Boolean).join('\n');
}

/**
 * Asks the on-device model for conditions the word list missed. Returns its raw answer, which must go through
 * validateAiFindings: every finding has to quote the text and name a condition in the guide. Call from a click.
 */
export async function suggestFindings(text: string, people: string[], guide: { code: string; name: string }[], found: { code: string; person?: string }[], onProgress?: (share: number) => void, signal?: AbortSignal): Promise<unknown> {
  const lm = api();
  if (!lm || !text.trim()) return null;
  const schema = {
    type: 'object', required: ['findings'],
    properties: {
      findings: {
        type: 'array',
        items: {
          type: 'object', required: ['code', 'quote'],
          properties: { code: { type: 'string', enum: guide.map((g) => g.code) }, quote: { type: 'string' }, person: { type: 'string' }, severe: { type: 'boolean' }, reason: { type: 'string' } },
        },
      },
    },
  };
  const session = await lm.create({
    ...LANGUAGES, signal,
    monitor(m: EventTarget) { m.addEventListener('downloadprogress', (e) => onProgress?.((e as ProgressEvent).loaded)); },
  });
  try {
    try { return JSON.parse(await session.prompt(declarationPrompt(text, people, guide, found), { responseConstraint: schema, signal })); }
    catch { return null; }
  } finally {
    session.destroy();
  }
}
