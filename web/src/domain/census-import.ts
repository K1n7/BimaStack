// Census import (UW-03): turns a client's staff spreadsheet into census lines, however it is laid out.
//
// The rules here do most of the work. They find the header row under any title rows, recognise columns by
// their headers and by what is in them, read dates the way Kenyan files write them (day first), and group
// dependants with their principal by staff or member number, or by order. Columns the rules cannot place are
// left for a person, or the on-device assistant, to map. Columns a quote does not need, such as ID and phone
// numbers, are recognised so they can be left out on purpose. Plain TypeScript; nothing here leaves the browser.
import type { CensusLine, Relation, Sex } from './types';
import { ageAt } from './rating';

export type CensusField = 'name' | 'firstName' | 'otherNames' | 'surname' | 'relation' | 'sex' | 'dob' | 'age' | 'family' | 'ignore';

export const FIELD_LABELS: Record<CensusField, string> = {
  name: 'Full name', firstName: 'First name', otherNames: 'Other names', surname: 'Surname',
  relation: 'Relationship', sex: 'Sex', dob: 'Date of birth', age: 'Age',
  family: 'Staff or member number', ignore: 'Do not import',
};

/** How a column's mapping was decided, shown beside it so a person can judge it. */
export type MatchSource = 'header' | 'values' | 'assistant' | 'person' | 'none';

export interface ColumnMapping {
  index: number;
  header: string;
  field: CensusField;
  confidence: number;
  source: MatchSource;
  reason: string;
  /** Up to three filled values, to help a person check the mapping. Shown on screen only. */
  sample: string[];
}

export interface MappingProposal {
  headerRow: number;              // index into the table; -1 when the file has no header row
  mappings: ColumnMapping[];
  dateOrder: 'dmy' | 'mdy';
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const compact = (h: string) => norm(h).replace(/ /g, '');

const SYNONYMS: Record<Exclude<CensusField, 'ignore'>, string[]> = {
  name: ['name', 'names', 'full name', 'full names', 'member name', 'employee name', 'staff name', 'beneficiary name', 'insured name', 'dependant name', 'dependent name', 'jina'],
  firstName: ['first name', 'firstname', 'given name', 'given names', 'forename', 'fname'],
  otherNames: ['middle name', 'other names', 'other name', 'second name', 'middle names'],
  surname: ['surname', 'last name', 'lastname', 'family name', 'lname'],
  relation: ['relation', 'relationship', 'member type', 'relationship to principal', 'relation to principal', 'dependant type', 'dependent type', 'beneficiary type', 'member category', 'uhusiano'],
  sex: ['sex', 'gender', 'm f', 'jinsia'],
  dob: ['dob', 'date of birth', 'birth date', 'birthdate', 'born', 'birthday', 'birth', 'tarehe ya kuzaliwa'],
  age: ['age', 'age years', 'age yrs', 'umri', 'age at entry', 'age next birthday', 'anb'],
  family: ['staff no', 'staff number', 'staff id', 'employee no', 'employee number', 'employee id', 'emp no', 'payroll no', 'payroll number', 'pf no', 'personal number', 'family no', 'family number', 'family id', 'family code', 'principal no', 'principal number', 'principal staff no', 'member no', 'member number', 'membership no', 'membership number', 'member id'],
};

/** Personal details a quote never needs. Recognised so they are left out deliberately. */
const NOT_NEEDED = ['id no', 'id number', 'national id', 'national id no', 'id', 'passport', 'passport no', 'phone', 'phone no', 'phone number', 'mobile', 'mobile no', 'telephone', 'tel', 'email', 'email address', 'e mail', 'kra pin', 'pin', 'pin no', 'nhif', 'nhif no', 'sha', 'sha no', 'address', 'postal address', 'residence', 'salary', 'basic salary', 'grade', 'job grade', 'department', 'designation', 'job title', 'branch', 'county', 'location', 'remarks', 'comments', 'no', 's no', 'sno', 'serial', '#'];

function headerField(header: string): { field: CensusField; exact: boolean } | null {
  const n = norm(header), c = compact(header);
  if (!n) return null;
  for (const [field, list] of Object.entries(SYNONYMS) as [CensusField, string[]][])
    if (list.some((s) => s === n || s.replace(/ /g, '') === c)) return { field, exact: true };
  if (NOT_NEEDED.some((s) => s === n || s.replace(/ /g, '') === c)) return { field: 'ignore', exact: true };
  // A longer header that contains a known phrase as whole words: "Date of birth (dd/mm/yyyy)", "Principal staff no".
  const padded = ` ${n} `;
  for (const [field, list] of Object.entries(SYNONYMS) as [CensusField, string[]][])
    if (list.some((s) => s.length > 3 && padded.includes(` ${s} `))) return { field, exact: false };
  if (NOT_NEEDED.some((s) => s.length > 3 && padded.includes(` ${s} `))) return { field: 'ignore', exact: false };
  return null;
}

// ---------------------------------------------------------------- reading values

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

function ymd(y: number, m: number, d: number): string | null {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2100)) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}
const fullYear = (y: number, refYear: number) => (y >= 100 ? y : 2000 + y <= refYear ? 2000 + y : 1900 + y);
const monthOf = (s: string) => MONTHS.indexOf(s.slice(0, 3)) + 1;

