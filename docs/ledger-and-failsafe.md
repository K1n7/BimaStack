# The ledger and failsafe windows

## Why a ledger

Insurance records get corrected. A member is added to the wrong category, a scheme is bound with the wrong start date, a premium is keyed twice. In many systems the fix overwrites the record and the mistake disappears. In BimaStack nothing is overwritten. Every change is an event, and the current register is what you get by replaying the events in order.

That gives three things:

- **A full audit log.** Who did what, when, why, and which fields changed. The auditor can filter and export it.
- **Point in time.** Replaying the log up to any moment shows the register as it stood then. The auditor's Point in time screen compares that with today.
- **Honest reversals.** A reversal is a new event that undoes an earlier one, with its own reason and approver. The original stays visible.

## Failsafe windows

Most mistakes are noticed within hours. So each kind of change opens a short window in which the person who made it can fix it themselves:

| Change | Window |
| --- | --- |
| Scheme bound, plan change, renewal, intermediary attribution | 12 hours |
| Member added or deleted, category move, premium adjustment | 6 hours |

Inside the window, the originator or a manager may correct or reverse the change, as long as nothing has happened that depends on it: no claim, receipt or refund attached. Cover is live from the moment of binding; the window only decides who may undo the record, never whether it is on cover.

After the window, or once money or a claim is attached, undoing a change needs a **reversal request**:

- Anyone with the right may ask, with a reason. The request shows its impact: members, premium, claims and commission it would touch.
- A manager decides. The person who asked can never approve their own request.
- A request nobody decides within 48 hours expires, and the record keeps its status.
- Management sees each underwriter's reversal rate (rule R-23), so a pattern of reversals is visible.

Changing the window lengths themselves needs one manager to propose and a second manager to approve.

The windows are set in `web/src/domain/failsafe.ts`.
