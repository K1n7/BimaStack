// UW-08 and AI-03 on screen: paste or open a declaration, see each condition found with the exact words it came
// from, see what the underwriting guide says, and decide. On-device AI can point at conditions the word list
// missed; its suggestions are marked, checked against the text, and logged with what the person did.
import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Callout, SelectField, TextArea, TextField } from '../ui';
import { store, useLedger, useSession } from '../app/ledger';
import { latestAiRecord, recordAiSuggestion, resolveAiSuggestion, type DeclarationInput } from '../domain/commands';
import {
  checkDecision, defaultDecision, guideByCode, outcomeText, readDeclarations, termsLoading, validateAiFindings,
  type Decision, type Finding, type GuideEntry,
} from '../domain/underwriting';
import { RULES } from '../domain/rating';
import { MODEL_NAME, assistantStatus, suggestFindings, type AssistantStatus } from '../lib/assist';
import { PdfReadError, readTextFile } from '../lib/pdf-read';
import { A4, PdfDocument, downloadPdf, wrap } from '../lib/pdf';

/** What the person has typed and decided so far. Findings are re-read from the text as it changes. */
export interface DeclarationDraft {
  text: string;
  /** Findings from on-device AI, kept while their quoted words are still in the text. */
  extra: Finding[];
  /** Findings the person said are not a condition, by key. */
  removed: string[];
  decisions: Record<string, Decision | null>;
  aiRecordId?: string;
}
export const emptyDraft = (text = ''): DeclarationDraft => ({ text, extra: [], removed: [], decisions: {} });
export const findingKey = (f: Pick<Finding, 'code' | 'person'>) => `${f.code}|${f.person ?? ''}`;

export function draftFindings(d: DeclarationDraft, people: string[], guide: GuideEntry[]): Finding[] {
  const rules = readDeclarations(d.text, people, guide);
  const lower = d.text.toLowerCase();
  const extra = d.extra.filter((f) => lower.includes(f.quote.toLowerCase()) && !rules.some((r) => findingKey(r) === findingKey(f)));
  return [...rules, ...extra].filter((f) => !d.removed.includes(findingKey(f)));
}
export const decisionFor = (d: DeclarationDraft, f: Finding): Decision | null => (findingKey(f) in d.decisions ? d.decisions[findingKey(f)] : defaultDecision(f));

/** The draft as the rules want it: findings and a decision for each. Undefined when there is nothing declared. */
export function draftInput(d: DeclarationDraft, people: string[], guide: GuideEntry[]): DeclarationInput | undefined {
  const findings = draftFindings(d, people, guide);
  if (!findings.length) return undefined;
  return { findings, decisions: findings.map((f) => decisionFor(d, f)), ...(d.aiRecordId ? { aiRecordId: d.aiRecordId } : {}) };
}
/** The first problem stopping the draft from being used, or null. */
export function draftProblem(d: DeclarationDraft, people: string[], guide: GuideEntry[]): string | null {
  for (const f of draftFindings(d, people, guide)) { const p = checkDecision(decisionFor(d, f)); if (p) return `${f.name}${f.person ? ` (${f.person})` : ''}: ${p}`; }
  return null;
}

/** Records what happened to the AI's suggestions once the person has used the draft. */
export function useAiOutcome() {
  const { run } = useSession();
  return (d: DeclarationDraft, people: string[]) => {
    const guide = store.state.guide.entries;
    if (!d.aiRecordId || !store.state.aiRecords[d.aiRecordId] || store.state.aiRecords[d.aiRecordId].outcome !== 'pending') return;
    const shown = draftFindings(d, people, guide);
    const kept = d.extra.filter((f) => shown.some((x) => findingKey(x) === findingKey(f)));
    const changed = kept.filter((f) => findingKey(f) in d.decisions && JSON.stringify(d.decisions[findingKey(f)]) !== JSON.stringify(defaultDecision(f)));
    const outcome = !kept.length ? 'rejected' : kept.length === d.extra.length && !changed.length ? 'accepted' : 'edited';
    const detail = `${kept.length} of ${d.extra.length} kept${changed.length ? `; ${changed.length} decided differently from the guide` : ''}.`;
    run((st, a, t) => resolveAiSuggestion(st, a, d.aiRecordId!, outcome, detail, t), undefined, { quiet: true });
  };
}