/**
 * Reads a date of birth. Kenyan files write day first, so 04/05/1988 is 4 May unless the column shows
 * otherwise. Handles ISO dates, month names, two-digit years, Excel serial numbers and a bare year of birth
 * (taken as 1 July and marked as estimated).
 */
export function parseDate(raw: string, order: 'dmy' | 'mdy', refYear: number): { iso: string; estimated: boolean } | null {
  const v = raw.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (!v) return null;
  let m: RegExpMatchArray | null;
  const ok = (iso: string | null, estimated = false) => (iso ? { iso, estimated } : null);
  if ((m = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ t].*)?$/))) return ok(ymd(+m[1], +m[2], +m[3]));
  if ((m = v.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?: .*)?$/))) {
    const a = +m[1], b = +m[2], y = fullYear(+m[3], refYear);
    return ok(order === 'dmy' ? ymd(y, b, a) : ymd(y, a, b));
  }
  if ((m = v.match(/^(\d{1,2})[ \-/.]?([a-z]{3,9})\.?[ \-/.]?(\d{4}|\d{2})$/)) && monthOf(m[2])) return ok(ymd(fullYear(+m[3], refYear), monthOf(m[2]), +m[1]));
  if ((m = v.match(/^([a-z]{3,9})\.?[ \-/.]?(\d{1,2})[ \-/.]+(\d{4}|\d{2})$/)) && monthOf(m[1])) return ok(ymd(fullYear(+m[3], refYear), monthOf(m[1]), +m[2]));
  if ((m = v.match(/^(\d{4})$/)) && +m[1] >= 1900 && +m[1] <= refYear) return ok(`${m[1]}-07-01`, true);
  if ((m = v.match(/^(\d{5})(\.\d+)?$/))) {
    // Excel stores dates as days since 30 December 1899.
    const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(+m[1]) * DAY);
    return ok(ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()));
  }
  return null;
}

export function parseSex(raw: string): Sex | null {
  const v = norm(raw);
  if (['m', 'male', 'man', 'boy', 'mr'].includes(v)) return 'M';
  if (['f', 'female', 'woman', 'girl', 'mrs', 'ms', 'miss'].includes(v)) return 'F';
  return null;
}

