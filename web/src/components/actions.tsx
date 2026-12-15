// Dialogs that change a scheme: add, delete and move members, and correct or reverse inside a failsafe window.
import { useState } from 'react';
import { Button, Callout, DateField, Dialog, Drawer, SelectField, TextArea, TextField, RadioGroup } from '../ui';
import { useLedger, useSession } from '../app/ledger';
import { addMember, addCategory, canActInFailsafe, correctInFailsafe, deleteMember, moveCategory, reverseInFailsafe, REASONS } from '../domain/commands';
import { PLANS, ageAt, annualRate, deletionRefund, proRata } from '../domain/rating';
import { REFUND_APPROVAL_THRESHOLD } from '../domain/permissions';
import type { Member, PlanCode, ReasonCode, Relation, Scheme, Sex } from '../domain/types';
import { onCover } from '../domain/analytics';
import { matchesFor } from '../domain/duplicates';
import { termsLoading } from '../domain/underwriting';
import { kes, todayIso, date } from '../lib/format';
import { DeclarationEditor, decisionFor, draftFindings, draftInput, draftProblem, emptyDraft, useAiOutcome, type DeclarationDraft } from './declarations';
import { Link } from 'react-router-dom';

type Target = { type: 'scheme' | 'endorsement' | 'member'; id: string };
const clampDate = (s: Scheme) => { const t = todayIso(); return t < s.startDate ? s.startDate : t > s.endDate ? s.endDate : t; };
const reasonOptions = (Object.keys(REASONS) as ReasonCode[]).map((k) => ({ value: k, label: REASONS[k] }));

export function AddMemberDrawer({ scheme, open, onClose, prefill, onDone }: { scheme: Scheme; open: boolean; onClose: () => void; prefill?: { name: string; sex: Sex; dob: string; relation: Relation; principalId?: string; effectiveDate: string }; onDone?: () => void }) {
  const s = useLedger();
  const { run } = useSession();
  const principals = Object.values(s.members).filter((m) => m.schemeId === scheme.id && m.relation === 'principal' && onCover(m));
  const [name, setName] = useState(prefill?.name ?? '');
  const [sex, setSex] = useState<Sex>(prefill?.sex ?? 'F');
  const [dob, setDob] = useState(prefill?.dob ?? '');
  const [relation, setRelation] = useState<Relation>(prefill?.relation ?? 'principal');
  const [principalId, setPrincipal] = useState(prefill?.principalId ?? principals[0]?.id ?? '');
  const [categoryId, setCat] = useState(scheme.categories[0].id);
  const [eff, setEff] = useState(prefill?.effectiveDate ?? clampDate(scheme));
  const [draft, setDraft] = useState<DeclarationDraft>(emptyDraft());
  const aiOutcome = useAiOutcome();
  const catId = relation === 'principal' ? categoryId : s.members[principalId]?.categoryId ?? categoryId;
  const plan = scheme.categories.find((c) => c.id === catId)?.plan ?? 'ESS';
  const annual = dob ? Math.round(annualRate(plan, relation, Math.max(0, ageAt(dob, eff))) * (1 + scheme.loadingPct / 100) * (1 - scheme.discountPct / 100)) : 0;
  const pr = dob ? proRata(annual, eff, scheme.endDate) : null;
  // UW-08: decided terms load the debit; DQ-01: warn if this person already looks to be on cover.
  const guide = s.guide.entries;
  const decided = draftFindings(draft, [], guide).map((f) => decisionFor(draft, f));
  const loading = termsLoading(decided.flatMap((d) => (d?.action === 'load' ? [{ action: 'load' as const, loadingPct: d.loadingPct }] : [])));
  const debit = pr ? Math.round(pr.amount * (1 + loading / 100)) : 0;
  const problem = draftProblem(draft, [], guide);
  const lookalikes = name.trim().split(/\s+/).length >= 2 && dob ? matchesFor(s, { name, dob, sex }, todayIso()) : [];
  const save = () => {
    if (run((st, a, now) => addMember(st, a, scheme.id, { name, sex, dob, relation, principalId: relation === 'principal' ? undefined : principalId, categoryId, effectiveDate: eff, declaration: draftInput(draft, [], guide) }, now), 'Member added')) {
      aiOutcome(draft, []);
      (onDone ?? onClose)();
    }
  };
  return (
    <Drawer open={open} onClose={onClose} eyebrow={`${scheme.name} · ${scheme.id}`} title="Add a member" description="The member is on cover from the effective date. The change sits in a 6-hour failsafe window."
      status={problem ? `Before adding: ${problem}` : pr ? `Debit of ${kes(debit)} for ${pr.days} days` : undefined}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button icon="check" disabled={!!problem} title={problem ?? undefined} onClick={save}>Add member</Button></>}>
      <div className="stack" style={{ gap: 'var(--space-5)' }}>
        <TextField label="Full name" value={name} onChange={(e) => setName(e.target.value)} />
        <RadioGroup label="Relation" inline value={relation} onChange={(v) => setRelation(v as Relation)} options={[{ value: 'principal', label: 'Principal' }, { value: 'spouse', label: 'Spouse' }, { value: 'child', label: 'Child' }]} />
        {relation === 'principal'
          ? <SelectField label="Category" value={categoryId} onChange={(e) => setCat(e.target.value)} options={scheme.categories.map((c) => ({ value: c.id, label: `${c.name} · ${PLANS[c.plan].name}` }))} />
          : <SelectField label="Principal" value={principalId} onChange={(e) => setPrincipal(e.target.value)} options={principals.map((p) => ({ value: p.id, label: `${p.name} · ${p.id}` }))} />}
        <RadioGroup label="Sex" inline value={sex} onChange={(v) => setSex(v as Sex)} options={[{ value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }]} />
        <DateField label="Date of birth" value={dob} onChange={(e) => setDob(e.target.value)} hint={dob ? `Age ${ageAt(dob, eff)} at the effective date` : undefined} />
        <DateField label="Effective date" value={eff} min={scheme.startDate} max={scheme.endDate} onChange={(e) => setEff(e.target.value)} hint="The waiting clock starts on this date." />
        {lookalikes.length ? (
          <Callout tone="warning" title={lookalikes.length === 1 ? 'This person may already be on cover' : `${lookalikes.length} people on cover look like this one`}>
            <ul className="signal-list">{lookalikes.map((x) => <li key={x.member.id}><Link to={`/members/${x.member.id}`}>{x.member.name}</Link> ({x.member.id}, born {date(x.member.dob)}) on {s.schemes[x.member.schemeId]?.name}: {x.reasons.join(', ').toLowerCase()}.</li>)}</ul>
            Check before adding them again. Being on two schemes can be right, for example with two employers.
          </Callout>
        ) : null}
        <DeclarationEditor draft={draft} onDraft={setDraft} label="Declared conditions" />
        {pr ? <Callout tone="info" title={`Premium: ${kes(debit)}`}>{pr.days} days from the effective date to {scheme.endDate} of {kes(annual)} a year on {PLANS[plan].name}{loading ? `, with a ${loading}% loading for declared conditions` : ''}.</Callout> : null}
      </div>
    </Drawer>
  );
}

