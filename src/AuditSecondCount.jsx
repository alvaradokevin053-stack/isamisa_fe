import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, ArrowRight, Check, ChevronDown, CircleCheck, Clock, Gauge, Layers, ListChecks, MapPin,
  Repeat2, ScanLine, Search, Shuffle, TriangleAlert, Undo2, UserRound
} from 'lucide-react';
import { api } from './api';
import { AuditKpi, ExpandButton, FilterChips, PaginationControls } from './AuditControls';
import { ProgressMeter } from './AuditProgress';
import { isCountedQuantity } from './auditInputs';
import { formatAuditDate, reconciliationReasonLabel } from './auditReport';
import InventoryScanner from './InventoryScanner';
import { matchInventoryLabel } from './inventoryLabels';
import { ConfirmDialog, SettingsDialog } from './settingsUi';
import { useExpandedCount } from './useExpandedCount';

const PAGE_SIZE = 100;
const RESULTS = {
  pending: { label: 'Por contar', icon: Clock },
  matched: { label: 'Cuadra con el sistema', icon: CircleCheck },
  confirmed: { label: 'Confirma la diferencia', icon: Check },
  changed: { label: 'Cambia la cantidad', icon: Shuffle }
};
const FILTERS = [
  ['TODOS', 'Todos', () => true],
  ['pending', 'Por contar', row => row.result === 'pending'],
  ['matched', 'Cuadran', row => row.result === 'matched'],
  ['confirmed', 'Confirmadas', row => row.result === 'confirmed'],
  ['changed', 'Cambian', row => row.result === 'changed']
];
const quantity = value => Number(value).toLocaleString('es-PE', { maximumFractionDigits: 4 });
const signed = value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${quantity(Math.abs(value))}`;
const isInvalid = value => value !== '' && value != null && !(Number.isFinite(Number(value)) && Number(value) >= 0);
const products = count => `${count} ${count === 1 ? 'producto' : 'productos'}`;
// Evita restos binarios como 0.30000000000000004 al restar cantidades con decimales.
const subtract = (a, b) => Number((Number(a) - Number(b)).toFixed(6));
const tone = value => value < 0 ? 'negative' : value > 0 ? 'positive' : 'exact';

function secondCountResult(second, first, system) {
  if (!isCountedQuantity(second)) return 'pending';
  if (Number(second) === Number(system)) return 'matched';
  return Number(second) === Number(first) ? 'confirmed' : 'changed';
}

function buildRows(lines, drafts = new Map()) {
  return lines.filter(line => line.first_count_qty != null).map(line => {
    const draft = drafts.get(line.id);
    const second = draft?.quantity ?? line.second_count_qty ?? '';
    return { line, second, notes: draft?.notes ?? line.second_count_notes ?? '',
      result: secondCountResult(second, line.first_count_qty, line.system_qty) };
  });
}

const tally = rows => rows.reduce((totals, row) => ({ ...totals, [row.result]: totals[row.result] + 1 }),
  { pending: 0, matched: 0, confirmed: 0, changed: 0 });

function Difference({ value }) {
  return <b className={`stock-difference ${tone(value)}`}>{signed(value)}</b>;
}

function money(value, code) {
  return `${code || 'PEN'} ${value < 0 ? '−' : ''}${Math.abs(value).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ---------- Fila de contraste: sistema, primer conteo y segundo conteo ----------

function CompareRow({ row, saveState, selected, onChange, onCommit }) {
  const { line, second, notes, result } = row;
  const { label, icon: Icon } = RESULTS[result];
  const firstDifference = subtract(line.first_count_qty, line.system_qty);
  const finalDifference = result === 'pending' ? null : subtract(second, line.system_qty);
  const cost = line.snapshot_unit_cost;
  const details = [line.location_code && `Ubicación ${line.location_code}`, line.lot && `Lote ${line.lot}`].filter(Boolean).join(' · ');
  // Al cerrar, la nota del segundo conteo se añade a la observación: aquí se muestra solo la del primero.
  const firstNotes = String(line.notes || '').split('\n').filter(text => onChange || !text.startsWith('2.º conteo:')).join(' ');
  return <tr className={`second-row is-${result}${selected ? ' audit-row-selected' : ''}`}>
    <td data-label="Producto" className="second-product"><div><b>{line.snapshot_code}</b><span>{line.snapshot_description}</span>
      <small><Layers size={11}/>{line.snapshot_family || 'Sin línea'} · {line.snapshot_unit}</small>
      {details && <small><MapPin size={11}/>{details}</small>}</div></td>
    <td data-label="Sistema" className="audit-num second-qty">{quantity(line.system_qty)}</td>
    <td data-label="Primer conteo" className="second-first"><div><span className="second-qty">{quantity(line.first_count_qty)}</span><Difference value={firstDifference}/></div>
      {onChange && <small>{reconciliationReasonLabel(line.reason)}{line.condition === 'FALLADO' ? ' · Fallado' : ''}</small>}
      {firstNotes && <small className="second-note" title={firstNotes}>«{firstNotes}»</small>}</td>
    <td data-label="Segundo conteo" className="second-input">{onChange
      ? <><input id={`second-${line.id}`} type="number" inputMode="decimal" min="0" step="any" placeholder="—" value={second}
          aria-label={`Segundo conteo de ${line.snapshot_code}`} onChange={event => onChange(line, { quantity: event.target.value })}
          onBlur={() => onCommit(line)} onKeyDown={jumpToNext}/>
        <small className={`second-save ${saveState || ''}`} aria-live="polite">{{ saving: 'Guardando…', saved: 'Guardado', error: 'Sin guardar' }[saveState] || ''}</small></>
      : result === 'pending' ? <span className="audit-muted-value">—</span> : <span className="second-qty">{quantity(second)}</span>}</td>
    <td data-label="Diferencia final">{finalDifference == null ? <span className="audit-muted-value">—</span> : <><Difference value={finalDifference}/>
      {finalDifference !== 0 && cost != null && <small>{money(finalDifference * cost, line.snapshot_currency)}</small>}</>}</td>
    <td data-label="Resultado"><span className={`second-badge is-${result}`}><Icon size={13}/>{label}</span></td>
    <td data-label="Nota" className="second-notes">{onChange
      ? <input aria-label={`Nota del segundo conteo de ${line.snapshot_code}`} value={notes} maxLength={500} placeholder="Opcional"
          onChange={event => onChange(line, { notes: event.target.value })} onBlur={() => onCommit(line)}/>
      : notes || <span className="audit-muted-value">—</span>}</td>
  </tr>;
}

// Enter baja al siguiente producto y Shift+Enter sube, igual que en el primer conteo.
function jumpToNext(event) {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  const fields = [...document.querySelectorAll('.second-table input[id^="second-"]')];
  const target = fields[fields.indexOf(event.currentTarget) + (event.shiftKey ? -1 : 1)];
  if (!target) { event.currentTarget.blur(); return; }
  target.focus({ preventScroll: true });
  target.select();
  target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
}

function CompareTable({ rows, page, saving, selected, onChange, onCommit }) {
  return <div className="table-wrap audit-table second-table"><table>
    <thead><tr><th>Producto</th><th>Sistema</th><th>Primer conteo</th><th>Segundo conteo</th><th>Diferencia final</th><th>Resultado</th><th>Nota</th></tr></thead>
    <tbody>{rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(row => <CompareRow key={row.line.id} row={row} saveState={saving?.get(row.line.id)}
      selected={selected === row.line.id} onChange={onChange} onCommit={onCommit}/>)}
      {!rows.length && <tr className="audit-empty-row"><td colSpan="7"><div className="audit-empty-state"><Search size={22}/><b>No hay productos para mostrar.</b></div></td></tr>}
    </tbody></table></div>;
}

// ---------- Aviso con el botón y resultado para contrastar ----------

export function SecondCountPanel({ info, lines, readOnly, onStart, busy }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const rows = useMemo(() => info?.status === 'CERRADO' ? buildRows(lines) : [], [info?.status, lines]);
  if (info?.status === 'DISPONIBLE') {
    if (readOnly) return null;
    return <section className="second-offer" aria-label="Segundo conteo">
      <span className="audit-heading-icon"><Repeat2 size={19}/></span>
      <div><b>{info.differences === 1 ? '1 producto quedó con diferencia' : `${info.differences} productos quedaron con diferencia`}</b>
        <p>Cuéntalos otra vez para confirmar las cantidades. Puedes hacerlo hasta guardar la primera decisión de la conciliación.</p></div>
      <button type="button" className="primary" disabled={busy} onClick={onStart}><Repeat2 size={16}/> {busy ? 'Preparando…' : 'Realizar segundo conteo'}</button>
    </section>;
  }
  if (info?.status !== 'CERRADO') return null;
  const totals = tally(rows);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(rows.length / PAGE_SIZE)));
  return <section className="second-result" aria-label="Resultado del segundo conteo">
    <div className="second-result-head">
      <span className="audit-heading-icon"><ListChecks size={18}/></span>
      <div><b>Segundo conteo · {products(rows.length)}</b><small>{info.by} · {formatAuditDate(info.at)}</small></div>
      <div className="second-result-badges">{['matched', 'confirmed', 'changed'].filter(key => totals[key]).map(key => {
        const Icon = RESULTS[key].icon;
        return <span key={key} className={`second-badge is-${key}`}><Icon size={13}/>{totals[key]} {{ matched: totals[key] === 1 ? 'cuadra' : 'cuadran', confirmed: totals[key] === 1 ? 'confirmada' : 'confirmadas', changed: totals[key] === 1 ? 'cambia' : 'cambian' }[key]}</span>;
      })}</div>
      <button type="button" className="secondary compact-btn" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        {open ? 'Ocultar comparación' : 'Ver comparación'} <ChevronDown size={15} className={open ? 'is-open' : ''}/></button>
    </div>
    {open && <><CompareTable rows={rows} page={currentPage}/>
      <PaginationControls page={currentPage} pageSize={PAGE_SIZE} totalItems={rows.length} onPageChange={setPage} hideWhenSingle/></>}
  </section>;
}

