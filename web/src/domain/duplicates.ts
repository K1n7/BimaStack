// DQ-01: possible duplicate members. The same person on two schemes at once (double cover), or entered twice
// on one scheme. Records are compared only where they could be the same person: the same date of birth, a
// date with day and month swapped, the same name, or the same phone number. Each pair carries its reasons and
// a confidence; nothing is merged or removed without a person deciding.
import type { State } from './ledger';
import type { Member, Sex } from './types';

export interface DuplicatePair {
  /** Both member numbers, sorted, joined with "~". */
  id: string;
  a: string;
  b: string;
  /** 0 to 1. Likely from 0.8, possible below. */
  score: number;
  reasons: string[];
  /** same_scheme: entered twice. other_scheme: covered twice at once. shared_phone: two people, one phone. */
  kind: 'same_scheme' | 'other_scheme' | 'shared_phone';
}

export interface Candidate { name: string; dob: string; sex?: Sex; phone?: string; schemeId?: string; startDate?: string; endDate?: string }

export const pairId = (a: string, b: string) => [a, b].sort().join('~');

const clean = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z\s'-]/g, ' ').replace(/['-]/g, '').split(/\s+/).filter(Boolean);
const phoneKey = (p?: string) => (p ?? '').replace(/\D/g, '').replace(/^254/, '0').slice(-9);

/** Edit distance where swapping two neighbouring letters counts as one slip ("Wnajiru" for "Wanjiru"). */
export function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const close = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && Math.abs(a.length - b.length) <= 2 && distance(a, b) <= (Math.max(a.length, b.length) >= 7 ? 2 : 1));

/**
 * How alike two names are: 'same' when the words match in any order, 'slip' when they match but for a typing
 * slip, 'part' when one name's words are all in the other ("Mary Otieno" in "Mary Atieno Otieno"), or null.
 */
export function nameMatch(x: string, y: string): 'same' | 'slip' | 'part' | null {
  const a = clean(x), b = clean(y);
  if (!a.length || !b.length) return null;
  if ([...a].sort().join(' ') === [...b].sort().join(' ')) return 'same';
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  const used = new Set<number>();
  let slips = 0;
  for (const w of short) {
    const exact = long.findIndex((v, i) => !used.has(i) && v === w);
    const near = exact >= 0 ? exact : long.findIndex((v, i) => !used.has(i) && close(v, w));
    if (near < 0) return null;
    if (exact < 0) slips++;
    used.add(near);
  }
  if (short.length < 2) return null;
  if (short.length === long.length) return slips <= 1 ? 'slip' : null;
  return slips === 0 ? 'part' : null;
}

/** The date with day and month swapped, where both could be a month: the commonest slip in typed dates. */
export function swapped(iso: string): string | null {
  const [y, m, d] = iso.split('-');
  if (!d || +d > 12 || d === m) return null;
  return `${y}-${d}-${m}`;
}

interface Rec { id: string; name: string; dob: string; sex: Sex; phone?: string; schemeId: string; principalId: string; from: string; to: string }

function coverOf(state: State, m: Member): [string, string] {
  const s = state.schemes[m.schemeId];
  return [m.startDate, m.endDate ?? s?.endDate ?? m.startDate];
}

/** Members who could still be on cover: not cancelled or reversed, and whose cover has not ended. */
function active(state: State, today: string): Rec[] {
  return Object.values(state.members)
    .filter((m) => !['cancelled', 'reversed', 'lapsed', 'expired'].includes(m.status) && coverOf(state, m)[1] >= today)
    .map((m) => { const [from, to] = coverOf(state, m); return { id: m.id, name: m.name, dob: m.dob, sex: m.sex, phone: m.phone, schemeId: m.schemeId, principalId: m.principalId, from, to }; });
}

/** Scores one pair. Null when they are not alike enough to show. */
function judge(x: Pick<Rec, 'name' | 'dob' | 'sex' | 'phone'>, y: Pick<Rec, 'name' | 'dob' | 'sex' | 'phone'>): { score: number; reasons: string[] } | null {
  const name = nameMatch(x.name, y.name);
  const sameDob = x.dob === y.dob;
  const swappedDob = !sameDob && swapped(x.dob) === y.dob;
  const yearSlip = !sameDob && x.dob.slice(5) === y.dob.slice(5) && Math.abs(+x.dob.slice(0, 4) - +y.dob.slice(0, 4)) === 1;
  const samePhone = !!phoneKey(x.phone) && phoneKey(x.phone) === phoneKey(y.phone);
  const sexDiffers = !!x.sex && !!y.sex && x.sex !== y.sex;
  const reasons: string[] = [];
  let score = 0;
  if (name && (sameDob || swappedDob || yearSlip)) {
    score = name === 'same' ? 0.9 : name === 'slip' ? 0.82 : 0.72;
    reasons.push(name === 'same' ? 'Same name' : name === 'slip' ? 'Same name but for a typing slip' : 'One name contains the other');
    if (sameDob) { reasons.push('Same date of birth'); score += 0.06; }
    else if (swappedDob) { reasons.push('Date of birth with day and month swapped'); score -= 0.08; }
    else { reasons.push('Date of birth a year apart'); score -= 0.1; }
  } else if (name === 'same' && !sameDob) {
    return null;                                   // common names are shared by different people
  } else if (samePhone) {
    return { score: 0.4, reasons: ['Same phone number on two families'] };
  } else return null;
  if (samePhone) { reasons.push('Same phone number'); score += 0.04; }
  if (sexDiffers) { reasons.push('Sex recorded differently'); score -= 0.15; }
  return { score: Math.max(0, Math.min(0.99, Math.round(score * 100) / 100)), reasons };
}

