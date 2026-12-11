// Formatting for money, dates and time left. East Africa Time, en-KE conventions.
const TZ = 'Africa/Nairobi';

export const kes = (n: number) => `KES ${Math.round(n).toLocaleString('en-KE')}`;
export const signedKes = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}KES ${Math.abs(Math.round(n)).toLocaleString('en-KE')}`;
export function kesShort(n: number) {
  const a = Math.abs(n);
  if (a >= 1e6) return `KES ${(n / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
  if (a >= 1e3) return `KES ${Math.round(n / 1e3)}K`;
  return kes(n);
}
export const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;
export const num = (n: number) => n.toLocaleString('en-KE');

export function date(iso?: string) {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ });
}
export function dateTime(iso?: string) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
}
export function time(iso: string) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
}
export function ago(iso: string, now: number) {
  const m = Math.round((now - Date.parse(iso)) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
export function left(iso: string, now: number) {
  const m = Math.max(0, Math.round((Date.parse(iso) - now) / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h ${String(m % 60).padStart(2, '0')} min` : `${Math.round(h / 24)} days`;
}
export const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
