# Contributing to BimaStack

Thank you for helping. A few ground rules keep the project safe and easy to review.

## Never commit real data

BimaStack handles medical insurance. Use only synthetic data in code, tests, screenshots and issues. No real names, member numbers, phone numbers, ID numbers, diagnoses or claim amounts tied to a real person. If you need more test data, extend `web/src/domain/synthetic.ts`.

## Before you open a pull request

From `web/`:

```bash
npm run typecheck
npm test
npm run build
```

All three must pass. The screen smoke test opens every page as every role, so a crash anywhere will show up there.

## Where things go

- **Rules belong in `src/domain`.** A business rule (who may reverse what, how a renewal is priced, when a claim is flagged) is a pure function or a command in `domain/`, with a test in `domain/__tests__`. Screens call commands; they never change state directly.
- **Every change is an event.** Commands return ledger events with a reason. Do not add a way to edit state that skips the ledger.
- **Screens use the design system.** Import components from `src/ui`. Do not edit `src/ui` by hand; it is regenerated from `design-system/` by `npm run design-system`. Put app-only styles in `src/app.css` using the design tokens.
- **Plain language.** Labels and messages should say what happens in everyday words, as the brand book describes.

## Commit messages

Short and in the present tense: `Add waiting-period rule for optical`. Reference the rule id (for example `R-04` or `ST-02`) when a change touches one.

## Reporting a security issue

Please do not open a public issue for a security problem. Contact the maintainers privately through the repository's security advisory page.
