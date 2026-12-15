// React bindings for the ledger: the store, the signed-in persona, the theme and toasts.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { LedgerStore, browserStorage } from '../domain/store';
import type { State } from '../domain/ledger';
import type { NewEvent } from '../domain/commands';
import type { Actor } from '../domain/types';
import { PERSONAS, type Persona } from '../domain/permissions';
import { Toast, ToastRegion } from '../ui';

/** Small preferences (persona, theme). Fails quietly where storage is blocked. */
const pref = {
  get: (k: string): string | null => { try { return browserStorage()?.getItem(k) ?? null; } catch { return null; } },
  set: (k: string, v: string) => { try { browserStorage()?.setItem(k, v); } catch { /* blocked: keep it for this visit only */ } },
};

export const store = new LedgerStore();

export function useLedger(): State {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

/** The current time, refreshed on an interval so countdowns and promotions move. */
export function useNow(every = 30_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}

interface ToastItem { id: number; tone: 'success' | 'info' | 'warning' | 'danger'; title: string; body?: string }
interface Session {
  persona: Persona;
  actor: Actor;
  setPersona: (id: string) => void;
  theme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark') => void;
  toast: (t: Omit<ToastItem, 'id'>) => void;
  /** Runs a command as the current persona. Shows the rule that stopped it, or a success toast. Returns true on success. */
  run: (cmd: (state: State, actor: Actor, now: number) => NewEvent[], success?: string, opts?: { quiet?: boolean }) => boolean;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [personaId, setPersonaId] = useState(() => pref.get('bimastack.persona') ?? 'uw-1');
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => (pref.get('bimastack.theme') as 'light' | 'dark' | null) ?? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const persona = PERSONAS.find((p) => p.id === personaId) ?? PERSONAS[0];
  const actor = useMemo<Actor>(() => ({ name: persona.name, role: persona.role }), [persona]);

  useEffect(() => { document.documentElement.dataset.theme = theme; pref.set('bimastack.theme', theme); }, [theme]);
  useEffect(() => {
    store.tick();
    const t = setInterval(() => store.tick(), 15_000);
    return () => clearInterval(t);
  }, []);

  const toast = useCallback((t: Omit<ToastItem, 'id'>) => setToasts((x) => [...x.slice(-3), { ...t, id: Date.now() + Math.random() }]), []);
  const run = useCallback<Session['run']>((cmd, success, opts) => {
    const r = store.run((state, now) => cmd(state, actor, now));
    if (r.error) { toast({ tone: 'danger', title: 'Not saved', body: r.error }); return false; }
    if (!opts?.quiet) toast({ tone: 'success', title: success ?? 'Saved', body: r.events[0]?.summary });
    return true;
  }, [actor, toast]);

  const value: Session = {
    persona, actor, theme, toast, run,
    setPersona: (id) => { pref.set('bimastack.persona', id); setPersonaId(id); },
    setTheme: setThemeState,
  };
  return (
    <Ctx.Provider value={value}>
      {children}
      <ToastRegion>
        {toasts.map((t) => (
          <Toast key={t.id} tone={t.tone} title={t.title} onDismiss={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>{t.body}</Toast>
        ))}
      </ToastRegion>
    </Ctx.Provider>
  );
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}
