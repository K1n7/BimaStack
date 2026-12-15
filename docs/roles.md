# Roles and access

BimaStack has nine kinds of user in three tiers. Access is checked twice: the menu shows only the screens a role may use, and each command checks the role again before it records anything.

Actions are defined in `web/src/domain/permissions.ts`; screens in `web/src/app/nav.ts`.

## Staff

**Underwriter.** Creates quotes from a census, binds cover, adds and removes members, moves members between categories, prices renewals, corrects records inside a failsafe window, and requests reversals. May give a discount of up to 10% without approval; more goes to management. Decides the terms for conditions declared on a proposal form or when a member joins: the underwriting guide proposes terms, the underwriter chooses. Decides whether possible duplicate members are the same person.

**Claims officer.** Checks eligibility and decides claims: approve, partly approve, refer or decline. Can decide claims up to KES 200,000; larger ones go to management. Sees each claim's fraud score and the rules it triggered, including claims for a condition a member's terms exclude. Decides whether possible duplicate members are the same person.

**Finance officer.** Matches receipts to debit notes, issues refunds (above KES 50,000 needs approval) and reviews commission. May request a reversal.

**Management.** Approves reversals, discounts above mandate, large refunds and large claims. Proposes and approves changes to failsafe windows and to the underwriting guide (two managers are needed for each). Sees the portfolio, the renewal pipeline and the audit log. Sees every on-device AI suggestion and what was done with it, and answers requests from members and clients for a person to review a decision.

**Auditor.** Read only. Sees the audit log with filters and CSV export, the reversal log, the register at any point in time, policies, the portfolio and the AI log.

## Clients

**Scheme administrator (HR).** Sees one employer's scheme: benefits, members and invoices. Can request a new member; an underwriter makes the change. Can ask for a person to review the terms on a member's cover.

**Member.** Sees their own cover, any terms for declared conditions, benefit balances, waiting periods, family and claims. Can ask for a person to review a claim decision or the terms on their cover.

## Partners

**Provider.** One hospital or clinic. Verifies a member by member number, submits claims against agreed tariffs, and tracks its own claims. Sees nothing else.

**Intermediary.** One agency. Quotes at book rates (any discount needs an underwriter), and sees only its own schemes, renewals and commission.

## Segregation of duties

- No one approves their own reversal request.
- Failsafe window and underwriting guide changes need two different managers. Terms already set keep the guide version they were set under.
- Intermediaries have no discount mandate.
- Claims above the officer's authority go to management.
- On-device AI suggests; it decides nothing. A person decides every term, claim and duplicate, and each AI suggestion is logged with what was done with it.
