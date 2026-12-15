import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Callout, FileDrop, SelectField, TextArea } from '../ui';
import {
  FIELD_LABELS, applySuggestions, importCensus, parseDate, profileColumns, proposeMapping, setMapping,
  type CensusField, type MappingProposal, type MatchSource,
} from '../domain/census-import';
import { parseDelimited, readSpreadsheet } from '../lib/spreadsheet';
import { MODEL_NAME, assistantStatus, suggestColumns, type AssistantStatus } from '../lib/assist';
import { store, useSession } from '../app/ledger';
import { latestAiRecord, recordAiSuggestion, resolveAiSuggestion } from '../domain/commands';
import type { CensusLine } from '../domain/types';
import { date } from '../lib/format';
import { Row, Stack } from './common';

const SOURCE: Record<MatchSource, { label: string; tone: 'neutral' | 'info' | 'success' | 'warning' }> = {
  header: { label: 'Header', tone: 'neutral' },
  values: { label: 'Values', tone: 'neutral' },
  assistant: { label: 'On-device AI', tone: 'info' },
  person: { label: 'You', tone: 'success' },
  none: { label: 'Not placed', tone: 'warning' },
};
const FIELD_OPTIONS = (Object.entries(FIELD_LABELS) as [CensusField, string][]).map(([value, label]) => ({ value, label }));
const letter = (i: number) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));

/**
 * UW-03: brings a client's spreadsheet or pasted rows into the census. The rules propose what each column
 * holds; the person checks and changes it; on-device AI, where the browser has it, suggests the rest.
 * The file is read in this browser and is never uploaded.
 */
