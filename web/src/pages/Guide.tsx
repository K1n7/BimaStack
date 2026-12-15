// UW-09: the underwriting guide, for anyone who sets or checks terms, and the way management changes it: one
// manager proposes a new version, a second approves it. Terms already set keep the version they were set under.
import { useMemo, useState } from 'react';
import { ActionBar, Badge, Button, Callout, Dialog, Drawer, FilterTabs, PageHeader, Panel, SelectField, TextArea, TextField } from '../ui';
import { useLedger, useNow, useSession } from '../app/ledger';
import { decideGuideChange, requestGuideChange } from '../domain/commands';
import { can } from '../domain/permissions';
import { RULES } from '../domain/rating';
import { diffGuide, outcomeText, tidyEntry, validateGuide } from '../domain/underwriting';
import type { GuideEntry, GuideOutcome, TermAction } from '../domain/types';
import { Row } from '../components/common';
import { ago, date } from '../lib/format';
import { useParam } from '../lib/hooks';

const ACTION_OPTIONS: { value: TermAction; label: string }[] = [
  { value: 'standard', label: 'Standard terms' }, { value: 'load', label: 'Loading' }, { value: 'wait', label: 'Not covered for a period' },
  { value: 'exclude', label: 'Exclude the condition' }, { value: 'medical', label: 'Medical report needed' }, { value: 'refer', label: 'Refer to a senior underwriter' },
];
const tone = (o: GuideOutcome) => (o.action === 'refer' || o.action === 'medical' ? 'warning' : o.action === 'standard' ? 'success' : 'info') as 'warning' | 'success' | 'info';

