import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Pages a list 15 rows at a time and gives the brand Pagination its numbers. */
export function usePager<T>(rows: T[], size = 15) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(page, pages - 1);
  const slice = useMemo(() => rows.slice(p * size, p * size + size), [rows, p, size]);
  return {
    rows: slice,
    from: rows.length ? p * size + 1 : 0,
    to: Math.min(rows.length, p * size + size),
    total: rows.length,
    onPrev: p > 0 ? () => setPage(p - 1) : undefined,
    onNext: p < pages - 1 ? () => setPage(p + 1) : undefined,
    reset: () => setPage(0),
  };
}

/** A string kept in the address, so a filtered view can be linked and survives a reload. */
export function useParam(name: string, fallback = ''): [string, (v: string) => void] {
  const [sp, setSp] = useSearchParams();
  const value = sp.get(name) ?? fallback;
  return [value, (v: string) => { const n = new URLSearchParams(sp); if (v && v !== fallback) n.set(name, v); else n.delete(name); setSp(n, { replace: true }); }];
}

export const matches = (q: string, ...fields: (string | undefined)[]) => {
  const t = q.trim().toLowerCase();
  return !t || fields.some((f) => f?.toLowerCase().includes(t));
};