export function DeleteMemberDialog({ member, open, onClose }: { member: Member; open: boolean; onClose: () => void }) {
  const s = useLedger();
  const { run } = useSession();
  const scheme = s.schemes[member.schemeId];
  const [eff, setEff] = useState(clampDate(scheme));
  const leaving = member.relation === 'principal' ? Object.values(s.members).filter((x) => x.principalId === member.id && !['cancelled', 'reversed'].includes(x.status)) : [member];
  const lines = leaving.map((x) => {
    const plan = scheme.categories.find((k) => k.id === x.categoryId)!.plan;
    const annual = Math.round(annualRate(plan, x.relation, ageAt(x.dob, scheme.startDate)) * (1 + scheme.loadingPct / 100) * (1 - scheme.discountPct / 100));
    const paid = Object.values(s.claims).filter((k) => k.memberId === x.id && ['approved', 'partial', 'paid'].includes(k.status)).reduce((a, k) => a + (k.approved ?? 0), 0);
    return { x, r: deletionRefund(annual, eff, scheme.endDate, paid) };
  });
  const refund = lines.reduce((a, l) => a + l.r.refund, 0);
  return (
    <Dialog open={open} onClose={onClose} tone="danger" title={`Remove ${member.name}?`} size="lg"
      description={member.relation === 'principal' && leaving.length > 1 ? `Removing a principal also removes ${leaving.length - 1} dependant${leaving.length > 2 ? 's' : ''}.` : 'Cover ends on the effective date.'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={() => { if (run((st, a, now) => deleteMember(st, a, member.id, eff, now), 'Member removed')) onClose(); }}>Remove from cover</Button></>}>
      <div className="stack" style={{ gap: 'var(--space-4)' }}>
        <DateField label="Effective date" value={eff} min={member.startDate} max={scheme.endDate} onChange={(e) => setEff(e.target.value)} />
        <table className="simple-table">
          <thead><tr><th>Member</th><th className="r">Unexpired</th><th className="r">Retained 15%</th><th className="r">Claims paid</th><th className="r">Refund</th></tr></thead>
          <tbody>{lines.map(({ x, r }) => <tr key={x.id}><td>{x.name}</td><td className="r num">{kes(r.unexpired)}</td><td className="r num">−{kes(r.retained)}</td><td className="r num">−{kes(r.claimsPaid)}</td><td className="r num">{kes(r.refund)}</td></tr>)}</tbody>
          <tfoot><tr><th colSpan={4}>Refund to the client</th><th className="r num">{kes(refund)}</th></tr></tfoot>
        </table>
        {refund > REFUND_APPROVAL_THRESHOLD ? <Callout tone="warning" title="This refund needs management approval">It is above {kes(REFUND_APPROVAL_THRESHOLD)}. The member comes off cover now; the credit note waits for approval.</Callout> : null}
        {lines.some((l) => l.r.refund === 0 && l.r.claimsPaid > 0) ? <Callout tone="info">Where claims paid exceed the refundable premium, no refund is due for that member.</Callout> : null}
      </div>
    </Dialog>
  );
}