/**
 * Every possible duplicate among members on cover. Pairs a person has already decided are left out unless
 * `includeDecided` is set. Twins (one family, one birthday, different first names) are not matched, because
 * their names differ.
 */
export function findDuplicates(state: State, today: string, opts: { includeDecided?: boolean } = {}): DuplicatePair[] {
  const recs = active(state, today);
  const blocks = new Map<string, Rec[]>();
  const put = (k: string, r: Rec) => { const l = blocks.get(k); if (l) l.push(r); else blocks.set(k, [r]); };
  for (const r of recs) {
    put(`d:${r.dob}`, r);
    const sw = swapped(r.dob); if (sw) put(`d:${sw}`, r);
    put(`y:${r.dob.slice(5)}:${clean(r.name).sort().join(' ')}`, r);
    const p = phoneKey(r.phone); if (p) put(`p:${p}`, r);
  }
  const seen = new Set<string>();
  const out: DuplicatePair[] = [];
  for (const group of blocks.values()) {
    if (group.length < 2 || group.length > 400) continue;
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const x = group[i], y = group[j];
      if (x.id === y.id) continue;
      const id = pairId(x.id, y.id);
      if (seen.has(id)) continue;
      seen.add(id);
      if (!opts.includeDecided && state.duplicateReviews?.[id]) continue;
      if (x.schemeId !== y.schemeId && (x.to < y.from || y.to < x.from)) continue;   // one cover ended before the other began
      const j2 = judge(x, y);
      if (!j2) continue;
      // One family, one birthday, first names a letter apart: could be twins, so only possible.
      if (x.principalId === y.principalId && j2.reasons[0].startsWith('Same name but')) { j2.score = Math.max(0, Math.round((j2.score - 0.25) * 100) / 100); j2.reasons.push('Same family: could be twins'); }
      const kind: DuplicatePair['kind'] = j2.reasons[0].startsWith('Same phone number on two') ? 'shared_phone' : x.schemeId === y.schemeId ? 'same_scheme' : 'other_scheme';
      if (kind === 'shared_phone' && x.principalId === y.principalId) continue;      // one family sharing a phone
      const [a, b] = [x.id, y.id].sort();
      out.push({ id, a, b, kind, ...j2 });
    }
  }
  return out.sort((p, q) => q.score - p.score || p.id.localeCompare(q.id));
}

/** Members already on cover who look like the person about to be added or quoted. */
export function matchesFor(state: State, c: Candidate, today: string, excludeId?: string): { member: Member; score: number; reasons: string[] }[] {
  if (!c.name.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(c.dob)) return [];
  return active(state, today)
    .filter((r) => r.id !== excludeId)
    .map((r) => ({ r, j: judge({ name: c.name, dob: c.dob, sex: c.sex as Sex, phone: c.phone }, r) }))
    .filter((x): x is { r: Rec; j: { score: number; reasons: string[] } } => !!x.j && x.j.score >= 0.6)
    .sort((p, q) => q.j.score - p.j.score)
    .slice(0, 5)
    .map(({ r, j }) => ({ member: state.members[r.id], ...j }));
}

/** People listed twice in one census, by line number (from 1). */
export function censusRepeats(lines: { name: string; dob: string }[]): { first: number; second: number; reasons: string[] }[] {
  const out: { first: number; second: number; reasons: string[] }[] = [];
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const x = lines[i], y = lines[j];
    if (!x.dob || !y.dob) continue;
    if (x.dob !== y.dob && swapped(x.dob) !== y.dob) continue;
    const j2 = judge({ name: x.name, dob: x.dob, sex: undefined as unknown as Sex }, { name: y.name, dob: y.dob, sex: undefined as unknown as Sex });
    if (j2 && j2.score >= 0.7) out.push({ first: i + 1, second: j + 1, reasons: j2.reasons });
  }
  return out;
}

/** Possible duplicates of one member that nobody has decided yet. */
export function duplicatesOf(state: State, memberId: string, today: string) {
  const m = state.members[memberId];
  if (!m) return [];
  return matchesFor(state, { name: m.name, dob: m.dob, sex: m.sex, phone: m.phone }, today, memberId)
    .filter((x) => !state.duplicateReviews?.[pairId(memberId, x.member.id)])
    .filter((x) => x.member.principalId !== m.principalId || !x.reasons.some((r) => r.startsWith('Same name but')));
}

export const confidence = (score: number) => (score >= 0.8 ? 'Likely' : 'Possible');