export function CensusImport({ start, onAdd }: { start: string; onAdd: (lines: CensusLine[]) => void }) {
  const [source, setSource] = useState<{ name: string; table: string[][] } | null>(null);
  const [proposal, setProposal] = useState<MappingProposal | null>(null);
  const [error, setError] = useState('');
  const [paste, setPaste] = useState('');
  const [ai, setAi] = useState<{ status: AssistantStatus; busy: boolean; progress: number | null; message: string }>({ status: 'unavailable', busy: false, progress: null, message: '' });
  // AI-02: the columns on-device AI placed, and its log record, so what was kept can be recorded on import.
  const [aiPlaced, setAiPlaced] = useState<{ record?: string; fields: Record<number, CensusField> }>({ fields: {} });
  const { run, actor } = useSession();

  useEffect(() => { let live = true; assistantStatus().then((status) => live && setAi((a) => ({ ...a, status }))); return () => { live = false; }; }, []);

  const result = useMemo(() => (source && proposal ? importCensus(source.table, proposal, start) : null), [source, proposal, start]);
  const reset = () => { setSource(null); setProposal(null); setError(''); setAi((a) => ({ ...a, busy: false, progress: null, message: '' })); };

  const load = (name: string, table: string[][]) => {
    if (!table.some((r) => r.some((c) => c?.trim()))) { setError(`${name} has no rows to read.`); return; }
    setError(''); setSource({ name, table }); setProposal(proposeMapping(table, start)); setAi((a) => ({ ...a, message: '' }));
  };
  const onFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    try { load(file.name, await readSpreadsheet(file)); }
    catch (e) { setError(e instanceof Error && e.name === 'SpreadsheetError' ? e.message : `${file.name} could not be read. Save it as .xlsx or .csv and try again.`); }
  };
  const askAi = async () => {
    if (!source || !proposal) return;
    setAi((a) => ({ ...a, busy: true, progress: null, message: '' }));
    try {
      const suggestions = await suggestColumns(profileColumns(source.table, proposal, start), (p) => setAi((a) => ({ ...a, progress: p })));
      const next = applySuggestions(proposal.mappings, suggestions);
      const placed = next.filter((m, i) => m.source === 'assistant' && proposal.mappings[i].source !== 'assistant').length;
      setProposal({ ...proposal, mappings: next });
      const placedNow = next.filter((m, i) => m.source === 'assistant' && proposal.mappings[i].source !== 'assistant');
      if (placedNow.length) {
        run((st, a, t) => recordAiSuggestion(st, a, {
          feature: 'census_mapping', model: MODEL_NAME,
          input: `${profileColumns(source.table, proposal, start).length} column headings and the shape of their values. No names, dates or numbers.`,
          output: `${placedNow.length} column${placedNow.length > 1 ? 's' : ''} placed: ${placedNow.map((m) => `${m.header || `column ${letter(m.index)}`} as ${FIELD_LABELS[m.field]}`).join(', ')}.`,
        }, t), undefined, { quiet: true });
        setAiPlaced({ record: latestAiRecord(store.state, actor.name)?.id, fields: Object.fromEntries(placedNow.map((m) => [m.index, m.field])) });
      }
      setAi((a) => ({ ...a, busy: false, status: 'available', message: placed ? `On-device AI suggested a field for ${placed} column${placed > 1 ? 's' : ''}. Check ${placed > 1 ? 'them' : 'it'} below.` : 'On-device AI could not place these columns. Choose fields yourself.' }));
    } catch {
      setAi((a) => ({ ...a, busy: false, message: 'On-device AI is not available right now. Choose fields yourself.' }));
    }
  };

  if (!source || !proposal || !result) {
    return (
      <Stack gap={3}>
        <FileDrop label="Import a census spreadsheet" accept=".xlsx,.csv,.tsv,.txt" acceptLabel="Excel (.xlsx) or CSV"
          hint="Any layout: title rows, split names, staff or member numbers, dates written any common way. The file is read in this browser and never uploaded."
          onSelect={onFiles} />
        {error ? <p className="issue issue--error" role="alert">{error}</p> : null}
        <TextArea label="Or paste rows" hint="Copy rows straight from Excel or a CSV, with or without the header row. You check how the columns are read before anything is added." rows={4}
          value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Name, Relationship, Sex, Date of birth\nJane Wairimu, Self, F, 12/04/1988\nPaul Wairimu, Husband, M, 03/09/1986'} />
        <Row><Button variant="secondary" icon="plus" disabled={!paste.trim()} onClick={() => { load('Pasted rows', parseDelimited(paste)); setPaste(''); }}>Read pasted rows</Button></Row>
      </Stack>
    );
  }

  const columns = proposal.mappings.filter((m) => m.header || m.sample.length);
  const unplaced = columns.filter((m) => m.source === 'none' && m.sample.length).length;
  const bodyRows = source.table.slice(proposal.headerRow + 1).filter((r) => r.some((c) => c?.trim())).length;
  return (
    <div className="census-import">
      <Stack gap={4}>
        <div>
          <h3 className="census-import__title">Check how {source.name === 'Pasted rows' ? 'the pasted rows are' : `${source.name} is`} read</h3>
          <p className="hint">{bodyRows} row{bodyRows === 1 ? '' : 's'} {proposal.headerRow >= 0 ? `under the header on row ${proposal.headerRow + 1}` : 'with no header row, so columns are read by their values'}. Change any column below; nothing is added until you confirm.</p>
        </div>
        <div className="table-scroll">
          <table className="simple-table census-map">
            <thead><tr><th>Column</th><th>Holds</th><th>Why</th></tr></thead>
            <tbody>
              {columns.map((m) => (
                <tr key={m.index}>
                  <td><strong>{m.header || `Column ${letter(m.index)}`}</strong><br /><small className="muted">{(m.field === 'dob' ? m.sample.slice(0, 2).map((v) => { const d = parseDate(v, proposal.dateOrder, Number(start.slice(0, 4))); return d ? date(d.iso) : v; }) : m.sample.slice(0, 2)).join(' · ') || 'Empty'}</small></td>
                  <td><SelectField aria-label={`What ${m.header || `column ${letter(m.index)}`} holds`} value={m.field} options={FIELD_OPTIONS}
                    onChange={(e) => setProposal({ ...proposal, mappings: setMapping(proposal.mappings, m.index, e.target.value as CensusField) })} /></td>
                  <td><Badge tone={SOURCE[m.source].tone}>{SOURCE[m.source].label}</Badge> <span className="census-map__reason">{m.reason}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {unplaced && ai.status !== 'unavailable' ? (
          <Row wrap>
            <Button variant="secondary" icon="lightbulb" disabled={ai.busy} onClick={askAi}>{ai.busy ? (ai.progress !== null && ai.progress < 1 ? `Downloading model ${Math.round(ai.progress * 100)}%` : 'Asking on-device AI…') : `Suggest the ${unplaced === 1 ? 'unplaced column' : `${unplaced} unplaced columns`} with on-device AI`}</Button>
            <span className="hint">Runs in this browser. It sees column headings and the shape of the values, never names or dates.{ai.status === 'downloadable' ? ' The first use downloads Chrome’s built-in model.' : ''}</span>
          </Row>
        ) : unplaced ? <p className="hint">Choose what each column marked Not placed holds, or leave it out.</p> : null}
        {ai.message ? <p className="hint" role="status">{ai.message}</p> : null}

        {result.lines.length ? (
          <div>
            <p className="census-import__count"><strong>{result.lines.length} {result.lines.length === 1 ? 'person' : 'people'}</strong> in {result.families} {result.families === 1 ? 'family' : 'families'} will be added.</p>
            <ul className="census-import__preview">
              {result.lines.slice(0, 6).map((l, i) => (
                <li key={i} className={l.relation === 'principal' ? '' : 'census-import__dep'}>{l.name} · {l.relation} · {l.sex} · {l.dob ? date(l.dob) : 'no date of birth'}</li>
              ))}
              {result.lines.length > 6 ? <li className="muted">and {result.lines.length - 6} more</li> : null}
            </ul>
          </div>
        ) : <Callout tone="warning" title="No one can be added yet">Choose which column holds the names (a full name, or first name and surname).</Callout>}
        {result.notes.length ? <Callout tone="info" title="Assumptions to check"><ul className="signal-list">{result.notes.map((n) => <li key={n}>{n}</li>)}</ul></Callout> : null}
        {result.skipped.length ? (
          <details className="breakdown">
            <summary>{result.skipped.length} row{result.skipped.length > 1 ? 's' : ''} left out</summary>
            <ul className="signal-list">{result.skipped.map((x) => <li key={x.row}>Row {x.row}: {x.reason}</li>)}</ul>
          </details>
        ) : null}

        <Row>
          <Button variant="primary" icon="plus" disabled={!result.lines.length} onClick={() => {
            if (aiPlaced.record) {
              const idx = Object.keys(aiPlaced.fields).map(Number);
              const kept = idx.filter((i) => proposal.mappings.find((m) => m.index === i)?.field === aiPlaced.fields[i]).length;
              run((st, a, t) => resolveAiSuggestion(st, a, aiPlaced.record!, kept === idx.length ? 'accepted' : kept ? 'edited' : 'rejected', `${kept} of ${idx.length} kept.`, t), undefined, { quiet: true });
              setAiPlaced({ fields: {} });
            }
            onAdd(result.lines); reset();
          }}>
            Add {result.lines.length} {result.lines.length === 1 ? 'person' : 'people'} to the census
          </Button>
          <Button variant="ghost" onClick={reset}>Cancel</Button>
        </Row>
      </Stack>
    </div>
  );
}
