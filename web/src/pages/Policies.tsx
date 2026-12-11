import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataTable, FilterTabs, PageHeader, Pagination, Panel, SearchField, SelectField } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { displayStatus, schemeExperience } from '../domain/analytics';
import { SchemeChip, planNames } from '../components/common';
import { date, kes, pct } from '../lib/format';
import { matches, useParam, usePager } from '../lib/hooks';
import type { LifecycleStatus, Scheme } from '../domain/types';

const GROUPS: Record<string, LifecycleStatus[]> = {
  all: [], live: ['live', 'renewal'], failsafe: ['failsafe'], renewal: ['renewal'], reversal: ['reversal'], off: ['suspended', 'lapsed', 'cancelled', 'expired', 'reversed'],
};

export function PoliciesPage() {
  const s = useLedger();
  const now = useNow();
  const nav = useNavigate();
  const { persona } = useSession();
  const [tab, setTab] = useParam('status', 'all');
  const [q, setQ] = useParam('q');
  const [seg, setSeg] = useParam('segment', 'any');
  const mine = (x: Scheme) => persona.role !== 'intermediary' || x.intermediaryId === persona.scope;
  const base = Object.values(s.schemes).filter(mine);
  const count = (g: string) => base.filter((x) => !GROUPS[g].length || GROUPS[g].includes(displayStatus(x, now))).length;
  const rows = useMemo(() => base
    .filter((x) => !GROUPS[tab].length || GROUPS[tab].includes(displayStatus(x, now)))
    .filter((x) => seg === 'any' || x.segment === seg)
    .filter((x) => matches(q, x.name, x.id, x.industry, x.county, s.intermediaries[x.intermediaryId].name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((x) => ({ ...x, exp: schemeExperience(s, x.id, now) })), [base, tab, seg, q, s, now]);
  const pager = usePager(rows);
  return (
    <div className="page">
      <PageHeader title="Policies" description="Every group scheme on the book. Open one to change members, renew or reverse."
        tabs={<FilterTabs value={tab} onChange={(v) => { setTab(v); pager.reset(); }} items={[
          { id: 'all', label: 'All', count: count('all') }, { id: 'live', label: 'On cover', count: count('live') }, { id: 'failsafe', label: 'In failsafe', count: count('failsafe') },
          { id: 'renewal', label: 'Renewal due', count: count('renewal') }, { id: 'reversal', label: 'Reversal pending', count: count('reversal') }, { id: 'off', label: 'Off cover', count: count('off') },
        ]} />} />
      <div className="toolbar">
        <SearchField placeholder="Search by name, policy number, industry or intermediary" value={q} onChange={(e) => { setQ(e.target.value); pager.reset(); }} />
        <div className="toolbar__end"><SelectField aria-label="Segment" width="short" value={seg} onChange={(e) => { setSeg(e.target.value); pager.reset(); }} options={[{ value: 'any', label: 'All segments' }, 'SME', 'Micro']} /></div>
      </div>
      <Panel flush>
        <DataTable rows={pager.rows} onRowClick={(r) => nav(`/policies/${r.id}`)} rowLabel={(r) => r.name} empty="No policies match."
          columns={[
            { key: 'name', header: 'Scheme', render: (r) => <div className="cell-title"><strong>{r.name}</strong><span className="mono">{r.id}</span></div> },
            { key: 'st', header: 'Status', render: (r) => <SchemeChip scheme={r} now={now} size="sm" /> },
            { key: 'plan', header: 'Plans', render: (r) => planNames(r), muted: true },
            { key: 'lives', header: 'Lives', align: 'right', render: (r) => r.exp.lives },
            { key: 'prem', header: 'Premium', align: 'right', render: (r) => <span className="num">{kes(r.exp.billed)}</span> },
            { key: 'lr', header: 'Loss ratio', align: 'right', render: (r) => <span className={`num ${r.exp.lossRatio > 0.85 ? 'lr-high' : r.exp.lossRatio > 0.65 ? 'lr-mid' : ''}`}>{r.exp.earned ? pct(r.exp.lossRatio) : '—'}</span> },
            { key: 'int', header: 'Intermediary', render: (r) => s.intermediaries[r.intermediaryId].name, muted: true, truncate: true },
            { key: 'end', header: 'Period ends', render: (r) => date(r.endDate), muted: true },
          ]}
          footer={<Pagination from={pager.from} to={pager.to} total={pager.total} noun="policies" onPrev={pager.onPrev} onNext={pager.onNext} />} />
      </Panel>
    </div>
  );
}