/** Reads a relationship, with the sex it implies where it does: a wife is female, a son male. */
export function parseRelation(raw: string): { relation: Relation; sex: Sex | null } | null {
  const v = norm(raw).replace(/[0-9]/g, '').trim();
  if (['principal', 'principle', 'self', 'employee', 'staff', 'main member', 'main', 'member', 'policyholder', 'policy holder', 'holder', 'p', 'e', 'emp'].includes(v)) return { relation: 'principal', sex: null };
  if (['wife'].includes(v)) return { relation: 'spouse', sex: 'F' };
  if (['husband'].includes(v)) return { relation: 'spouse', sex: 'M' };
  if (['spouse', 'partner', 's', 'sp', 'spouse dependant'].includes(v)) return { relation: 'spouse', sex: null };
  if (['son', 'boy'].includes(v)) return { relation: 'child', sex: 'M' };
  if (['daughter', 'girl'].includes(v)) return { relation: 'child', sex: 'F' };
  if (['child', 'children', 'kid', 'c', 'ch', 'dependant', 'dependent', 'dep', 'child dependant', 'child dependent', 'd'].includes(v)) return { relation: 'child', sex: null };
  return null;
}

function parseAge(raw: string): number | null {
  const m = raw.trim().toLowerCase().match(/^(\d{1,3})(?:\.\d+)?\s*(?:y|yr|yrs|years?)?$/);
  return m && +m[1] <= 110 ? +m[1] : null;
}

const looksLikeName = (v: string) => /^[\p{L}][\p{L}'.\- ]*$/u.test(v.trim()) && /\p{L}{2,}/u.test(v);
const titleCase = (v: string) => (/\p{Ll}/u.test(v) ? v : v.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()));
const clean = (v: string) => titleCase(v.replace(/\s+/g, ' ').trim());

// ---------------------------------------------------------------- proposing a mapping

const share = (values: string[], test: (v: string) => boolean) => (values.length ? values.filter(test).length / values.length : 0);

function dateOrderFor(values: string[]): 'dmy' | 'mdy' {
  let dmy = 0, mdy = 0;
  for (const v of values) {
    const m = v.trim().match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12) dmy++;
    if (+m[2] > 12) mdy++;
  }
  return mdy > dmy ? 'mdy' : 'dmy';
}

/**
 * The row, within the first fifteen, that reads most like a header; title rows above it are skipped. Failing
 * that, the first row counts as a header if one of its cells is a known heading, or if it is all words while
 * the rows under it hold numbers or dates. Otherwise the file has no header row and columns are read by value.
 */
export function findHeaderRow(table: string[][]): number {
  let best = -1, bestScore = 1;
  table.slice(0, 15).forEach((row, i) => {
    const score = row.filter((c) => c && headerField(c)).length;
    if (score > bestScore) { best = i; bestScore = score; }
  });
  if (best >= 0) return best;
  const first = table.findIndex((r) => r.some((c) => c?.trim()));
  if (first < 0 || first >= 15) return -1;
  const row = table[first], below = table.slice(first + 1, first + 6).filter((r) => r.some((c) => c?.trim()));
  const known = row.some((c) => c && headerField(c));
  const words = row.filter(Boolean).every((c) => !/\d/.test(c) && c.length <= 40);
  const differs = row.some((c, i) => c && below.some((r) => /\d/.test(r[i] ?? '')));
  return known || (words && differs) ? first : -1;
}

const columnLetter = (i: number) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));

