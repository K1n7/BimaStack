import { useState } from 'react';
import { Button, Callout, PageHeader, Panel, TextArea, TextField } from '../ui';
import { useLedger, useSession } from '../app/ledger';
import { requestConfig } from '../domain/commands';
import { WINDOW_LABEL } from '../domain/failsafe';
import type { FailsafeKind } from '../domain/types';
import { date } from '../lib/format';

export function FailsafeSettings() {
  const s = useLedger();
  const { run } = useSession();
  const [w, setW] = useState(s.config.windows);
  const [why, setWhy] = useState('');
  const keys = Object.keys(s.config.windows) as FailsafeKind[];
  const changed = keys.some((k) => w[k] !== s.config.windows[k]);
  return (
    <div className="page page--narrow">
      <PageHeader title="Failsafe windows" description={`Version ${s.config.version}, in force since ${date(s.config.effectiveFrom)}. A change applies to new records only and needs a second manager.`} />
      {s.pendingConfig ? <Callout tone="warning" title={`A change from ${s.pendingConfig.requestedBy} is waiting`} action={{ label: 'Open approvals', onClick: () => { location.hash = '#/approvals'; } }}>{s.pendingConfig.reason}</Callout> : null}
      <Panel title="Hours in each window" description="While a record is in its window, the person who made it, or management, can correct or reverse it without approval.">
        <table className="simple-table"><tbody>
          {keys.map((k) => (
            <tr key={k}><td>{WINDOW_LABEL[k]}</td><td className="r"><TextField aria-label={WINDOW_LABEL[k]} type="number" width="short" suffix="hours" min={1} max={72} value={w[k]} disabled={!!s.pendingConfig} onChange={(e) => setW({ ...w, [k]: Number(e.target.value) || 0 })} /></td></tr>
          ))}
        </tbody></table>
      </Panel>
      <Panel>
        <TextArea label="Why change them" rows={3} value={why} onChange={(e) => setWhy(e.target.value)} disabled={!!s.pendingConfig} />
        <div className="row row--end" style={{ marginTop: 'var(--space-4)' }}>
          <Button variant="ghost" disabled={!changed} onClick={() => setW(s.config.windows)}>Reset</Button>
          <Button disabled={!changed || !why.trim() || !!s.pendingConfig} onClick={() => { if (run((st, a, t) => requestConfig(st, a, w, why, t), 'Sent to a second manager')) setWhy(''); }}>Propose change</Button>
        </div>
      </Panel>
    </div>
  );
}
