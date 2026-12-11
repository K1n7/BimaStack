# BimaStack

![BimaStack: data-driven policy administration](.github/assets/bimastack-github-readme-header-1600x400.png)

Open-source policy administration for SME and micro medical insurance schemes in Kenya.

BimaStack covers the full life of a group medical scheme: quoting from a staff census, binding cover, adding and removing members, renewals priced on the scheme's own claims experience, claims with automatic fraud checks, premium receipts, commission, and an audit log that can rebuild the register as it stood at any moment.

> **All data in this repository is synthetic.** Every scheme, member, hospital, intermediary and person is made up and generated in the browser. Nothing here is a real policy or a real person. Do not load real member data into the demo.

## Run it

You need Node.js 22 or newer.

```bash
cd web
npm install
npm run dev
```

Then open the address Vite prints. The app runs entirely in your browser; there is no server or database to set up. Your changes are kept in the browser's local storage, and **Reset demo data** in the banner at the top starts again.

Other commands, all from `web/`:

| Command | What it does |
| --- | --- |
| `npm test` | Runs the rule tests and a smoke test that opens every screen as every role |
| `npm run build` | Type-checks and builds a static site into `web/dist` |
| `npm run preview` | Serves the built site locally |
| `npm run typecheck` | Type-checks only |

The built site uses relative paths and hash routing, so `web/dist` can be hosted from any folder or static host, including GitHub Pages.

## Who uses it

Switch between people with the account menu at the top right. Each person sees only their own menu and records.

| Role | Tier | What they do |
| --- | --- | --- |
| Underwriter | Staff | Quotes, binds and changes schemes; prices renewals; requests reversals |
| Claims officer | Staff | Checks eligibility and decides claims up to KES 200,000 |
| Finance officer | Staff | Matches receipts to invoices, refunds and commission |
| Management | Staff | Approves reversals, discounts above mandate and large claims; sets failsafe windows |
| Auditor | Staff | Reads the audit log and the register at any point in time; changes nothing |
| Scheme administrator (HR) | Client | Sees one employer's members and invoices; requests new members |
| Member | Client | Sees their own cover, balances, waiting periods and claims |
| Provider | Partner | Verifies members and submits claims for one hospital |
| Intermediary | Partner | Quotes at book rates and sees only their own book and commission |

See [docs/roles.md](docs/roles.md) for what each role can and cannot do.

## How it works

- **Event-sourced ledger.** Every change is an event with who, when, why and what changed. The screens read a projection rebuilt from those events, so history is never overwritten. See [docs/architecture.md](docs/architecture.md).
- **Failsafe windows.** A newly bound scheme, a member added or deleted, a category move and similar changes each open a short window (12 or 6 hours) in which the person who made them can correct or reverse them, as long as no money or claim is attached. After that, a reversal needs a manager who is not the person asking. See [docs/ledger-and-failsafe.md](docs/ledger-and-failsafe.md).
- **Fraud and eligibility rules.** Each claim is scored against named rules (duplicates, waiting periods, limits, tariff, visit frequency and more) the moment it arrives.
- **Experience rating.** Renewals blend the scheme's own loss ratio with the book rate using a credibility weight, and any change to the suggested loading needs a written reason.

## Project layout

```
design-system/      The BimaStack brand components and tokens (built from the brand book)
docs/               Architecture, ledger and role notes
web/
  scripts/          Copies the design system into the app
  public/           Logos and icons
  src/
    domain/         Business rules, ledger, synthetic data and their tests. No React here.
    app/            Session, navigation and the app shell
    components/     Shared screen pieces (member cover, actions, chips)
    pages/          One file per area; portals/ holds the client and partner screens
    ui/             Generated copy of the design system. Do not edit by hand.
```

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. If you use an AI coding assistant, point it at [AGENTS.md](AGENTS.md).

## Licence

[MIT](LICENSE). Copyright (c) 2026 The BimaStack contributors.
