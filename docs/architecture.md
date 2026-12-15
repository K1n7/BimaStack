# Architecture

BimaStack's web app is a single-page React app with no server. Everything runs in the browser so that anyone can try it, and so that the business rules can be read and tested on their own.

## Layers

```
pages/ and components/   React screens. Read state, call commands. No rules here.
app/                     Session (who is signed in), navigation, the shell, scoping for client and partner roles.
domain/                  Plain TypeScript. Types, rating, failsafe, fraud, permissions, commands, analytics, reserving, census import, natural-language search, underwriting guide and declaration reading, duplicate members, billing documents, ledger, store.
lib/                     Browser helpers: formatting, hooks, the spreadsheet reader (CSV and .xlsx, no libraries), the PDF writer for notes and receipts (no libraries), the PDF reader for proposal forms (Mozilla's PDF.js, loaded only when a PDF is opened) and the on-device AI assistant.
ui/                      The BimaStack design system, copied from ../design-system at build time.
```

On-device AI (`lib/assist.ts`) uses the browser's built-in model where there is one (Chrome's Prompt API on capable desktops), so nothing it reads leaves the device. For a census it sees only column headings and the shape of values. For a medical declaration it sees the text, on the device; each condition it suggests must quote the text word for word and name a condition in the underwriting guide, or it is dropped. The guide in force is versioned data in the ledger (`state.guide`), seeded from the demo guide in `domain/underwriting.ts` and changed only by one manager proposing and a second approving. Its answers are validated in `domain/` before use, every suggestion is logged with what a person did with it, it decides nothing, and every feature that uses it works fully without it. Natural-language search (`domain/nl-search.ts`) reads most questions with rules built from the book's own names, and asks the assistant only for the rest; either way the person sees the filters and can remove any of them.

The `domain` folder has no React imports, so it could move behind an API later without changes.

## Data flow

1. A screen calls `run((state, actor, now) => someCommand(state, actor, ..., now), 'Message')`.
2. The command checks permissions and business rules. If a rule stops it, it throws a `RuleError` with a plain-language message, which the screen shows as a toast.
3. Otherwise the command returns one or more ledger events. Each event carries the actor, the time, a summary, the records it puts, and the field-level changes.
4. The store appends the events, saves the log to local storage and rebuilds the projection the screens read.

A sweep runs every 15 seconds to close failsafe windows that have ended and to expire reversal requests that nobody decided within 48 hours. These are also ledger events, recorded as the system.

## Synthetic data

`domain/synthetic.ts` builds a seeded book on first load: 40 schemes across SME and micro segments with about 1,100 members, nearly 1,000 claims, receipts, 4 intermediaries, 8 providers and a history of endorsements and reversals. The seed is fixed, so every fresh start looks the same. The generator is tuned so the portfolio loss ratio sits in a realistic range.

## Testing

- `domain/__tests__/domain.test.ts` covers the rules: rating, census checks, failsafe windows, segregation of duties, fraud scoring, reversal impact and the point-in-time replay.
- `__tests__/screens.test.tsx` opens every screen as every persona in a simulated browser and fails on any crash or React warning.

## Moving to a real backend

The natural path is to keep `domain/` as the rule engine on a server, store the event log in a database table, and have the browser call an API that runs commands. The screens already treat the store as the only source of truth, so the change is mostly in `app/ledger.tsx` and `domain/store.ts`.