const ACTIONS = [
  { value: 'standard', label: 'Standard terms' }, { value: 'load', label: 'Loading' },
  { value: 'wait', label: 'Not covered for a period' }, { value: 'exclude', label: 'Exclude the condition' },
];

/**
 * The declaration box and the findings under it. `people` are the names it may attribute conditions to;
 * `subject` is what an AI record should point at, where there is one yet.
 */
export function DeclarationEditor({ draft, onDraft, people = [], label = 'Medical declaration', hint, subject, showText = true }: {
  draft: DeclarationDraft; onDraft: (d: DeclarationDraft) => void; people?: string[]; label?: string; hint?: string;
  subject?: { type: string; id: string; label?: string }; showText?: boolean;
}) {
  const { run, actor } = useSession();
  const guide = useLedger().guide;
  const byCode = guideByCode(guide.entries);
  const [ai, setAi] = useState<{ status: AssistantStatus; busy: boolean; progress: number | null; message: string }>({ status: 'unavailable', busy: false, progress: null, message: '' });
  useEffect(() => { let live = true; assistantStatus().then((status) => live && setAi((a) => ({ ...a, status }))); return () => { live = false; }; }, []);
  const file = useRef<HTMLInputElement>(null);
  const [fileMsg, setFileMsg] = useState<{ tone: 'error' | 'note'; text: string } | null>(null);
  const findings = draftFindings(draft, people, guide.entries);
  const decided = findings.map((f) => decisionFor(draft, f));
  const loading = termsLoading(decided.filter((d): d is Decision => !!d && d.action === 'load').map((d) => ({ action: 'load' as const, loadingPct: d.loadingPct })));
  const set = (f: Finding, d: Decision | null) => onDraft({ ...draft, decisions: { ...draft.decisions, [findingKey(f)]: d } });

  const askAi = async () => {
    setAi((a) => ({ ...a, busy: true, progress: null, message: '' }));
    try {
      const raw = await suggestFindings(draft.text, people, guide.entries.map((g) => ({ code: g.code, name: g.name })), findings.map((f) => ({ code: f.code, person: f.person })), (p) => setAi((a) => ({ ...a, progress: p })));
      const extra = validateAiFindings(raw, draft.text, people, findings, guide.entries);
      run((st, a, t) => recordAiSuggestion(st, a, {
        feature: 'declaration_reading', model: MODEL_NAME, subject,
        input: `Declaration, ${draft.text.length.toLocaleString('en-KE')} characters, and the ${guide.entries.length} conditions in guide version ${guide.version}. The text is not kept in this log.`,
        output: extra.length ? extra.map((f) => `${f.name}${f.person ? ` for ${f.person}` : ''}, from “${f.quote}”`).join('; ') : 'Nothing the word list had not already found.',
        outcome: extra.length ? 'pending' : 'shown',
      }, t), undefined, { quiet: true });
      const rec = latestAiRecord(store.state, actor.name);
      onDraft({ ...draft, extra: [...draft.extra, ...extra], aiRecordId: extra.length ? rec?.id : draft.aiRecordId });
      setAi((a) => ({ ...a, busy: false, status: 'available', message: extra.length ? `On-device AI pointed at ${extra.length} more condition${extra.length > 1 ? 's' : ''}. Check ${extra.length > 1 ? 'them' : 'it'} below.` : 'On-device AI found nothing the word list missed.' }));
    } catch {
      setAi((a) => ({ ...a, busy: false, message: 'On-device AI is not available right now.' }));
    }
  };

  return (
    <div className="stack" style={{ gap: 'var(--space-3)' }}>
      {showText ? <>
        <TextArea label={label} optional rows={4} value={draft.text} onChange={(e) => onDraft({ ...draft, text: e.target.value })}
          hint={hint ?? 'Paste the declaration in the member’s words. Conditions are found as you type; you decide the terms for each.'} placeholder="For example: high blood pressure since 2019, on amlodipine. No diabetes." />
        <div className="row" style={{ gap: 'var(--space-3)', flexWrap: 'wrap' }}>
          <input ref={file} type="file" accept=".pdf,.txt,application/pdf,text/plain" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setFileMsg({ tone: 'note', text: `Reading ${f.name}…` });
            try { const r = await readTextFile(f); onDraft({ ...draft, text: r.text }); setFileMsg(r.note ? { tone: 'note', text: r.note } : null); }
            catch (err) { setFileMsg({ tone: 'error', text: err instanceof PdfReadError ? err.message : `${f.name} could not be read.` }); }
          }} />
          <Button size="sm" variant="ghost" icon="policy" onClick={() => file.current?.click()}>Open a PDF or text file</Button>
        </div>
        {fileMsg ? <p className={fileMsg.tone === 'error' ? 'issue issue--error' : 'hint'} role="status">{fileMsg.text}</p> : null}
      </> : null}

      {findings.length ? (
        <div className="findings">
          {findings.map((f, i) => {
            const g = byCode[f.code];
            const d = decided[i];
            const problem = checkDecision(d);
            return (
              <div className="finding" key={findingKey(f)}>
                <div className="finding__head">
                  <strong>{f.name}</strong>{g?.icd10[0] ? <span className="mono muted"> {g.icd10[0]}</span> : null}
                  {f.person ? <span className="muted"> · {f.person}</span> : null}
                  <Badge tone={f.by === 'assistant' ? 'info' : 'neutral'}>{f.by === 'assistant' ? 'On-device AI' : 'Word list'}</Badge>
                  {f.severe ? <Badge tone="warning">Severe or recent</Badge> : null}
                  <button type="button" className="link-button finding__remove" onClick={() => onDraft({ ...draft, removed: [...draft.removed, findingKey(f)] })}>Not a condition</button>
                </div>
                <p className="finding__src">From “<mark>{f.quote}</mark>”{f.line.length > f.quote.length + 3 ? <> in “{f.line.length > 140 ? f.line.slice(0, 140) + '…' : f.line}”</> : null}{f.reason ? <span className="muted"> · {f.reason}</span> : null}</p>
                <p className="hint">Guide (version {guide.version}): <strong>{outcomeText(f.outcome)}</strong>. {g.note} <a href="#/settings/guide" target="_blank" rel="noreferrer">See the guide</a></p>
                <div className="finding__decide">
                  <SelectField aria-label={`Terms for ${f.name}`} placeholder="Choose terms" value={d?.action ?? ''} options={ACTIONS}
                    onChange={(e) => {
                      const action = e.target.value as Decision['action'];
                      set(f, action === 'load' ? { action, loadingPct: d?.loadingPct ?? f.outcome.loadingPct ?? 10 } : action === 'wait' ? { action, months: d?.months ?? f.outcome.months ?? 12 } : { action });
                    }} />
                  {d?.action === 'load' ? <TextField aria-label={`Loading for ${f.name}`} type="number" width="short" min={1} max={RULES.maxLoadingPct} suffix="%" value={d.loadingPct ?? ''} onChange={(e) => set(f, { action: 'load', loadingPct: Number(e.target.value) })} /> : null}
                  {d?.action === 'wait' ? <TextField aria-label={`Months for ${f.name}`} type="number" width="short" min={1} max={24} suffix="months" value={d.months ?? ''} onChange={(e) => set(f, { action: 'wait', months: Number(e.target.value) })} /> : null}
                </div>
                {problem ? <p className="issue issue--error">{problem}</p> : null}
              </div>
            );
          })}
          {loading && new Set(findings.map((f) => f.person ?? '')).size <= 1 ? <p className="hint">Loadings add up to <strong>{loading}%</strong>{loading >= RULES.maxLoadingPct ? `, the most the rules allow` : ''}.</p> : null}
        </div>
      ) : draft.text.trim() ? <p className="hint">No conditions found in the declaration.{draft.removed.length ? ` ${draft.removed.length} marked as not a condition.` : ''}</p> : null}

      {draft.text.trim() && ai.status !== 'unavailable' ? (
        <div className="row" style={{ gap: 'var(--space-3)', flexWrap: 'wrap', alignItems: 'center' }}>
          <Button size="sm" variant="secondary" icon="lightbulb" disabled={ai.busy} onClick={askAi}>{ai.busy ? (ai.progress !== null && ai.progress < 1 ? `Downloading model ${Math.round(ai.progress * 100)}%` : 'Reading with on-device AI…') : 'Check with on-device AI'}</Button>
          <span className="hint">Runs in this browser: the declaration is not sent anywhere. It can only point at conditions in the guide, quoting the text.</span>
        </div>
      ) : null}
      {ai.message ? <p className="hint" role="status">{ai.message}</p> : null}
      {findings.some((f, i) => (f.outcome.action === 'refer' || f.outcome.action === 'medical') && !decided[i]) ? (
        <Callout tone="info" title="A person decides these">The guide sets no standard terms for a condition it refers or needs a medical report for. Choose terms once you have what you need.</Callout>
      ) : null}
    </div>
  );
}

