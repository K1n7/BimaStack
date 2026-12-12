import { afterEach, describe, expect, it } from 'vitest';
import { assistantStatus, censusPrompt, parseSuggestions, suggestColumns } from '../assist';
import { applySuggestions, profileColumns, proposeMapping } from '../../domain/census-import';

const START = '2027-01-01';
const file = [
  ['Jina', 'Kategoria', 'Mwaka'],
  ['Jane Doe', 'Mke', '1988'], ['John Doe', 'Mme', '1986'], ['Amy Doe', 'Mke', '2016'], ['Sam Roe', 'Mme', '1979'], ['Ann Roe', 'Mke', '1981'],
];

afterEach(() => { delete (globalThis as { LanguageModel?: unknown }).LanguageModel; });

describe('on-device AI for census columns', () => {
  it('reports unavailable where the browser has no built-in model', async () => {
    expect(await assistantStatus()).toBe('unavailable');
    expect(await suggestColumns([{ column: 0, header: 'x', filled: 1, dateLike: 0, numeric: 0 }])).toEqual([]);
  });

  it('sends headers and value shapes only, never the names in the file', () => {
    const p = proposeMapping(file, START);
    const prompt = censusPrompt(profileColumns(file, p, START));
    expect(prompt).toContain('Kategoria');
    expect(prompt).not.toContain('Jane');
    expect(prompt).not.toContain('1988');
  });

  it('keeps only well-formed answers', () => {
    expect(parseSuggestions('not json')).toEqual([]);
    expect(parseSuggestions('{"suggestions":[{"column":1,"field":"sex","reason":"Swahili"},{"column":"2","field":"dob"},{"field":"age"}]}'))
      .toEqual([{ column: 1, field: 'sex', reason: 'Swahili' }]);
  });

  it('asks the model with a JSON schema, and closes the session', async () => {
    let asked: { input: string; options?: { responseConstraint?: object } } | null = null;
    let destroyed = false;
    (globalThis as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        prompt: async (input: string, options?: { responseConstraint?: object }) => {
          asked = { input, options };
          return JSON.stringify({ suggestions: [{ column: 1, field: 'sex', reason: 'Mke and Mme are Swahili for wife and husband.' }] });
        },
        destroy: () => { destroyed = true; },
      }),
    };
    expect(await assistantStatus()).toBe('available');
    const p = proposeMapping(file, START);
    const suggestions = await suggestColumns(profileColumns(file, p, START));
    expect(asked!.options!.responseConstraint).toBeDefined();
    expect(destroyed).toBe(true);
    const next = applySuggestions(p.mappings, suggestions);
    expect(next[1]).toMatchObject({ field: 'sex', source: 'assistant' });
  });
});
