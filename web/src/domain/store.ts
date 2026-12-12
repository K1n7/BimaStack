// The ledger store: holds the event log, persists it in the browser, and rebuilds the projection.
import { apply, replay, type LedgerEvent, type State } from './ledger';
import { seed } from './synthetic';
import { sweep, type NewEvent, RuleError } from './commands';
import { format } from './ids';

// v2: claims now arrive with realistic reporting delays, so a demo saved on v1 starts afresh.
const KEY = 'bimastack.ledger.v2';
const RETIRED_KEYS = ['bimastack.ledger.v1'];

interface Saved { seed: number; anchor: number; events: LedgerEvent[] }

/** localStorage, or null where the browser blocks it (a sandboxed frame, private mode). */
export function browserStorage(): Storage | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

export class LedgerStore {
  private seedValue: number;
  private anchor: number;
  private genesis!: State;
  private history: LedgerEvent[] = [];
  events: LedgerEvent[] = [];
  state!: State;
  private listeners = new Set<() => void>();
  private storage: Storage | null;

  constructor(opts: { storage?: Storage | null; seed?: number; anchor?: number } = {}) {
    this.storage = opts.storage === undefined ? browserStorage() : opts.storage;
    try { for (const k of RETIRED_KEYS) this.storage?.removeItem(k); } catch { /* blocked storage: nothing to clear */ }
    let saved: Saved | null = null;
    try { saved = this.storage ? JSON.parse(this.storage.getItem(KEY) ?? 'null') : null; } catch { saved = null; }
    this.seedValue = saved?.seed ?? opts.seed ?? 20261210;
    this.anchor = saved?.anchor ?? opts.anchor ?? Date.now();
    this.build(saved?.events ?? []);
  }

  private build(events: LedgerEvent[]) {
    const s = seed(this.seedValue, this.anchor);
    this.genesis = s.genesis;
    this.history = s.history;
    this.events = events;
    this.state = replay(this.genesis, events);
  }

  /** The audit log: seeded history, then everything done since. */
  get log(): LedgerEvent[] { return [...this.history, ...this.events]; }
  get seededAt() { return this.anchor; }

  stateAt(ms: number): State { return replay(this.genesis, this.events, ms); }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getSnapshot = () => this.state;

  /** Runs a command; returns its error message, or null when the events were appended. */
  run(command: (state: State, now: number) => NewEvent[]): { error: string | null; events: LedgerEvent[] } {
    const now = Date.now();
    let produced: NewEvent[];
    try { produced = command(this.state, now); } catch (e) {
      if (e instanceof RuleError) return { error: e.message, events: [] };
      console.error(e);
      return { error: 'Something went wrong. Nothing was saved.', events: [] };
    }
    const appended = this.append(produced, now);
    return { error: null, events: appended };
  }

  private append(produced: NewEvent[], now: number): LedgerEvent[] {
    if (!produced.length) return [];
    const out: LedgerEvent[] = [];
    let state = this.state;
    let seq = this.history.length + this.events.length;
    for (const p of produced) {
      seq++;
      const at = p.at ?? new Date(now).toISOString();
      const e: LedgerEvent = { ...p, at, seq, id: format('event', seq, at) };
      state = apply(state, e);
      out.push(e);
    }
    this.events = [...this.events, ...out];
    this.state = state;
    this.persist();
    this.listeners.forEach((fn) => fn());
    return out;
  }

  /** Promotes records whose windows have ended and expires undecided reversals. */
  tick(now = Date.now()) {
    const due = sweep(this.state, now);
    if (due.length) this.append(due, now);
  }

  reset() {
    this.anchor = Date.now();
    this.build([]);
    this.persist();
    this.listeners.forEach((fn) => fn());
  }

  private persist() {
    try { this.storage?.setItem(KEY, JSON.stringify({ seed: this.seedValue, anchor: this.anchor, events: this.events } satisfies Saved)); } catch { /* storage full or blocked: keep working in memory */ }
  }
}