/** The synthetic sample as a PDF, so the PDF reading can be tried end to end. */
export function downloadSampleProposal() {
  const pdf = new PdfDocument({ title: 'Synthetic sample proposal form', subject: 'Synthetic demo data', created: new Date() });
  const page = pdf.addPage();
  page.rect(0, 0, A4.width, 22, { fill: [0.99, 0.95, 0.86] });
  page.text(A4.width / 2, 14.5, 'Synthetic sample: not a real form or real people', { size: 8, font: 'bold', color: [0.54, 0.33, 0], align: 'center' });
  let y = 64;
  SAMPLE_PROPOSAL.split('\n').forEach((line, i) => {
    if (!line.trim()) { y += 8; return; }
    const heading = i === 0 || line === line.toUpperCase();
    for (const l of wrap(heading && i === 0 ? 'PROPOSAL FOR GROUP MEDICAL INSURANCE' : line, A4.width - 96, heading ? 12 : 10.5, heading ? 'bold' : 'regular')) {
      page.text(48, y, l, { size: heading ? 12 : 10.5, font: heading ? 'bold' : 'regular' });
      y += heading ? 18 : 15;
    }
  });
  downloadPdf(pdf.toBytes(), 'Sample proposal form (synthetic).pdf');
}

/** A synthetic proposal form, for trying the reader without a real one. Every name is invented. */
export const SAMPLE_PROPOSAL = [
  'PROPOSAL FOR GROUP MEDICAL INSURANCE (synthetic sample: not a real form or real people)',
  '',
  'Name of company: Kisumu Fresh Produce Ltd',
  'Nature of business: Fresh produce wholesale and retail',
  'Physical location: Kisumu, Oginga Odinga Street',
  'Intermediary: Amani Insurance Agency',
  'Proposed start date: 1 February 2027',
  'Number of employees: 12',
  '',
  'MEDICAL DECLARATIONS',
  '1. Achieng Mary Odhiambo - asthma since childhood, uses an inhaler. No other conditions.',
  '2. Otieno Brian Ouma - Hypertension: No. Diabetes: Yes, on metformin since 2022.',
  '3. Wanjiru Grace Kamau - pregnant, due in May.',
  '4. Kiprop Daniel Rotich - high blood pressure, uncontrolled; admitted in October.',
  '5. Mutua Peter Musyoka - none.',
  '6. Njeri Faith Waweru - family history of diabetes; she has no conditions herself.',
].join('\n');
