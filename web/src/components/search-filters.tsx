// The filters read from a search question, as chips a person can open and change: tick or untick values,
// pick one, set a range or dates, add a filter the question did not mention, or remove one.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Checkbox, DateField, FilterChip, RadioGroup, SearchField, SelectField, TextField } from '../ui';
import { useLedger, useNow } from '../app/ledger';
import {
  FIELDS, blankFilter, choices, describe, fieldKind, fieldLabel, isBlank, valuesOf, withValues,
  type Entity, type Filter, type FilterField, type Op,
} from '../domain/nl-search';

/** Lists with more values than this get a box to narrow them. */
const SEARCHABLE = 8;

export function FilterBar({ entity, filters, onChange }: { entity: Entity; filters: Filter[]; onChange: (next: Filter[]) => void }) {
  const s = useLedger();
  const now = useNow();
  const [open, setOpen] = useState<number | 'add' | null>(null);
  const used = new Set(filters.map((f) => f.field));
  const addable = FIELDS[entity].filter((f) => !used.has(f));

  const close = () => {
    setOpen(null);
    // A filter left with nothing ticked restricts nothing, so it goes when its panel closes.
    if (filters.some((f) => isBlank(f, entity))) onChange(filters.filter((f) => !isBlank(f, entity)));
  };
  const put = (i: number, f: Filter) => onChange(filters.map((x, k) => (k === i ? f : x)));

  return (
    <>
      {filters.map((f, i) => {
        const d = describe(f, s, entity);
        return (
          <Anchor key={`${f.field}-${i}`} open={open === i} onClose={close} label={`${d.label} filter`}
            chip={<FilterChip label={d.label} value={d.value} onClick={() => (open === i ? close() : setOpen(i))} onClear={() => { setOpen(null); onChange(filters.filter((_, k) => k !== i)); }} />}>
            <Editor entity={entity} filter={f} onChange={(next) => put(i, next)} onDone={close} />
          </Anchor>
        );
      })}
      {addable.length ? (
        <Anchor open={open === 'add'} onClose={close} label="Add a filter"
          chip={<FilterChip label="Add filter" onClick={() => setOpen(open === 'add' ? null : 'add')} />}>
          <ul className="filter-pop__fields">
            {addable.map((field) => (
              <li key={field}><button type="button" onClick={() => { onChange([...filters, blankFilter(field, entity, s, now)]); setOpen(filters.length); }}>{fieldLabel(field, entity)}</button></li>
            ))}
          </ul>
        </Anchor>
      ) : null}
    </>
  );
}

/** A chip with a panel under it. Closes on Escape or a click elsewhere, and hands focus back to the chip. */
function Anchor({ chip, open, onClose, label, children }: { chip: ReactNode; open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const back = () => ref.current?.querySelector<HTMLButtonElement>('.bs-chip__main')?.focus();
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) closeRef.current(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); back(); } };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    // Keep the panel on screen when the chip sits near the right edge.
    const el = pop.current;
    if (el) {
      el.style.left = '0px';
      const over = el.getBoundingClientRect().right - (window.innerWidth - 16);
      if (over > 0) el.style.left = `${-over}px`;
      el.querySelector<HTMLElement>('input, select, button')?.focus();
    }
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <span className="filter-anchor" ref={ref}>
      {chip}
      {open ? <div className="filter-pop" role="dialog" aria-label={label} ref={pop}>{children}</div> : null}
    </span>
  );
}

function Editor({ entity, filter, onChange, onDone }: { entity: Entity; filter: Filter; onChange: (f: Filter) => void; onDone: () => void }) {
  switch (fieldKind(filter.field, entity)) {
    case 'many': return <ManyEditor entity={entity} filter={filter} onChange={onChange} onDone={onDone} />;
    case 'one': return <OneEditor entity={entity} filter={filter} onChange={onChange} onDone={onDone} />;
    case 'range': return <RangeEditor filter={filter} onChange={onChange} onDone={onDone} />;
    case 'dates': return <DatesEditor filter={filter} onChange={onChange} onDone={onDone} />;
    default: return <TextEditor filter={filter} onChange={onChange} onDone={onDone} />;
  }
}

