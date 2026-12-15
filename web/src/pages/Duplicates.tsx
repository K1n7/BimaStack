// DQ-01: possible duplicate members, for underwriting, claims and management to decide. Nothing is merged or
// removed automatically; a person says whether two records are one person, and removes the extra one if so.
import { useMemo, useState } from 'react';
import { Badge, Button, Callout, Dialog, FilterTabs, PageHeader, Panel, TextArea } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { resolveDuplicate } from '../domain/commands';
import { confidence, findDuplicates, type DuplicatePair } from '../domain/duplicates';
import { can } from '../domain/permissions';
import { onCover } from '../domain/analytics';
import type { Member } from '../domain/types';
import { IdLink, RecordChip, relationLabel } from '../components/common';
import { DeleteMemberDialog } from '../components/actions';
import { ago, date } from '../lib/format';
import { useParam } from '../lib/hooks';

const KIND: Record<DuplicatePair['kind'], string> = {
  other_scheme: 'Covered on two schemes at once', same_scheme: 'Entered twice on one scheme', shared_phone: 'One phone number, two families',
};

export function DuplicatesPage() {
  const s = useLedger();
  const now = useNow();
  const { actor, run } = useSession();
  const [tab, setTab] = useParam('view', 'open');
  const today = new Date(now).toISOString().slice(0, 10);
  const pairs = useMemo(() => findDuplicates(s, today), [s, today]);
  const decided = Object.values(s.duplicateReviews).sort((a, b) => b.at.localeCompare(a.at));
  const [deciding, setDeciding] = useState<{ pair: Pick<DuplicatePair, 'a' | 'b'>; outcome: 'not_duplicate' | 'same_person' } | null>(null);
  const [note, setNote] = useState('');
  const [removing, setRemoving] = useState<Member | null>(null);
  const may = can(actor.role, 'duplicate.resolve');
  return (
    <div className="page">
      <PageHeader title="Possible duplicates" description="Members who look like the same person: covered on two schemes at once, or entered twice. Matched on name, date of birth and phone number. A person decides each one; nothing is merged automatically."
        tabs={<FilterTabs value={tab} onChange={setTab} items={[{ id: 'open', label: 'To review', count: pairs.length }, { id: 'decided', label: 'Decided', count: decided.length }]} />} />
      {tab === 'open' ? (
        pairs.length ? pairs.map((p) => (
          <Panel key={p.id} title={KIND[p.kind]} actions={<Badge tone={p.score >= 0.8 ? 'warning' : 'neutral'}>{confidence(p.score)} · {Math.round(p.score * 100)}%</Badge>}>
            <div className="dupe-pair">
              <MemberCard m={s.members[p.a]} />
              <MemberCard m={s.members[p.b]} />
            </div>
            <div className="dupe-why">{p.reasons.map((r) => <Badge key={r} tone="neutral">{r}</Badge>)}</div>
            {may ? (
              <div className="row" style={{ gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                <Button variant="ghost" size="sm" onClick={() => { setDeciding({ pair: p, outcome: 'not_duplicate' }); setNote(''); }}>Different people</Button>
                <Button size="sm" onClick={() => { setDeciding({ pair: p, outcome: 'same_person' }); setNote(''); }}>Same person</Button>
              </div>
            ) : null}
          </Panel>
        )) : <Callout tone="tip" title="Nothing to review">No members on cover look like the same person.</Callout>
      ) : (
        decided.length ? decided.map((d) => {
          const [a, b] = [s.members[d.a], s.members[d.b]];
          const extra = d.outcome === 'same_person' ? [a, b].filter((m) => m && onCover(m)) : [];
          return (
            <Panel key={d.id} title={d.outcome === 'same_person' ? 'Same person' : 'Different people'} description={`${d.by}, ${ago(d.at, now)}${d.note ? `: “${d.note}”` : ''}`}>
              <div className="dupe-pair"><MemberCard m={a} /><MemberCard m={b} /></div>
              {extra.length === 2 && can(actor.role, 'endorse') ? (
                <div className="row" style={{ gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  <span className="hint" style={{ marginRight: 'auto' }}>Both records are still on cover. Remove the one that should not be there; a refund is worked out as for any deletion.</span>
                  {extra.map((m) => <Button key={m.id} size="sm" variant="secondary" onClick={() => setRemoving(m)}>Remove {m.id}</Button>)}
                </div>
              ) : null}
            </Panel>
          );
        }) : <Callout tone="info" title="Nothing decided yet">Decisions on possible duplicates appear here, with who made them and why.</Callout>
      )}

      <Dialog open={!!deciding} onClose={() => setDeciding(null)}
        title={deciding?.outcome === 'same_person' ? 'Confirm these are the same person?' : 'Mark as different people?'}
        description={deciding?.outcome === 'same_person' ? 'This records your decision. Then remove the extra record from its scheme, from the Decided tab or the policy.' : 'They will not be shown as a possible duplicate again.'}
        footer={<><Button variant="ghost" onClick={() => setDeciding(null)}>Cancel</Button><Button disabled={deciding?.outcome === 'not_duplicate' && !note.trim()} onClick={() => { if (deciding && run((st, a, t) => resolveDuplicate(st, a, deciding.pair.a, deciding.pair.b, deciding.outcome, note, t), 'Decision recorded')) { if (deciding.outcome === 'same_person') setTab('decided'); setDeciding(null); } }}>Confirm</Button></>}>
        <TextArea label={deciding?.outcome === 'not_duplicate' ? 'How you know' : 'Note'} optional={deciding?.outcome === 'same_person'} rows={3} value={note} onChange={(e) => setNote(e.target.value)}
          hint={deciding?.outcome === 'not_duplicate' ? 'For example: checked ID numbers with HR, twins, or father and son.' : 'For example: confirmed with HR that she left Sunrise Logistics in March.'} />
      </Dialog>
      {removing ? <DeleteMemberDialog member={removing} open onClose={() => setRemoving(null)} /> : null}
    </div>
  );
}

function MemberCard({ m }: { m?: Member }) {
  const s = useLedger();
  const now = useNow();
  if (!m) return <div className="dupe-card muted">Record not found.</div>;
  const scheme = s.schemes[m.schemeId];
  return (
    <div className="dupe-card">
      <div className="dupe-card__head"><IdLink to={`/members/${m.id}`}>{m.name}</IdLink><RecordChip rec={m} now={now} size="sm" /></div>
      <dl>
        <dt>Member</dt><dd className="mono">{m.id}</dd>
        <dt>Scheme</dt><dd><IdLink to={`/policies/${scheme?.id}`}>{scheme?.name ?? m.schemeId}</IdLink></dd>
        <dt>Born</dt><dd>{date(m.dob)}</dd>
        <dt>Sex and relation</dt><dd>{m.sex === 'F' ? 'Female' : 'Male'}, {relationLabel(m.relation).toLowerCase()}</dd>
        {m.phone ? <><dt>Phone</dt><dd className="mono">{m.phone}</dd></> : null}
        <dt>Cover</dt><dd>{date(m.startDate)} to {date(m.endDate ?? scheme?.endDate)}</dd>
      </dl>
    </div>
  );
}