export function GuidePage() {
  const s = useLedger();
  const now = useNow();
  const { actor, run } = useSession();
  const [tab, setTab] = useParam('view', 'guide');
  const [draft, setDraft] = useState<GuideEntry[] | null>(null);
  const [editing, setEditing] = useState<{ index: number; entry: GuideEntry } | null>(null);
  const [sending, setSending] = useState(false);
  const [reason, setReason] = useState('');
  const [deciding, setDeciding] = useState<'approve' | 'reject' | 'withdraw' | null>(null);
  const [note, setNote] = useState('');
  const g = s.guide;
  const p = s.pendingGuide;
  const mayPropose = can(actor.role, 'config.request');
  const shown = draft ?? g.entries;
  const changes = useMemo(() => (draft ? diffGuide(g.entries, draft.map(tidyEntry)) : []), [draft, g.entries]);
  const problem = draft ? validateGuide(draft.map(tidyEntry)) : null;
  const send = () => { if (draft && run((st, a, t) => requestGuideChange(st, a, draft, reason, t), 'Sent to a second manager')) { setDraft(null); setSending(false); setReason(''); } };
  const decide = () => { if (deciding && run((st, a, t) => decideGuideChange(st, a, deciding, note, t), deciding === 'approve' ? `Guide version ${g.version + 1} in force` : deciding === 'reject' ? 'Change rejected' : 'Change withdrawn')) { setDeciding(null); setNote(''); } };

  return (
    <div className="page">
      <PageHeader title="Underwriting guide" meta={<Badge tone="neutral">Version {g.version} · in force from {date(g.effectiveFrom)}</Badge>}
        description="What each declared condition normally means for terms. The reader uses it to find conditions in a declaration; an underwriter decides the terms for each member, and may depart from the guide with a reason."
        actions={mayPropose && !p && !draft ? <Button variant="secondary" icon="sliders" onClick={() => { setDraft(g.entries.map((e) => ({ ...e }))); setTab('guide'); }}>Propose changes</Button> : undefined}
        tabs={<FilterTabs value={tab} onChange={setTab} items={[{ id: 'guide', label: draft ? 'Your draft' : 'Conditions', count: shown.length }, { id: 'history', label: 'Versions', count: g.history.length }]} />} />

      {g.version === 1 && !draft ? <Callout tone="info" title="A demo guide">The terms here are synthetic, for illustration. A real insurer replaces them with its own manual, through a proposed change approved by a second manager.</Callout> : null}

      {p ? (
        <Panel title={`Version ${g.version + 1} is waiting for a second manager`} description={`Proposed by ${p.requestedBy} ${ago(p.requestedAt, now)}: “${p.reason}”`}
          actions={p.requestedBy === actor.name
            ? <Button variant="ghost" onClick={() => { setDeciding('withdraw'); setNote(''); }}>Withdraw</Button>
            : can(actor.role, 'config.approve') ? <><Button variant="ghost" onClick={() => { setDeciding('reject'); setNote(''); }}>Reject</Button><Button icon="check" onClick={() => { setDeciding('approve'); setNote(''); }}>Approve</Button></> : undefined}>
          <ul className="signal-list">{p.summary.map((l) => <li key={l}>{l}</li>)}</ul>
          {p.requestedBy === actor.name ? <p className="hint">You proposed this, so another manager has to approve it.</p> : null}
        </Panel>
      ) : null}

      {draft ? (
        <Callout tone="warning" title="You are drafting a new version">
          Nothing changes until you send it and a second manager approves. {changes.length ? `${changes.length} change${changes.length === 1 ? '' : 's'} so far.` : 'No changes yet.'}
        </Callout>
      ) : null}

      {tab === 'guide' ? (
        <div className="guide-list">
          {shown.map((e, i) => (
            <Panel key={e.code} title={<span>{e.name} <span className="mono muted guide-code">{e.code}</span></span>}
              actions={draft ? <><Button size="sm" variant="ghost" onClick={() => setDraft(draft.filter((_, k) => k !== i))}>Remove</Button><Button size="sm" variant="secondary" onClick={() => setEditing({ index: i, entry: { ...e } })}>Edit</Button></> : undefined}>
              <dl className="guide-facts">
                <dt>Standard terms</dt><dd><Badge tone={tone(e.outcome)}>{outcomeText(e.outcome)}</Badge></dd>
                <dt>Severe or recent</dt><dd>{e.severe ? <Badge tone={tone(e.severe)}>{outcomeText(e.severe)}</Badge> : <span className="muted">Same as standard</span>}</dd>
                <dt>Why</dt><dd>{e.note}</dd>
                <dt>Found by</dt><dd className="guide-words">{e.words.map((w) => <span key={w} className="guide-word">{w}</span>)}</dd>
                <dt>Claims coded</dt><dd className="mono">{e.icd10.length ? e.icd10.map((c) => `${c}…`).join('  ') : <span className="muted">None: a claim cannot be matched to it</span>}</dd>
              </dl>
            </Panel>
          ))}
          {draft ? <Row><Button variant="secondary" icon="plus" onClick={() => setEditing({ index: -1, entry: { code: '', name: '', icd10: [], words: [], outcome: { action: 'standard' }, note: '' } })}>Add a condition</Button></Row> : null}
        </div>
      ) : (
        <Panel flush title="Versions" description="Each version, who proposed and approved it, and what it changed. Members’ terms record the version they were set under.">
          <table className="simple-table guide-history"><tbody>
            {[...g.history].reverse().map((h) => (
              <tr key={h.version}>
                <td><strong>Version {h.version}</strong>{h.version === g.version ? <> <Badge tone="success">In force</Badge></> : null}<br /><small className="muted">From {date(h.from)}</small></td>
                <td><small className="muted">Proposed by {h.requestedBy}, approved by {h.approvedBy}. “{h.reason}”</small><ul className="signal-list">{h.summary.map((l) => <li key={l}>{l}</li>)}</ul></td>
              </tr>
            ))}
          </tbody></table>
        </Panel>
      )}

      {draft ? (
        <ActionBar status={problem ?? (changes.length ? `${changes.length} change${changes.length === 1 ? '' : 's'}` : 'No changes yet')}>
          <Button variant="ghost" onClick={() => setDraft(null)}>Discard draft</Button>
          <Button icon="arrow-right" disabled={!!problem || !changes.length} onClick={() => setSending(true)}>Review and send</Button>
        </ActionBar>
      ) : null}

      {editing && draft ? (
        <EntryDrawer entry={editing.entry} isNew={editing.index < 0} others={draft.filter((_, k) => k !== editing.index)}
          onClose={() => setEditing(null)}
          onSave={(e) => { setDraft(editing.index < 0 ? [...draft, e] : draft.map((x, k) => (k === editing.index ? e : x))); setEditing(null); }} />
      ) : null}

      <Dialog open={sending} onClose={() => setSending(false)} title={`Send version ${g.version + 1} for approval?`} description="A second manager approves it before it is used. Terms already set for members keep the version they were set under."
        footer={<><Button variant="ghost" onClick={() => setSending(false)}>Back</Button><Button disabled={!reason.trim()} onClick={send}>Send for approval</Button></>}>
        <div className="stack" style={{ gap: 'var(--space-4)' }}>
          <ul className="signal-list">{changes.map((l) => <li key={l}>{l}</li>)}</ul>
          <TextArea label="Why the guide should change" rows={3} value={reason} onChange={(ev) => setReason(ev.target.value)} hint="The approver and the audit log see this." />
        </div>
      </Dialog>

      <Dialog open={!!deciding} onClose={() => setDeciding(null)} tone={deciding === 'approve' ? 'default' : 'danger'}
        title={deciding === 'approve' ? `Put version ${g.version + 1} in force?` : deciding === 'reject' ? 'Reject this change?' : 'Withdraw your proposed change?'}
        description={deciding === 'approve' ? 'From now on, declarations are read and terms proposed with the new version.' : undefined}
        footer={<><Button variant="ghost" onClick={() => setDeciding(null)}>Cancel</Button><Button variant={deciding === 'approve' ? 'primary' : 'danger'} disabled={deciding === 'reject' && !note.trim()} onClick={decide}>{deciding === 'approve' ? 'Approve' : deciding === 'reject' ? 'Reject' : 'Withdraw'}</Button></>}>
        {p ? <ul className="signal-list">{p.summary.map((l) => <li key={l}>{l}</li>)}</ul> : null}
        {deciding !== 'approve' ? <TextArea label={deciding === 'reject' ? 'Why' : 'Note'} optional={deciding === 'withdraw'} rows={3} value={note} onChange={(ev) => setNote(ev.target.value)} /> : null}
      </Dialog>
    </div>
  );
}