// ---------- Pregunta al completar el primer conteo ----------

export function SecondCountPrompt({ info, lines, busy, onAccept, onDecline }) {
  // El diálogo se abre con el foco en «Cerrar»: se pasa a la respuesta principal.
  const accept = useRef(null);
  useEffect(() => { accept.current?.focus(); }, []);
  const differences = lines.map(line => subtract(line.physical_qty, line.system_qty)).filter(value => value !== 0);
  const shortages = differences.filter(value => value < 0).length;
  return <SettingsDialog title="¿Realizar el segundo conteo?" busy={busy} onClose={onDecline}
    description={`Primer conteo completo: ${info.differences === 1 ? '1 producto quedó' : `${info.differences} productos quedaron`} con diferencia.`}
    footer={<>
      <button type="button" className="secondary" disabled={busy} onClick={onDecline}>No, continuar</button>
      <button type="button" ref={accept} className="primary" disabled={busy} onClick={onAccept}><Repeat2 size={16}/> {busy ? 'Preparando…' : 'Sí, realizar segundo conteo'}</button>
    </>}>
    <div className="second-prompt-totals">
      <div className="is-short"><b>{shortages}</b><span>{shortages === 1 ? 'con faltante' : 'con faltantes'}</span></div>
      <div className="is-over"><b>{differences.length - shortages}</b><span>{differences.length - shortages === 1 ? 'con excedente' : 'con excedentes'}</span></div>
    </div>
    <p className="second-next">Contarás solo estos productos, con el detalle del primer conteo a la vista para contrastar.</p>
    <p className="second-next">Si eliges «No», continúas con la conciliación y podrás realizarlo desde allí, antes de tu primera decisión.</p>
  </SettingsDialog>;
}

