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
