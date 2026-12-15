// @vitest-environment jsdom
// Smoke test: every screen renders for every persona without throwing, and the list pages open their first record.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { PERSONAS } from '../domain/permissions';
import { allowed } from '../app/nav';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ROUTES = ['/home', '/search?q=ke', '/quotes', '/quotes/new', '/policies', '/members', '/members/duplicates', '/members/duplicates?view=decided', '/settings/ai', '/settings/ai?view=log', '/settings/guide', '/settings/guide?view=history', '/settings/ai?view=reviews', '/endorsements', '/pricing', '/pricing?view=endorsements', '/pricing?view=waiting', '/renewals', '/reversals', '/reversals/new', '/approvals', '/portfolio', '/fraud', '/claims', '/eligibility', '/receipts', '/notes', '/commission', '/settings/failsafe', '/audit', '/audit/point-in-time', '/my-scheme', '/my-scheme/members', '/my-scheme/requests', '/my-scheme/invoices', '/my-cover', '/my-cover/claims', '/provider/submit', '/provider/claims', '/book'];
const LISTS = ['/policies', '/quotes', '/claims', '/renewals', '/fraud', '/book'];

let root: Root | undefined;
let host: HTMLDivElement;
const errors: string[] = [];

beforeAll(() => {
  vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { errors.push(a.map(String).join(' ').slice(0, 300)); });
  host = document.createElement('div');
  document.body.appendChild(host);
});
afterAll(() => { act(() => root?.unmount()); vi.restoreAllMocks(); });

async function go(path: string) {
  await act(async () => { window.location.hash = '#' + path; await new Promise((r) => setTimeout(r, 0)); });
}

describe('screens', () => {
  for (const p of PERSONAS) {
    it(`renders every allowed screen for ${p.name}`, async () => {
      localStorage.setItem('bimastack.persona', p.id);
      if (root) act(() => root!.unmount());
      root = createRoot(host);
      await act(async () => { root!.render(<App />); });
      for (const r of ROUTES) {
        if (!allowed(p.role, r.split('?')[0])) continue;
        errors.length = 0;
        await go(r);
        expect(host.textContent ?? '', `${p.id} ${r}`).not.toMatch(/Unexpected Application Error|Something went wrong/);
        if (LISTS.includes(r)) {
          const row = host.querySelector('tbody tr') as HTMLElement | null;
          if (row) {
            await act(async () => { row.click(); });
            for (const tab of Array.from(document.querySelectorAll<HTMLElement>('[role=tab]'))) await act(async () => { tab.click(); });
          }
        }
        expect(errors, `${p.id} ${r}`).toEqual([]);
      }
    });
  }
});