// ---------- Etapa del segundo conteo ----------

export default function AuditSecondCount({ audit, info, lines, productById, readOnly, startExpanded = false, onReload, onCompleted, setError }) {
  const [drafts, setDrafts] = useState(() => new Map());
  const [saving, setSaving] = useState(() => new Map());
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('TODOS');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [dialog, setDialog] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  // Guardados en camino: antes de completar o cancelar se espera a que terminen.
  const pendingSaves = useRef(new Map());
  const completing = useRef(false);
  const latest = useRef(drafts);
  const { section, expanded, toggle, rememberField } = useExpandedCount(true, startExpanded);

  const rows = useMemo(() => buildRows(lines, drafts), [lines, drafts]);
  const totals = tally(rows);
  const counted = rows.length - totals.pending;
  const progress = rows.length ? counted / rows.length * 100 : 0;
  // Lo que quedó fuera del segundo conteo ya era exacto.
  const eri = matched => lines.length ? (lines.length - rows.length + matched) / lines.length * 100 : 0;
  // El filtro usa lo guardado, no lo que se escribe: así la fila no desaparece mientras se cuenta.
  const savedResults = useMemo(() => new Map(buildRows(lines).map(row => [row.line.id, row.result])), [lines]);
  const [frozen, setFrozen] = useState(savedResults);
  const chips = Object.fromEntries(FILTERS.map(([key]) => [key, key === 'TODOS' ? rows.length : totals[key]]));
  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    const test = FILTERS.find(([key]) => key === filter)[2];
    return rows.filter(row => test({ result: frozen.get(row.line.id) || 'pending' }) && (!term || [row.line.snapshot_code,
      row.line.snapshot_description, row.line.snapshot_family, row.line.location_code]
      .some(value => String(value || '').toLocaleLowerCase().includes(term))));
  }, [rows, search, filter, frozen]);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(visible.length / PAGE_SIZE)));

  useLayoutEffect(() => {
    const scroller = section.current?.querySelector('.second-table');
    if (scroller) scroller.scrollTop = 0;
  }, [currentPage, filter, search, section]);

  useLayoutEffect(() => {
    if (selected == null) return undefined;
    const frame = requestAnimationFrame(() => focusField(selected.id));
    return () => cancelAnimationFrame(frame);
  }, [selected]);

  function chooseFilter(value) {
    setFrozen(new Map(rows.map(row => [row.line.id, row.result])));
    setFilter(value);
    setPage(1);
    setSelected(null);
  }

  function change(line, patch) {
    const previous = latest.current.get(line.id) || { quantity: line.second_count_qty ?? '', notes: line.second_count_notes || '' };
    latest.current = new Map(latest.current).set(line.id, { ...previous, ...patch, dirty: true });
    setDrafts(latest.current);
    mark(line.id, '');
  }

  function itemOf(line) {
    const draft = latest.current.get(line.id);
    const value = draft ? draft.quantity : line.second_count_qty;
    return { line_id: line.id, quantity: isCountedQuantity(value) ? Number(value) : null, notes: draft?.notes ?? line.second_count_notes ?? '' };
  }

  const mark = (id, state) => setSaving(current => new Map(current).set(id, state));

  // Cada cantidad se guarda al salir del campo; los guardados de un mismo producto van en orden.
  function commit(line) {
    const draft = latest.current.get(line.id);
    if (!draft?.dirty) return;
    if (isInvalid(draft.quantity)) {
      mark(line.id, 'error');
      setError(`Ingresa una cantidad válida para ${line.snapshot_code}.`);
      return;
    }
    latest.current = new Map(latest.current).set(line.id, { ...draft, dirty: false });
    mark(line.id, 'saving');
    const item = itemOf(line);
    const previous = pendingSaves.current.get(line.id) || Promise.resolve();
    const request = previous.then(() => api(`/api/audits/${audit.id}/second-count`, { method: 'PUT', body: JSON.stringify({ lines: [item] }) }))
      // Si se volvió a editar mientras tanto, lo último todavía no está guardado.
      .then(() => { if (!latest.current.get(line.id)?.dirty) mark(line.id, 'saved'); })
      .catch(error => {
        // Sigue pendiente: se reintenta al volver a salir del campo y, en todo caso, al completar.
        const current = latest.current.get(line.id);
        latest.current = new Map(latest.current).set(line.id, { ...current, dirty: true });
        mark(line.id, 'error');
        setError(`No se pudo guardar el segundo conteo de ${line.snapshot_code}: ${error.message}`);
      });
    pendingSaves.current.set(line.id, request);
  }

  function goTo(line) {
    const index = rows.findIndex(row => row.line.id === line.id);
    setSearch('');
    setFilter('TODOS');
    setPage(Math.floor(index / PAGE_SIZE) + 1);
    // Un objeto nuevo cada vez: se vuelve a enfocar aunque sea el mismo producto y esté en otra página.
    setSelected({ id: line.id });
  }

  function scan(value) {
    const { line, error, missingCode } = matchInventoryLabel(value, lines, productById);
    if (missingCode) return `El producto ${missingCode} no está en esta toma.`;
    if (error) return error;
    if (line.first_count_qty == null) return `${line.snapshot_code} no tuvo diferencia en el primer conteo: no necesita un segundo conteo.`;
    setScanning(false);
    goTo(line);
    return '';
  }

  function review() {
    const invalid = rows.find(row => isInvalid(row.second));
    if (invalid) {
      setError(`Ingresa una cantidad válida para ${invalid.line.snapshot_code}.`);
      goTo(invalid.line);
      return;
    }
    const pending = rows.find(row => row.result === 'pending');
    if (pending) {
      goTo(pending.line);
      setError(`Aún no terminas el segundo conteo: ${totals.pending === 1 ? 'falta 1 producto' : `faltan ${totals.pending} productos`}.`);
      return;
    }
    setProblem('');
    setDialog('complete');
  }

  async function complete() {
    if (completing.current) return;
    completing.current = true;
    setBusy(true);
    setProblem('');
    try {
      await Promise.allSettled(pendingSaves.current.values());
      const result = await api(`/api/audits/${audit.id}/second-count/complete`, {
        method: 'POST', body: JSON.stringify({ lines: rows.map(row => itemOf(row.line)) })
      });
      await onCompleted(result);
    } catch (error) {
      setProblem(error.message);
      setBusy(false);
    } finally {
      completing.current = false;
    }
  }

  async function cancel() {
    await Promise.allSettled(pendingSaves.current.values());
    await api(`/api/audits/${audit.id}/second-count/cancel`, { method: 'POST' });
    setError('Segundo conteo cancelado. Se mantienen las cantidades guardadas del primer conteo.');
    await onReload();
  }

  const changed = rows.filter(row => row.result === 'changed');
  const editing = readOnly ? {} : { onChange: change, onCommit: commit };

  return <section className={`audit-stage second-stage${expanded ? ' is-expanded' : ''}`} ref={section} onFocus={rememberField}>
    <div className="audit-stage-heading">
      <div className="audit-heading-main"><span className="audit-heading-icon"><Repeat2 size={19}/></span>
        <div><h3>{expanded ? `Segundo conteo · ${audit.number}` : 'Segundo conteo'}</h3>
          {!expanded && <p>Solo los productos con diferencia. Cada cantidad se guarda al salir del campo.</p>}</div></div>
      <div className="audit-toolbar-actions">
        {!readOnly && <>
          <button type="button" className="secondary audit-scan-button" onClick={() => setScanning(true)}><ScanLine size={16}/> Escanear</button>
          <button type="button" className="secondary" onClick={() => setDialog('cancel')}><Undo2 size={16}/> Cancelar segundo conteo</button>
        </>}
        <ExpandButton expanded={expanded} onToggle={toggle}/>
      </div>
    </div>
    <div className="second-origin">
      {info.first_at && <span><UserRound size={14}/>Primer conteo: <b>{info.first_by || audit.responsible}</b> · {formatAuditDate(info.first_at)}</span>}
      <span><UserRound size={14}/>Segundo conteo: <b>{info.by}</b> · desde {formatAuditDate(info.at)}</span>
    </div>
    <div className="audit-kpis">
      <AuditKpi icon={ListChecks} label="Contados" value={`${counted} / ${rows.length}`} meter={progress} announce/>
      <AuditKpi icon={CircleCheck} label="Cuadran con el sistema" value={totals.matched} tone="good"/>
      <AuditKpi icon={AlertCircle} label="Diferencia confirmada" value={totals.confirmed} tone="bad"/>
      <AuditKpi icon={Shuffle} label="Cambian la cantidad" value={totals.changed} tone="warn"/>
      <AuditKpi icon={Gauge} label="ERI: primer conteo → ahora" value={`${eri(0).toFixed(1)}% → ${eri(totals.matched).toFixed(1)}%`}/>
    </div>
    <div className="audit-count-tools"><div className="product-search"><Search size={17}/><input value={search} aria-label="Buscar en el segundo conteo"
      placeholder="Buscar código, descripción, línea o ubicación" onChange={event => { setSearch(event.target.value); setPage(1); setSelected(null); }}/></div>
      <span className="audit-count-chip">{products(visible.length)}</span></div>
    <FilterChips label="Filtrar productos del segundo conteo" filters={FILTERS} value={filter} counts={chips} onChange={chooseFilter}/>
    <CompareTable rows={visible} page={currentPage} saving={saving} selected={selected?.id} {...editing}/>
    <PaginationControls page={currentPage} pageSize={PAGE_SIZE} totalItems={visible.length} onPageChange={setPage} hideWhenSingle/>
    {!readOnly && <div className="audit-action-footer audit-sticky-footer">
      <div className="audit-footer-status">
        <div className="audit-footer-figure"><b>{counted}</b><small>de {rows.length}</small></div>
        <div className="audit-footer-text"><ProgressMeter className="audit-footer-meter" value={progress} aria-hidden="true"/>
          <span>{totals.pending ? `${products(totals.pending)} por contar` : 'Segundo conteo completo'}</span></div>
      </div>
      <button type="button" className="primary" onClick={review}>Guardar y actualizar cantidades <ArrowRight size={16}/></button>
    </div>}
    {scanning && <InventoryScanner onScan={scan} onClose={() => setScanning(false)} subtitle="Solo productos con diferencia"/>}
    {dialog === 'cancel' && <ConfirmDialog title="Cancelar segundo conteo" danger confirmLabel="Descartar segundo conteo"
      message={`Se descartan ${counted === 1 ? 'la cantidad registrada' : `las ${counted} cantidades registradas`} en el segundo conteo. La toma sigue con el primer conteo.`}
      onConfirm={cancel} onClose={() => setDialog('')}/>}
    {dialog === 'complete' && <SettingsDialog title="Guardar segundo conteo" busy={busy} onClose={() => setDialog('')}
      description="Las cantidades del segundo conteo reemplazan a las del primero. Este paso no se puede deshacer."
      footer={<><button type="button" className="secondary" disabled={busy} onClick={() => setDialog('')}>Seguir revisando</button>
        <button type="button" className="primary" disabled={busy} onClick={complete}>{busy ? 'Guardando…' : 'Guardar y actualizar'}</button></>}>
      <ul className="second-summary">
        <li className="is-matched"><b>{totals.matched}</b><span>{totals.matched === 1 ? 'cuadra' : 'cuadran'} con el sistema: ya no {totals.matched === 1 ? 'tendrá' : 'tendrán'} diferencia</span></li>
        <li className="is-confirmed"><b>{totals.confirmed}</b><span>{totals.confirmed === 1 ? 'confirma' : 'confirman'} la misma diferencia del primer conteo</span></li>
        <li className="is-changed"><b>{totals.changed}</b><span>{totals.changed === 1 ? 'cambia' : 'cambian'} de cantidad y {totals.changed === 1 ? 'sigue' : 'siguen'} con diferencia</span></li>
      </ul>
      <p className="second-eri">ERI de la toma: <b>{eri(0).toFixed(1)}%</b> <ArrowRight size={14}/> <b>{eri(totals.matched).toFixed(1)}%</b></p>
      {changed.length > 0 && <div className="second-warning"><TriangleAlert size={17}/><div>
        <b>Los dos conteos no coinciden. Conviene revisar antes de guardar:</b>
        <ul>{changed.slice(0, 5).map(({ line, second }) => <li key={line.id}><b>{line.snapshot_code}</b> sistema {quantity(line.system_qty)} · primero {quantity(line.first_count_qty)} · segundo {quantity(second)}</li>)}</ul>
        {changed.length > 5 && <span>y {changed.length - 5} más en el filtro «Cambian».</span>}</div></div>}
      <p className="second-next">Después continúas con la conciliación.</p>
      {problem && <p className="settings-error" role="alert">{problem}</p>}
    </SettingsDialog>}
  </section>;
}

function focusField(id) {
  const field = document.getElementById(`second-${id}`);
  field?.scrollIntoView({ block: 'center', inline: 'nearest' });
  field?.focus({ preventScroll: true });
}