/** Suggests what each column holds, from its header first and its values second, with a reason for each. */
export function proposeMapping(table: string[][], refDate: string): MappingProposal {
  const headerRow = findHeaderRow(table);
  const width = Math.max(0, ...table.map((r) => r.length));
  const body = table.slice(headerRow + 1).filter((r) => r.some((c) => c?.trim()));
  const refYear = Number(refDate.slice(0, 4));
  const columns = Array.from({ length: width }, (_, i) => body.map((r) => (r[i] ?? '').trim()).filter(Boolean));
  const dateCols = columns.map((vals) => share(vals, (v) => !!parseDate(v, dateOrderFor(vals), refYear)));
  const dobIndex = dateCols.indexOf(Math.max(...dateCols));
  const dateOrder = dobIndex >= 0 ? dateOrderFor(columns[dobIndex]) : 'dmy';

  const mappings: ColumnMapping[] = columns.map((vals, index) => {
    const header = headerRow >= 0 ? (table[headerRow][index] ?? '').trim() : '';
    const sample = vals.slice(0, 3);
    const named = header ? headerField(header) : null;
    const label = header ? `"${header}"` : `Column ${columnLetter(index)}`;
    const valueCheck: Partial<Record<CensusField, number>> = {
      dob: share(vals, (v) => !!parseDate(v, dateOrder, refYear)),
      sex: share(vals, (v) => !!parseSex(v)),
      relation: share(vals, (v) => !!parseRelation(v)),
      age: share(vals, (v) => parseAge(v) !== null),
      name: share(vals, looksLikeName),
    };
    if (!vals.length) return { index, header, field: 'ignore', confidence: 1, source: 'values', reason: 'Empty column.', sample };
    if (named) {
      const fit = valueCheck[named.field];
      if (named.field === 'ignore') return { index, header, field: 'ignore', confidence: 0.95, source: 'header', reason: 'Not needed for a quote, so not imported.', sample };
      if (fit !== undefined && fit < 0.5)
        return { index, header, field: named.field, confidence: 0.45, source: 'header', reason: `${label} sounds like ${FIELD_LABELS[named.field].toLowerCase()}, but only ${Math.round(fit * 100)}% of its values fit. Check it.`, sample };
      return { index, header, field: named.field, confidence: named.exact ? 0.95 : 0.8, source: 'header', reason: `${label} reads as ${FIELD_LABELS[named.field].toLowerCase()}${fit !== undefined ? `; ${Math.round(fit * 100)}% of values fit` : ''}.`, sample };
    }
    // No header to go on: judge by the values alone.
    const byValue: [CensusField, number, string][] = [
      ['sex', valueCheck.sex!, 'are M/F or male/female'],
      ['relation', valueCheck.relation!, 'are relationships such as self, spouse or child'],
      ['dob', valueCheck.dob!, 'are dates'],
      ['name', valueCheck.name!, 'look like names'],
    ];
    const hit = byValue.find(([, s]) => s >= 0.85);
    if (hit) return { index, header, field: hit[0], confidence: 0.7, source: 'values', reason: `${Math.round(hit[1] * 100)}% of values in ${label} ${hit[2]}.`, sample };
    return { index, header, field: 'ignore', confidence: 0, source: 'none', reason: `Could not tell what ${label} holds. Choose a field or leave it out.`, sample };
  });
  return { headerRow, mappings: settle(mappings), dateOrder };
}

/** One column per field, the most confident winning. "Name" beside "Surname" holds the other names. */
function settle(mappings: ColumnMapping[]): ColumnMapping[] {
  const out = mappings.map((m) => ({ ...m }));
  const best = new Map<CensusField, ColumnMapping>();
  for (const m of out) {
    if (m.field === 'ignore') continue;
    const cur = best.get(m.field);
    if (!cur || m.confidence > cur.confidence) {
      if (cur) Object.assign(cur, { field: 'ignore', source: 'none', confidence: 0, reason: `Another column is a better fit for ${FIELD_LABELS[cur.field].toLowerCase()}. Choose a field or leave it out.` });
      best.set(m.field, m);
    } else Object.assign(m, { field: 'ignore', source: 'none', confidence: 0, reason: `Another column is a better fit for ${FIELD_LABELS[m.field].toLowerCase()}. Choose a field or leave it out.` });
  }
  const name = best.get('name');
  if (name && best.get('surname') && !best.get('firstName') && ['name', 'names', 'jina'].includes(norm(name.header)))
    Object.assign(name, { field: 'firstName', reason: `With a separate surname column, "${name.header}" holds the first and other names.` });
  else if (name) for (const f of ['firstName', 'otherNames', 'surname'] as CensusField[]) {
    const part = best.get(f);
    if (part) Object.assign(part, { field: 'ignore', source: 'values', confidence: 0.9, reason: `"${name.header}" already holds the full name.` });
  }
  return out;
}