/** Tick any number of values. Each tick applies straight away, so the results move as you choose. */
function ManyEditor({ entity, filter, onChange, onDone }: { entity: Entity; filter: Filter; onChange: (f: Filter) => void; onDone: () => void }) {
  const s = useLedger();
  const all = useMemo(() => choices(filter.field, entity, s), [filter.field, entity, s]);
  const [q, setQ] = useState('');
  // Ticks show at once; the search follows through the address bar a moment later.
  const [picked, setPicked] = useState(() => valuesOf(filter));
  useEffect(() => setPicked(valuesOf(filter)), [filter]);
  const shown = q.trim() ? all.filter((c) => c.label.toLowerCase().includes(q.trim().toLowerCase())) : all;
  const set = (values: string[]) => { setPicked(values); onChange(withValues(filter, values)); };
  const toggle = (v: string) => set(picked.includes(v) ? picked.filter((x) => x !== v) : [...picked, v]);
  return (
    <div className="filter-pop__body">
      {all.length > SEARCHABLE ? <SearchField placeholder={`Find ${fieldLabel(filter.field, entity).toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Narrow the list" /> : null}
      <div className="filter-pop__bulk">
        <span>{picked.length ? `${picked.length} of ${all.length} ticked` : 'None ticked: shows all'}</span>
        <button type="button" className="link-button" onClick={() => set([...new Set([...picked, ...shown.map((c) => c.value)])])}>Tick {q.trim() ? 'these' : 'all'}</button>
        <button type="button" className="link-button" disabled={!picked.length} onClick={() => set([])}>Clear</button>
      </div>
      <div className="filter-pop__list" role="group" aria-label={fieldLabel(filter.field, entity)}>
        {shown.map((c) => <Checkbox key={c.value} label={c.label} checked={picked.includes(c.value)} onChange={() => toggle(c.value)} />)}
        {!shown.length ? <p className="hint">Nothing matches “{q}”.</p> : null}
      </div>
      <div className="filter-pop__foot"><Button size="sm" onClick={onDone}>Done</Button></div>
    </div>
  );
}

function OneEditor({ entity, filter, onChange, onDone }: { entity: Entity; filter: Filter; onChange: (f: Filter) => void; onDone: () => void }) {
  const s = useLedger();
  const [v, setV] = useState(String(filter.value));
  useEffect(() => setV(String(filter.value)), [filter]);
  return (
    <div className="filter-pop__body">
      <RadioGroup name={`pick-${filter.field}`} label={fieldLabel(filter.field, entity)} value={v}
        options={choices(filter.field, entity, s).map((c) => ({ value: c.value, label: c.label }))}
        onChange={(next) => { setV(next); onChange({ field: filter.field, op: 'is', value: next }); }} />
      <div className="filter-pop__foot"><Button size="sm" onClick={onDone}>Done</Button></div>
    </div>
  );
}

const UNIT: Partial<Record<FilterField, { suffix?: string; prefix?: string; scale: number }>> = {
  lossRatio: { suffix: '%', scale: 100 }, amount: { prefix: 'KES', scale: 1 }, premium: { prefix: 'KES', scale: 1 },
  lives: { suffix: 'lives', scale: 1 }, age: { suffix: 'years', scale: 1 },
};
const OPS: { value: Op; label: string }[] = [
  { value: 'gt', label: 'More than' }, { value: 'gte', label: 'At least' }, { value: 'lt', label: 'Less than' }, { value: 'lte', label: 'At most' }, { value: 'between', label: 'Between' },
];

/** A number condition. Applied with the button or Enter, since half-typed numbers would jump the results about. */
function RangeEditor({ filter, onChange, onDone }: { filter: Filter; onChange: (f: Filter) => void; onDone: () => void }) {
  const u = UNIT[filter.field] ?? { scale: 1 };
  const show = (v: unknown) => (v === undefined || v === '' ? '' : String(Math.round(Number(v) * u.scale * 100) / 100));
  const [op, setOp] = useState<Op>(filter.op);
  const [a, setA] = useState(show(filter.value));
  const [b, setB] = useState(show(filter.value2 ?? filter.value));
  const num = (t: string) => (t.trim() === '' ? NaN : Number(t) / u.scale);
  const ok = Number.isFinite(num(a)) && num(a) >= 0 && (op !== 'between' || (Number.isFinite(num(b)) && num(b) >= 0));
  const apply = () => {
    if (!ok) return;
    const lo = num(a), hi = num(b);
    onChange(op === 'between' ? { field: filter.field, op, value: Math.min(lo, hi), value2: Math.max(lo, hi) } : { field: filter.field, op, value: lo });
    onDone();
  };
  const field = (label: string, v: string, set: (t: string) => void) => (
    <TextField label={label} type="number" inputMode="decimal" min={0} value={v} onChange={(e) => set(e.target.value)} prefix={u.prefix} suffix={u.suffix} />
  );
  return (
    <form className="filter-pop__body" onSubmit={(e) => { e.preventDefault(); apply(); }}>
      <SelectField label="Condition" value={op} onChange={(e) => setOp(e.target.value as Op)} options={OPS} />
      <div className="filter-pop__pair">
        {field(op === 'between' ? 'From' : 'Value', a, setA)}
        {op === 'between' ? field('To', b, setB) : null}
      </div>
      <div className="filter-pop__foot"><Button size="sm" type="submit" disabled={!ok}>Apply</Button></div>
    </form>
  );
}

function DatesEditor({ filter, onChange, onDone }: { filter: Filter; onChange: (f: Filter) => void; onDone: () => void }) {
  const before = filter.field === 'serviceDate';
  const [op, setOp] = useState<Op>(filter.op === 'lt' ? 'lt' : 'between');
  const [a, setA] = useState(String(filter.value));
  const [b, setB] = useState(String(filter.value2 ?? filter.value));
  const okDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const ok = okDate(a) && (op === 'lt' || okDate(b));
  const apply = () => {
    if (!ok) return;
    onChange(op === 'lt' ? { field: filter.field, op, value: a } : { field: filter.field, op, value: a < b ? a : b, value2: a < b ? b : a });
    onDone();
  };
  return (
    <form className="filter-pop__body" onSubmit={(e) => { e.preventDefault(); apply(); }}>
      {before ? <SelectField label="Condition" value={op} onChange={(e) => setOp(e.target.value as Op)} options={[{ value: 'between', label: 'Between' }, { value: 'lt', label: 'Before' }]} /> : null}
      <div className="filter-pop__pair">
        <DateField label={op === 'lt' ? 'Before' : 'From'} value={a} onChange={(e) => setA(e.target.value)} />
        {op === 'between' ? <DateField label="To" value={b} onChange={(e) => setB(e.target.value)} /> : null}
      </div>
      <div className="filter-pop__foot"><Button size="sm" type="submit" disabled={!ok}>Apply</Button></div>
    </form>
  );
}

function TextEditor({ filter, onChange, onDone }: { filter: Filter; onChange: (f: Filter) => void; onDone: () => void }) {
  const [t, setT] = useState(String(filter.value));
  return (
    <form className="filter-pop__body" onSubmit={(e) => { e.preventDefault(); onChange({ field: filter.field, op: 'is', value: t.trim().slice(0, 60) }); onDone(); }}>
      <TextField label="Name or number contains" value={t} onChange={(e) => setT(e.target.value)} />
      <div className="filter-pop__foot"><Button size="sm" type="submit">Apply</Button></div>
    </form>
  );
}