export function MoveCategoryDialog({ member, open, onClose }: { member: Member; open: boolean; onClose: () => void }) {
  const s = useLedger();
  const { run } = useSession();
  const scheme = s.schemes[member.schemeId];
  const others = scheme.categories.filter((c) => c.id !== member.categoryId);
  const missing = (Object.keys(PLANS) as PlanCode[]).filter((p) => !scheme.categories.some((c) => c.plan === p));
  const [to, setTo] = useState(others[0]?.id ?? `new:${missing[0]}`);
  const [eff, setEff] = useState(clampDate(scheme));
  const save = () => {
    let target = to;
    if (to.startsWith('new:')) {
      const plan = to.slice(4) as PlanCode;
      if (!run((st, a, now) => addCategory(st, a, scheme.id, `${PLANS[plan].name.replace('Afya ', '')} staff`, plan, now), 'Category added')) return;
      target = `CAT-${String.fromCharCode(65 + scheme.categories.length)}`;
    }
    if (run((st, a, now) => moveCategory(st, a, member.principalId, target, eff, now), 'Category moved')) onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title={`Move ${s.members[member.principalId].name}'s family`} description="The whole family moves. Benefits used carry over and the waiting clock does not reset."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save}>Move category</Button></>}>
      <div className="stack" style={{ gap: 'var(--space-4)' }}>
        <SelectField label="Move to" value={to} onChange={(e) => setTo(e.target.value)} options={[
          ...others.map((c) => ({ value: c.id, label: `${c.name} · ${PLANS[c.plan].name}` })),
          ...missing.map((p) => ({ value: `new:${p}`, label: `New category on ${PLANS[p].name}` })),
        ]} />
        <DateField label="Effective date" value={eff} min={scheme.startDate} max={scheme.endDate} onChange={(e) => setEff(e.target.value)} />
      </div>
    </Dialog>
  );
}

/** Correct or reverse a record inside its failsafe window. Shows why not when the window rules say no. */
export function FailsafeDialog({ target, mode, open, onClose }: { target: Target; mode: 'correct' | 'reverse'; open: boolean; onClose: () => void }) {
  const s = useLedger();
  const { run, actor } = useSession();
  const gate = canActInFailsafe(s, actor, target, Date.now());
  const scheme = target.type === 'scheme' ? s.schemes[target.id] : undefined;
  const member = target.type === 'member' ? s.members[target.id] : target.type === 'endorsement' ? s.members[s.endorsements[target.id]?.memberIds[0]] : undefined;
  const [reason, setReason] = useState<ReasonCode>(mode === 'correct' ? 'data_entry' : 'data_entry');
  const [note, setNote] = useState('');
  const [intId, setInt] = useState(scheme?.intermediaryId ?? '');
  const [disc, setDisc] = useState(scheme?.discountPct ?? 0);
  const [name, setName] = useState(member?.name ?? '');
  const [dob, setDob] = useState(member?.dob ?? '');
  const go = () => {
    const ok = mode === 'reverse'
      ? run((st, a, now) => reverseInFailsafe(st, a, target, reason, note, now), 'Reversed in failsafe')
      : run((st, a, now) => correctInFailsafe(st, a, target, scheme ? { intermediaryId: intId, discountPct: disc } : { name, dob }, reason, now), 'Corrected');
    if (ok) onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} tone={mode === 'reverse' ? 'danger' : 'default'}
      title={mode === 'reverse' ? 'Reverse inside the failsafe window' : 'Correct inside the failsafe window'}
      description={mode === 'reverse' ? 'The record is undone with compensating entries. Nothing is deleted; the audit log keeps both.' : 'Fix the details. The correction is logged with the reason.'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={mode === 'reverse' ? 'danger' : 'primary'} disabled={!gate.ok} onClick={go}>{mode === 'reverse' ? 'Reverse now' : 'Save correction'}</Button></>}>
      <div className="stack" style={{ gap: 'var(--space-4)' }}>
        {!gate.ok ? <Callout tone="warning" title="Not possible in the window">{gate.why}</Callout> : null}
        {mode === 'correct' && scheme ? <>
          <SelectField label="Intermediary" value={intId} onChange={(e) => setInt(e.target.value)} options={Object.values(s.intermediaries).map((i) => ({ value: i.id, label: i.name }))} />
          <TextField label="Discount" type="number" width="short" suffix="%" value={disc} onChange={(e) => setDisc(Number(e.target.value) || 0)} />
        </> : null}
        {mode === 'correct' && member ? <>
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <DateField label="Date of birth" value={dob} onChange={(e) => setDob(e.target.value)} />
        </> : null}
        <SelectField label="Reason" value={reason} onChange={(e) => setReason(e.target.value as ReasonCode)} options={reasonOptions} />
        {mode === 'reverse' ? <TextArea label="What went wrong" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /> : null}
      </div>
    </Dialog>
  );
}