const lines = (t: string) => t.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);

/** Add or edit one condition. Checked against the rest of the draft as you type. */
function EntryDrawer({ entry, isNew, others, onClose, onSave }: { entry: GuideEntry; isNew: boolean; others: GuideEntry[]; onClose: () => void; onSave: (e: GuideEntry) => void }) {
  const [name, setName] = useState(entry.name);
  const [code, setCode] = useState(entry.code);
  const [icd, setIcd] = useState(entry.icd10.join(', '));
  const [words, setWords] = useState(entry.words.join('\n'));
  const [outcome, setOutcome] = useState<GuideOutcome>(entry.outcome);
  const [severe, setSevere] = useState<GuideOutcome | undefined>(entry.severe);
  const [note, setNote] = useState(entry.note);
  const built = tidyEntry({ code, name, icd10: lines(icd), words: lines(words), outcome, ...(severe ? { severe } : {}), note });
  const problem = validateGuide([...others, built]);
  return (
    <Drawer open onClose={onClose} eyebrow="Underwriting guide draft" title={isNew ? 'Add a condition' : `Edit ${entry.name}`} size="lg"
      status={problem ?? undefined}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button icon="check" disabled={!!problem} onClick={() => onSave(built)}>Keep in draft</Button></>}>
      <div className="stack" style={{ gap: 'var(--space-5)' }}>
        <div className="filter-pop__pair">
          <TextField label="Condition" value={name} onChange={(e) => setName(e.target.value)} placeholder="For example, Gout" />
          <TextField label="Code" mono value={code} disabled={!isNew} onChange={(e) => setCode(e.target.value.toUpperCase())} hint={isNew ? '2 to 6 capital letters or digits.' : 'Codes do not change: members’ terms refer to them.'} />
        </div>
        <TextArea label="Words that name it" rows={4} value={words} onChange={(e) => setWords(e.target.value)} hint="One per line, English and Swahili. Longer phrases are matched first, so “type 2 diabetes” wins over “diabetes”. Each word may name only one condition." />
        <TextField label="ICD-10 codes" mono value={icd} onChange={(e) => setIcd(e.target.value)} hint="Comma-separated prefixes, such as I10 or E11.9. A claim coded with one of these is for this condition, so exclusions and waiting periods apply to it." />
        <OutcomeFields label="Standard terms" value={outcome} onChange={setOutcome} />
        <div className="stack" style={{ gap: 'var(--space-2)' }}>
          <SelectField label="If severe or recent" value={severe ? severe.action : ''} onChange={(e) => setSevere(e.target.value ? { action: e.target.value as TermAction, ...(e.target.value === 'load' ? { loadingPct: 20 } : e.target.value === 'wait' ? { months: 12 } : {}) } : undefined)}
            options={[{ value: '', label: 'Same as standard' }, ...ACTION_OPTIONS]} hint="Used when the declaration says uncontrolled, admitted, recent, on insulin and similar." />
          {severe ? <OutcomeNumber value={severe} onChange={setSevere} /> : null}
        </div>
        <TextArea label="Why" rows={3} value={note} onChange={(e) => setNote(e.target.value)} hint="Shown to the underwriter beside each finding. Say when to depart from the standard terms." />
      </div>
    </Drawer>
  );
}

function OutcomeFields({ label, value, onChange }: { label: string; value: GuideOutcome; onChange: (o: GuideOutcome) => void }) {
  return (
    <div className="stack" style={{ gap: 'var(--space-2)' }}>
      <SelectField label={label} value={value.action} options={ACTION_OPTIONS}
        onChange={(e) => { const a = e.target.value as TermAction; onChange({ action: a, ...(a === 'load' ? { loadingPct: value.loadingPct ?? 10 } : a === 'wait' ? { months: value.months ?? 12 } : {}) }); }} />
      <OutcomeNumber value={value} onChange={onChange} />
    </div>
  );
}

function OutcomeNumber({ value, onChange }: { value: GuideOutcome; onChange: (o: GuideOutcome) => void }) {
  if (value.action === 'load') return <TextField aria-label="Loading" type="number" width="short" min={1} max={RULES.maxLoadingPct} suffix="%" value={value.loadingPct ?? ''} onChange={(e) => onChange({ action: 'load', loadingPct: Number(e.target.value) })} />;
  if (value.action === 'wait') return <TextField aria-label="Months" type="number" width="short" min={1} max={24} suffix="months" value={value.months ?? ''} onChange={(e) => onChange({ action: 'wait', months: Number(e.target.value) })} />;
  return null;
}