/** A person's choice for one column. Any other column that held that field lets it go. */
export function setMapping(mappings: ColumnMapping[], index: number, field: CensusField): ColumnMapping[] {
  return mappings.map((m) => {
    if (m.index === index) return { ...m, field, source: 'person', confidence: 1, reason: field === 'ignore' ? 'Left out by you.' : 'Chosen by you.' };
    if (field !== 'ignore' && m.field === field) return { ...m, field: 'ignore', source: 'none', confidence: 0, reason: `You chose another column for ${FIELD_LABELS[field].toLowerCase()}.` };
    return m;
  });
}

// ---------------------------------------------------------------- the assistant's part

export interface ColumnProfile {
  column: number; header: string; filled: number;
  dateLike: number; numeric: number; min?: number; max?: number;
  /** Only for columns with a handful of short repeated words (M/F, Self/Wife/Son): never names or numbers. */
  distinct?: string[];
}

/**
 * What the assistant may see about the columns nobody has placed: the header and the shape of the values,
 * never the values themselves, except short repeated codes such as M/F or Self/Wife/Son.
 */
export function profileColumns(table: string[][], p: MappingProposal, refDate: string): ColumnProfile[] {
  const refYear = Number(refDate.slice(0, 4));
  const body = table.slice(p.headerRow + 1).filter((r) => r.some((c) => c?.trim()));
  return p.mappings.filter((m) => m.source === 'none').map((m) => {
    const vals = body.map((r) => (r[m.index] ?? '').trim()).filter(Boolean);
    const nums = vals.map(Number).filter((n) => Number.isFinite(n));
    const distinct = [...new Set(vals.map((v) => v.toLowerCase()))];
    const codes = distinct.length <= 8 && distinct.every((v) => v.length <= 12 && /^[a-z .]+$/.test(v)) && vals.length >= distinct.length * 2;
    return {
      column: m.index, header: m.header, filled: body.length ? vals.length / body.length : 0,
      dateLike: share(vals, (v) => !!parseDate(v, p.dateOrder, refYear)), numeric: vals.length ? nums.length / vals.length : 0,
      ...(nums.length ? { min: Math.min(...nums), max: Math.max(...nums) } : {}),
      ...(codes ? { distinct } : {}),
    };
  });
}

export interface Suggestion { column: number; field: string; reason?: string }

/** Takes the assistant's suggestions only where they are valid: an unplaced column, a real field, not already taken. */
export function applySuggestions(mappings: ColumnMapping[], suggestions: Suggestion[]): ColumnMapping[] {
  const taken = new Set(mappings.filter((m) => m.field !== 'ignore').map((m) => m.field));
  const fields = new Set(Object.keys(FIELD_LABELS));
  return mappings.map((m) => {
    const s = suggestions.find((x) => x.column === m.index);
    if (!s || m.source !== 'none' || !fields.has(s.field)) return m;
    const field = s.field as CensusField;
    if (field !== 'ignore') { if (taken.has(field)) return m; taken.add(field); }
    const why = (s.reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 140);
    return { ...m, field, source: 'assistant', confidence: 0.6, reason: `Suggested by on-device AI${why ? `: ${why}` : '.'} Check it.` };
  });
}

// ---------------------------------------------------------------- building the census

export interface ImportResult {
  lines: CensusLine[];
  families: number;
  /** Plain notes on what the import assumed, for the person to check. */
  notes: string[];
  skipped: { row: number; reason: string }[];
}

interface Person { row: number; name: string; relation: Relation | null; sex: Sex | null; dob: string; estimated: boolean; key: string; suffix: number | null }

