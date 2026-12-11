# Notes for AI coding assistants

This file tells an assistant how to work in this repository.

- The app lives in `web/`. Run `npm run typecheck && npm test && npm run build` there before you call a change done.
- Business rules are in `web/src/domain`. They are plain TypeScript with no React. Add or change a rule there, with a test, before touching a screen.
- State changes only through commands in `domain/commands.ts`, which return ledger events. Screens call them through `useSession().run(...)`. Never mutate `store.state`.
- Use components from `web/src/ui` (generated; do not edit). Their props are in `web/src/ui/bundle.esm.d.ts`.
- Role access is in `domain/permissions.ts` (actions) and `app/nav.ts` (screens). A new screen needs a route in `App.tsx`, a nav entry for each role that may use it, and an entry in the screen smoke test.
- All data is synthetic. Never add real personal or medical data.
- Times are shown in Africa/Nairobi. Money is Kenyan shillings, whole numbers.
