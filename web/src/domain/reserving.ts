// Claims development and chain-ladder IBNR (AN-05).
//
// Claims are grouped by when the treatment happened (the origin period) and by how long after that period the
// claim reached us (the development period). Periods are 30 days counted back from the valuation moment, so
// every origin has a whole number of periods behind it and none is part-way through. The age-to-age factors
// say how much a period's reported claims grew in the next 30 days, on average across earlier periods; chaining
// them gives each period's factor to ultimate, and IBNR is what that adds to what has been reported so far.
// Large claims are reserved at their own value and not developed: one big bill in a young period would
// otherwise be multiplied by that period's factor. Plain arithmetic, no libraries.
import type { State } from './ledger';
import type { Claim } from './types';
import { LARGE_CLAIM } from './fraud';

const DAY = 86_400_000;
export const PERIOD_DAYS = 30;
const PERIOD = PERIOD_DAYS * DAY;
/** A year of origin periods. */
export const ORIGINS = 12;
/** Development columns. Claims must arrive within the 90-day submission window, so six periods is ample. */
export const DEV_PERIODS = 6;
/** Below this many claims the factors are noise, and IBNR falls back to a flat share of paid claims. */
export const MIN_CLAIMS = 200;
/** The fallback: IBNR as a share of paid claims. */
export const FLAT_IBNR = 0.08;

/** What a claim is worth to the reserve: the decided amount, a tariff-capped estimate while open, nothing if declined. */
export function claimValue(c: Claim): number {
  if (c.status === 'declined') return 0;
  if (c.status === 'approved' || c.status === 'partial' || c.status === 'paid') return c.approved ?? 0;
  return Math.min(c.billed, c.tariff);
}

/** 0 for treatment in the last 30 days, 1 for the 30 before that, and so on. */
export function originIndex(serviceDate: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(serviceDate)) / PERIOD));
}

/** Large claims sit outside the triangle and are carried at their own value. */
export const isLarge = (value: number) => value >= LARGE_CLAIM;

/** Periods after its origin period ended that a claim arrived: 0 if it arrived before the period closed. */
export function devIndex(c: Pick<Claim, 'serviceDate' | 'submittedAt'>, now: number): number {
  const end = now - originIndex(c.serviceDate, now) * PERIOD;
  return Math.max(0, Math.ceil((Date.parse(c.submittedAt) - end) / PERIOD));
}

export interface DevelopmentRow {
  /** Origin index: 0 is the latest 30 days. */
  index: number;
  start: number; end: number; label: string;
  claims: number;
  /** Cumulative reported value of everyday claims at the end of each development period; null where that moment is still to come. */
  cumulative: (number | null)[];
  /** Large claims reported in this period, carried at their own value. */
  large: number;
  /** Everything reported so far: everyday claims plus large ones. */
  reported: number;
  /** Factor from what is reported now to the ultimate cost. */
  toUltimate: number;
  ultimate: number;
  ibnr: number;
}

export interface Triangle {
  rows: DevelopmentRow[];        // oldest first, as triangles are read
  /** Age-to-age factors: factors[d] takes development period d to d + 1. */
  factors: number[];
  /** Factor to ultimate from development period d. */
  toUltimate: number[];
  claims: number; large: number; reported: number; ibnr: number; ultimate: number;
}

const label = (ms: number) => new Date(ms).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' });

/** Builds the triangle and the chain-ladder estimate from a list of claims. Pure: same claims, same answer. */
export function chainLadder(claims: Claim[], now: number): Triangle {
  const inc = Array.from({ length: ORIGINS }, () => new Array<number>(DEV_PERIODS).fill(0));
  const counts = new Array<number>(ORIGINS).fill(0);
  const large = new Array<number>(ORIGINS).fill(0);
  for (const c of claims) {
    const i = originIndex(c.serviceDate, now);
    if (i >= ORIGINS || Date.parse(c.submittedAt) > now) continue;
    const v = claimValue(c);
    if (isLarge(v)) large[i] += v;
    else inc[i][Math.min(DEV_PERIODS - 1, devIndex(c, now))] += v;
    counts[i]++;
  }
  // Cumulative, observable only up to the valuation moment: origin i has seen development periods 0..i.
  const cum = inc.map((row, i) => {
    let run = 0;
    return row.map((v, d) => { run += v; return d <= i ? run : null; });
  });
  // Volume-weighted age-to-age factors over the origins that have seen both periods.
  const factors: number[] = [];
  for (let d = 0; d < DEV_PERIODS - 1; d++) {
    let num = 0, den = 0;
    for (let i = d + 1; i < ORIGINS; i++) { num += cum[i][d + 1]!; den += cum[i][d]!; }
    factors.push(den > 0 ? num / den : 1);
  }
  const toUltimate = new Array<number>(DEV_PERIODS).fill(1);
  for (let d = DEV_PERIODS - 2; d >= 0; d--) toUltimate[d] = toUltimate[d + 1] * factors[d];

  const rows: DevelopmentRow[] = [];
  for (let i = ORIGINS - 1; i >= 0; i--) {
    const d = Math.min(i, DEV_PERIODS - 1);
    const everyday = cum[i][d] ?? 0;
    const ibnr = Math.round(everyday * (toUltimate[d] - 1));
    const end = now - i * PERIOD, start = end - PERIOD;
    rows.push({ index: i, start, end, label: `${label(start + DAY)} – ${label(end)}`, claims: counts[i], cumulative: cum[i], large: large[i], reported: everyday + large[i], toUltimate: toUltimate[d], ibnr, ultimate: everyday + large[i] + ibnr });
  }
  const sum = (k: 'claims' | 'large' | 'reported' | 'ibnr' | 'ultimate') => rows.reduce((a, r) => a + r[k], 0);
  return { rows, factors, toUltimate, claims: sum('claims'), large: sum('large'), reported: sum('reported'), ibnr: sum('ibnr'), ultimate: sum('ultimate') };
}

export interface Development extends Triangle {
  /** 'chain-ladder' when there are enough claims to trust the factors; 'flat' otherwise. */
  method: 'chain-ladder' | 'flat';
}

const cache = new WeakMap<object, { now: number; dev: Development }>();

/** The book's triangle at a moment. Cached per claims list and moment, since every scheme's experience asks for it. */
export function development(state: State, now: number): Development {
  const hit = cache.get(state.claims);
  if (hit && hit.now === now) return hit.dev;
  const t = chainLadder(Object.values(state.claims), now);
  const dev: Development = { ...t, method: t.claims >= MIN_CLAIMS ? 'chain-ladder' : 'flat' };
  cache.set(state.claims, { now, dev });
  return dev;
}

/**
 * IBNR for one scheme's claims, using the book's factors: a scheme is too small for a triangle of its own.
 * Summed over every scheme's claims, this is the book's chain-ladder IBNR.
 */
export function ibnrFor(claims: Claim[], dev: Development, now: number, paid: number): number {
  if (dev.method === 'flat') return Math.round(paid * FLAT_IBNR);
  let ibnr = 0;
  for (const c of claims) {
    const i = originIndex(c.serviceDate, now);
    const v = claimValue(c);
    if (i >= ORIGINS || isLarge(v) || Date.parse(c.submittedAt) > now) continue;
    ibnr += v * (dev.toUltimate[Math.min(i, DEV_PERIODS - 1)] - 1);
  }
  return Math.round(ibnr);
}