const SUFFIX = /^(.*?\S)[\s\-/.](\d{1,2})$/;

/** Estimated birth date for a stated age: half a year before the birthday that gives that age on the start date. */
function dobFromAge(age: number, start: string): string {
  const d = new Date(start + 'T00:00:00Z');
  d.setUTCFullYear(d.getUTCFullYear() - age);
  return new Date(d.getTime() - 182 * DAY).toISOString().slice(0, 10);
}

export function importCensus(table: string[][], p: MappingProposal, startDate: string): ImportResult {
  const col = (f: CensusField) => p.mappings.find((m) => m.field === f)?.index ?? -1;
  const at = (row: string[], f: CensusField) => { const i = col(f); return i >= 0 ? (row[i] ?? '').trim() : ''; };
  const refYear = Number(startDate.slice(0, 4));
  const notes: string[] = [];
  const skipped: ImportResult['skipped'] = [];
  let estimated = 0, fromAge = 0, missingDob = 0, sexGuessed = 0, relationGuessed = 0;

  // Read every row into a person.
  const people: Person[] = [];
  table.forEach((row, i) => {
    if (i <= p.headerRow || !row.some((c) => c?.trim())) return;
    const name = clean(at(row, 'name') || [at(row, 'firstName'), at(row, 'otherNames'), at(row, 'surname')].filter(Boolean).join(' '));
    if (!name) { skipped.push({ row: i + 1, reason: 'No name.' }); return; }
    if (/^(grand )?total\b/i.test(name)) { skipped.push({ row: i + 1, reason: 'A total row, not a person.' }); return; }
    const relRaw = at(row, 'relation');
    const rel = relRaw ? parseRelation(relRaw) : null;
    if (relRaw && !rel) { skipped.push({ row: i + 1, reason: `"${relRaw}" is not a relationship this cover takes (principal, spouse or child).` }); return; }
    let dob = '', est = false;
    const d = parseDate(at(row, 'dob'), p.dateOrder, refYear);
    if (d) { dob = d.iso; est = d.estimated; if (est) estimated++; }
    else { const age = parseAge(at(row, 'age')); if (age !== null) { dob = dobFromAge(age, startDate); est = true; fromAge++; } else missingDob++; }
    people.push({ row: i + 1, name, relation: rel?.relation ?? null, sex: parseSex(at(row, 'sex')) ?? rel?.sex ?? null, dob, estimated: est, key: at(row, 'family'), suffix: null });
  });

  // Group into families: by staff or member number where there is one, otherwise by order.
  const hasRelation = col('relation') >= 0;
  let groups: Person[][] = [];
  const keyed = col('family') >= 0 && people.some((x) => x.key);
  if (keyed) {
    const keys = people.map((x) => x.key).filter(Boolean);
    const withSuffix = keys.filter((k) => SUFFIX.test(k));
    const prefixes = withSuffix.map((k) => k.match(SUFFIX)![1]);
    const suffixMode = withSuffix.length >= keys.length * 0.8 && new Set(prefixes).size < prefixes.length;
    if (suffixMode) {
      for (const x of people) { const m = x.key.match(SUFFIX); if (m) { x.key = m[1]; x.suffix = +m[2]; } }
      notes.push('Member numbers end in a family suffix (such as -00, -01), so people are grouped by the part before it.');
    }
    const byKey = new Map<string, Person[]>();
    let last = '';
    for (const x of people) {
      // A blank number on a dependant's row means the family of the row above.
      const k = x.key || (x.relation && x.relation !== 'principal' ? last : `row-${x.row}`);
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k)!.push(x);
      last = k;
    }
    groups = [...byKey.values()];
    if (hasRelation && groups.filter((g) => g.filter((x) => x.relation === 'principal').length > 1).length > groups.length * 0.3) {
      notes.push(`The column "${p.mappings[col('family')].header}" does not identify families (several principals share a number), so people are grouped by order instead.`);
      groups = [];
    }
  }
  if (!groups.length) {
    if (!hasRelation) notes.push('There is no relationship column, so everyone is treated as a principal. Mark spouses and children below if there are any.');
    let cur: Person[] | null = null;
    for (const x of people) {
      if (!hasRelation || x.relation === 'principal' || !x.relation) { cur = [x]; groups.push(cur); if (hasRelation && !x.relation) relationGuessed++; x.relation = 'principal'; }
      else if (cur) cur.push(x);
      else skipped.push({ row: x.row, reason: 'A dependant with no principal above it.' });
    }
  }

  // Within each family: one principal first, then dependants, with relationships and sex settled.
  const lines: CensusLine[] = [];
  let families = 0;
  for (const g of groups) {
    let pi = g.findIndex((x) => x.relation === 'principal');
    if (pi < 0) pi = g.findIndex((x) => x.suffix === 0);
    if (pi < 0) {
      if (hasRelation && g.every((x) => x.relation)) { for (const x of g) skipped.push({ row: x.row, reason: `No principal in this family${x.key ? ` (${x.key})` : ''}.` }); continue; }
      pi = 0;
    }
    const principal = g[pi];
    if (principal.relation !== 'principal') { if (principal.relation) relationGuessed++; principal.relation = 'principal'; }
    const pAge = principal.dob ? ageAt(principal.dob, startDate) : NaN;
    let spouses = g.filter((x, i) => i !== pi && x.relation === 'spouse').length;
    const family = lines.length;
    const ordered = [principal, ...g.filter((_, i) => i !== pi)];
    for (const x of ordered) {
      if (x !== principal) {
        if (x.relation === 'principal') { x.relation = 'spouse'; relationGuessed++; }
        if (!x.relation) {
          const age = x.dob ? ageAt(x.dob, startDate) : NaN;
          const spouseLike = age >= 18 && (Number.isNaN(pAge) || Math.abs(pAge - age) < 15) && spouses === 0;
          x.relation = spouseLike ? 'spouse' : 'child';
          if (spouseLike) spouses++;
          relationGuessed++;
        }
      }
      if (!x.sex) {
        x.sex = x.relation === 'spouse' && principal.sex ? (principal.sex === 'M' ? 'F' : 'M') : 'F';
        sexGuessed++;
      }
      lines.push({ name: x.name, relation: x.relation!, sex: x.sex, dob: x.dob, family: x === principal ? lines.length : family });
    }
    families++;
  }

  if (estimated) notes.push(`${estimated} date${estimated > 1 ? 's' : ''} of birth gave only a year, so 1 July is used. Confirm before binding.`);
  if (fromAge) notes.push(`${fromAge} date${fromAge > 1 ? 's' : ''} of birth ${fromAge > 1 ? 'were' : 'was'} estimated from age. Confirm before binding.`);
  if (missingDob) notes.push(`${missingDob} ${missingDob > 1 ? 'people have' : 'person has'} no date of birth or age. Fill ${missingDob > 1 ? 'them' : 'it'} in below.`);
  if (relationGuessed) notes.push(`${relationGuessed} relationship${relationGuessed > 1 ? 's were' : ' was'} worked out from family order and ages. Check them below.`);
  if (sexGuessed) notes.push(`${sexGuessed} ${sexGuessed > 1 ? 'people have' : 'person has'} no sex recorded${col('sex') < 0 ? ' (there is no sex column)' : ''}; set from the relationship where possible, otherwise to F. Check them below.`);
  if (p.mappings.some((m) => m.field === 'dob' && m.source !== 'none')) notes.push(`Dates are read ${p.dateOrder === 'dmy' ? 'day first (04/05/1988 is 4 May 1988)' : 'month first, because some values only make sense that way (04/23/1988)'}.`);
  return { lines, families, notes, skipped };
}
