import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, CircleAlert, Columns3, Download, FileSpreadsheet, Info, Loader2, Search, TriangleAlert, Upload } from 'lucide-react';
import { init, use } from 'echarts/core';
import { BarChart, HeatmapChart, LineChart, PieChart, ScatterChart } from 'echarts/charts';
import { AriaComponent, DataZoomComponent, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, VisualMapComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { api, apiUpload, apiUrl } from '../api';
import { Dialog, Empty, Field, Waiting } from '../rq/RqUi';
import { ND, exportSheet, num, plain } from './mrpModel';

use([BarChart, HeatmapChart, LineChart, PieChart, ScatterChart, AriaComponent, DataZoomComponent, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, VisualMapComponent, CanvasRenderer]);

export function Badge({ meta, children, title }) {
  if (!meta) return <span className="nd">{children || ND}</span>;
  const Icon = meta.icon;
  return <span className="rq-badge" style={{ '--c': meta.color }} title={title}>{Icon && <Icon size={13} aria-hidden="true"/>}{children || meta.label}</span>;
}

export function Notice({ tone = 'info', children, action }) {
  const Icon = tone === 'info' ? Info : tone === 'warning' ? TriangleAlert : CircleAlert;
  return <div className={`rq-banner ${tone} mrp-notice`} role="status"><Icon size={17} aria-hidden="true"/><div>{children}</div>{action}</div>;
}

// Número que sube hasta su valor; sin animación si el sistema pide menos movimiento.
export function Count({ value, format = item => num(item, 0) }) {
  const [shown, setShown] = useState(value);
  const last = useRef(0);
  useEffect(() => {
    const from = last.current;
    last.current = value;
    if (typeof value !== 'number' || from === value || document.querySelector('.reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(value); return undefined; }
    let frame;
    const start = performance.now();
    const step = time => { const part = Math.min(1, Math.max(0, time - start) / 600); setShown(from + (value - from) * (1 - (1 - part) ** 3)); if (part < 1) frame = requestAnimationFrame(step); };
    setShown(from);
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span aria-label={format(value)}>{format(shown)}</span>;
}

export function Ring({ value, label, hint, title, color = 'var(--mod)' }) {
  const size = 2 * Math.PI * 42;
  const part = value === null || value === undefined ? 0 : Math.max(0, Math.min(100, value));
  return <div className="mrp-ring" title={title}><svg viewBox="0 0 100 100" role="img" aria-label={`${label}: ${value === null || value === undefined ? 'sin datos' : `${num(value, 1)} %`}`}><circle cx="50" cy="50" r="42"/><circle cx="50" cy="50" r="42" className="fill" style={{ stroke: color, strokeDasharray: size, strokeDashoffset: size * (1 - part / 100), opacity: part ? 1 : 0 }}/>
    <text x="50" y="56">{value === null || value === undefined ? ND : `${num(value, 0)} %`}</text></svg><div><b>{label}</b><small>{hint}</small></div></div>;
}

export function Progress({ value }) {
  return value === null || value === undefined ? <span className="nd">{ND}</span> : <span className="mrp-progress" title={`${num(value, 0)} %`}><i><em style={{ width: `${Math.min(100, value)}%` }} className={value >= 100 ? 'full' : ''}/></i>{num(value, 0)} %</span>;
}

// Carga una ruta y la vuelve a pedir cuando cambia algo en el módulo. Una respuesta vieja nunca pisa a la nueva.
export function useLoad(path, version, fail) {
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const turn = useRef(0);
  const reload = useCallback(() => {
    const mine = ++turn.current;
    setState(previous => ({ ...previous, loading: true, error: '' }));
    return api(path).then(data => { if (mine === turn.current) setState({ data, loading: false, error: '' }); })
      .catch(error => { if (mine === turn.current) { setState(previous => ({ ...previous, loading: false, error: error.message })); fail?.(error); } });
  }, [path, fail]);
  useEffect(() => { reload(); return () => { turn.current += 1; }; }, [reload, version]);
  return { ...state, reload };
}

export function Loaded({ state, children }) {
  if (state.data) return children(state.data);
  if (state.error) return <Empty icon={CircleAlert} title="No se pudo cargar" text={state.error}><button type="button" className="secondary" onClick={state.reload}>Reintentar</button></Empty>;
  return <Waiting/>;
}

// ---------------------------------------------------------------- tabla dinámica: buscar, ordenar, agrupar, seleccionar y exportar
const PAGE = 50;

export function DataTable({ columns: every, rows, rowKey = 'id', name, search = true, groups, selection, onRow, empty = 'No hay datos para mostrar.', toolbar, initialSort, rowClass, placeholder = 'Buscar…' }) {
  const [text, setText] = useState('');
  const [sort, setSort] = useState(initialSort || null);
  const [page, setPage] = useState(0);
  const [group, setGroup] = useState('');
  const [busy, setBusy] = useState(false);
  // Se ve lo esencial; las columnas `more` aparecen con un clic. Buscar y exportar siempre usan todas.
  const key = `isamisa:mrp:columns:${name}`;
  const [wide, setWide] = useState(() => localStorage.getItem(key) === '1');
  const extra = every.filter(column => column.more).length;
  const columns = wide || !extra ? every : every.filter(column => !column.more || column.key === group);
  const read = (column, row) => (column.value ? column.value(row) : row[column.key]);

  const shown = useMemo(() => {
    const words = plain(text).split(/\s+/).filter(Boolean);
    let out = rows;
    if (words.length) out = rows.filter(row => {
      const line = plain(every.map(column => read(column, row)).join(' '));
      return words.every(word => line.includes(word));
    });
    if (sort) {
      const column = every.find(item => item.key === sort.key);
      if (column) out = [...out].sort((a, b) => {
        const x = read(column, a), y = read(column, b);
        const gone = value => value === null || value === undefined || value === '';
        if (gone(x) || gone(y)) return gone(x) - gone(y); // los vacíos siempre al final
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es', { numeric: true })) * (sort.down ? -1 : 1);
      });
    }
    return out;
  }, [rows, text, sort, every]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(0); }, [text, sort, group]);

  const grouped = useMemo(() => {
    if (!group) return null;
    const column = every.find(item => item.key === group);
    const map = new Map();
    for (const row of shown) {
      const label = read(column, row) || 'Sin dato';
      if (!map.has(label)) map.set(label, []);
      map.get(label).push(row);
    }
    return [...map].sort((a, b) => b[1].length - a[1].length);
  }, [group, shown, every]); // eslint-disable-line react-hooks/exhaustive-deps

  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const current = Math.min(page, pages - 1);
  const visible = shown.slice(current * PAGE, (current + 1) * PAGE);
  const selectable = selection ? shown.filter(row => !selection.can || selection.can(row)) : [];
  const all = selectable.length > 0 && selectable.every(row => selection.value.has(row[rowKey]));
  const toggle = keys => {
    const next = new Set(selection.value);
    const on = !keys.every(key => next.has(key));
    keys.forEach(key => (on ? next.add(key) : next.delete(key)));
    selection.onChange(next);
  };
  async function save() {
    setBusy(true);
    try { await exportSheet(name, every.filter(column => column.label && !column.skip), shown); } finally { setBusy(false); }
  }
  const sum = (column, list) => list.reduce((total, row) => total + (Number(read(column, row)) || 0), 0);

  return <div className="mrp-table">
    <div className="mrp-table-bar">
      {search && <label className="mrp-search"><Search size={16} aria-hidden="true"/><input type="search" value={text} onChange={event => setText(event.target.value)} placeholder={placeholder} aria-label="Buscar en la tabla"/></label>}
      {groups?.length > 0 && <label className="mrp-group">Agrupar por<select value={group} onChange={event => setGroup(event.target.value)}><option value="">Sin agrupar</option>
        {groups.map(key => <option key={key} value={key}>{every.find(column => column.key === key)?.label}</option>)}</select></label>}
      {toolbar}
      <span className="mrp-count">{num(shown.length, 0)} {shown.length === 1 ? 'fila' : 'filas'}</span>
      {extra > 0 && <button type="button" className={`secondary${wide ? ' on' : ''}`} aria-pressed={wide} onClick={() => { localStorage.setItem(key, wide ? '0' : '1'); setWide(!wide); }}><Columns3 size={15}/> {wide ? 'Ver lo esencial' : `Columnas +${extra}`}</button>}
      {name && <button type="button" className="secondary" onClick={save} disabled={busy || !shown.length}>{busy ? <Loader2 size={15} className="spin"/> : <FileSpreadsheet size={15}/>} Exportar</button>}
    </div>
    {!shown.length ? <Empty icon={Search} title={text ? 'Sin coincidencias' : empty} text={text ? 'Prueba con otra palabra o quita los filtros.' : ''}/> : <>
      <div className="table-wrap rq-table mrp-scroll" tabIndex={0} role="region" aria-label="Tabla de datos">
        <table>
          <thead><tr>
            {selection && !group && <th className="mrp-check"><input type="checkbox" className="rq-check" checked={all} disabled={!selectable.length} onChange={() => toggle(selectable.map(row => row[rowKey]))} aria-label="Seleccionar todas las filas filtradas"/></th>}
            {columns.map(column => <th key={column.key} className={column.num ? 'rq-num' : ''} aria-sort={sort?.key === column.key ? (sort.down ? 'descending' : 'ascending') : undefined}>
              {column.label && !column.plain ? <button type="button" title={column.help} onClick={() => setSort(old => (old?.key === column.key ? (old.down ? null : { key: column.key, down: true }) : { key: column.key, down: false }))}>
                {column.label}{sort?.key === column.key ? sort.down ? <ArrowDown size={12}/> : <ArrowUp size={12}/> : <ArrowUpDown size={12} className="idle"/>}</button> : column.label}
            </th>)}
          </tr></thead>
          <tbody>{grouped ? grouped.map(([label, list]) => <tr key={label} className="mrp-group-row">
            {columns.map((column, index) => <td key={column.key} className={column.num ? 'rq-num' : ''}>
              {column.key === group ? <b>{label}</b> : column.sum ? (column.format || num)(sum(column, list)) : index === 0 || (index === 1 && columns[0].key === group) ? `${num(list.length, 0)} filas` : ''}</td>)}
          </tr>) : visible.map(row => <tr key={row[rowKey]} className={`${onRow ? 'clickable' : ''} ${rowClass?.(row) || ''}`} onClick={onRow ? event => { if (!event.target.closest('button,input,a,label')) onRow(row); } : undefined}>
            {selection && <td className="mrp-check"><input type="checkbox" className="rq-check" checked={selection.value.has(row[rowKey])} disabled={selection.can && !selection.can(row)} onChange={() => toggle([row[rowKey]])} aria-label={`Seleccionar ${row.number || row.code || ''}`}/></td>}
            {columns.map(column => <td key={column.key} className={`${column.num ? 'rq-num' : ''} ${column.wide ? 'mrp-wide' : ''} ${column.skip ? 'mrp-do' : ''}`}>
              {column.render ? column.render(row) : column.format ? column.format(read(column, row)) : column.num ? num(read(column, row)) : read(column, row) || ND}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      {!group && pages > 1 && <nav className="mrp-pages" aria-label="Páginas">
        <button type="button" className="icon-button" onClick={() => setPage(current - 1)} disabled={!current} aria-label="Página anterior"><ChevronLeft size={17}/></button>
        <span>Página {current + 1} de {pages}</span>
        <button type="button" className="icon-button" onClick={() => setPage(current + 1)} disabled={current >= pages - 1} aria-label="Página siguiente"><ChevronRight size={17}/></button>
      </nav>}
    </>}
  </div>;
}

// ---------------------------------------------------------------- gráficos
const FONT = 'Montserrat, system-ui, sans-serif';
export const tip = extra => ({ confine: true, padding: [9, 12], backgroundColor: '#fff', borderColor: '#e3e9f0', textStyle: { fontFamily: FONT, color: '#17263a', fontSize: 12 }, ...extra });
export const axis = { label: { color: '#546478', fontSize: 11 }, line: { lineStyle: { color: '#eef2f6' } } };
export const safe = value => String(value ?? '').replace(/[&<>"]/g, sign => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[sign]));

export function Chart({ option, height = 260, label, onPick }) {
  const ref = useRef(null), chart = useRef(null), pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    chart.current = init(ref.current, null, { renderer: 'canvas' });
    chart.current.on('click', params => pick.current?.(params));
    const observer = new ResizeObserver(() => chart.current?.resize());
    observer.observe(ref.current);
    return () => { observer.disconnect(); chart.current?.dispose(); chart.current = null; };
  }, []);
  useEffect(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    chart.current?.setOption({ animation: !calm, aria: { enabled: true, label: { description: label } }, textStyle: { fontFamily: FONT }, ...option }, true);
  }, [option, label]);
  return <div ref={ref} style={{ height }} role="img" aria-label={label} className={onPick ? 'mrp-chart pick' : 'mrp-chart'}/>;
}

// ---------------------------------------------------------------- carga de Excel en dos pasos: validar y confirmar
export function ImportDialog({ title, subtitle, url, template, onClose, onDone, fields, form, ready = true, blockOnErrors = true, children, confirmLabel = 'Confirmar carga' }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const send = async confirm => {
    setBusy(confirm ? 'confirm' : 'check'); setProblem('');
    try {
      const body = new FormData();
      body.append('file', file);
      const extra = form ? form(confirm, preview) : null;
      if (extra) { Object.entries(extra).forEach(([key, value]) => { if (value !== null && value !== undefined && value !== '') body.append(key, value); }); body.append('confirm', String(confirm)); }
      const out = await apiUpload(`${url}${extra ? '' : `?confirm=${confirm}`}`, body);
      if (confirm) { onDone(out); onClose(); } else setPreview(out);
    } catch (error) { setProblem(error.message); }
    setBusy('');
  };
  const reset = next => { setFile(next); setPreview(null); setProblem(''); };
  const errors = preview?.error_count || 0;
  return <Dialog title={title} subtitle={subtitle} onClose={onClose} busy={Boolean(busy)} size="lg" footer={<>
    <a className="secondary" href={apiUrl(template)} download><Download size={15}/> Descargar plantilla</a>
    <span className="mrp-grow"/>
    <button type="button" className="secondary" onClick={() => send(false)} disabled={!file || !ready || Boolean(busy)}>{busy === 'check' ? <Loader2 size={15} className="spin"/> : <Search size={15}/>} {preview ? 'Validar otra vez' : 'Validar archivo'}</button>
    <button type="button" className="primary" onClick={() => send(true)} disabled={!preview || Boolean(busy) || (blockOnErrors && errors > 0)}>{busy === 'confirm' ? <Loader2 size={15} className="spin"/> : <Upload size={15}/>} {confirmLabel}</button>
  </>}>
    <div className="rq-form-stack">
      {fields?.(() => setPreview(null))}
      <label className={`mrp-drop${file ? ' ready' : ''}`} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if (event.dataTransfer.files[0]) reset(event.dataTransfer.files[0]); }}>
        <FileSpreadsheet size={26} aria-hidden="true"/><b>{file ? file.name : 'Selecciona o arrastra el Excel (.xlsx)'}</b>
        <small>{file ? 'Toca para elegir otro archivo' : 'Primero se valida; nada se guarda hasta que confirmes.'}</small>
        <input type="file" accept=".xlsx" onChange={event => { if (event.target.files[0]) reset(event.target.files[0]); event.target.value = ''; }}/>
      </label>
      {problem && <p className="rq-error" role="alert">{problem}</p>}
      {preview && <div className="rq-stack" aria-live="polite">
        {children?.(preview)}
        {errors > 0 && <Notice tone="danger"><b>{num(errors, 0)} {errors === 1 ? 'fila con error' : 'filas con error'}</b>
          <ul className="rq-error-detail">{preview.errors.slice(0, 15).map((error, index) => <li key={index}>Fila {error.row}{error.rq ? ` (${error.rq})` : ''}: {error.message}</li>)}</ul>
          {errors > 15 && <small>y {num(errors - 15, 0)} más.</small>}</Notice>}
      </div>}
    </div>
  </Dialog>;
}

export function Facts({ items }) {
  return <div className="mrp-facts">{items.filter(Boolean).map(([label, value, tone]) => <div key={label} className={tone || ''}><strong>{value}</strong><span>{label}</span></div>)}</div>;
}

// Formulario corto en ventana, con error visible dentro de ella.
export function ActionDialog({ title, subtitle, confirmLabel = 'Guardar', onSubmit, onClose, children, size = 'md', tone }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setProblem('');
    try { await onSubmit(); onClose(); } catch (error) { setProblem(error.message); setBusy(false); }
  }
  return <Dialog title={title} subtitle={subtitle} onClose={onClose} busy={busy} size={size}>
    <form className="rq-form-stack" onSubmit={submit}>
      {children}
      {problem && <p className="rq-error" role="alert">{problem}</p>}
      <div className="rq-dialog-foot inline"><button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancelar</button>
        <button type="submit" className={tone === 'danger' ? 'primary rq-danger' : 'primary'} disabled={busy}>{busy && <Loader2 size={15} className="spin"/>}{confirmLabel}</button></div>
    </form>
  </Dialog>;
}

export function ScopeFilters({ meta, value, onChange, children, warehouses = true }) {
  const set = patch => onChange({ ...value, ...patch });
  return <div className="mrp-filters">
    {warehouses && <Field label="Almacén"><select value={value.warehouse_id || ''} onChange={event => set({ warehouse_id: event.target.value })}><option value="">Todos los almacenes</option>
      {meta.warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>}
    <Field label="Línea"><select value={value.line || ''} onChange={event => set({ line: event.target.value })}><option value="">Todas las líneas</option>{meta.lines.map(item => <option key={item}>{item}</option>)}</select></Field>
    {meta.families.length > 0 && <Field label="Familia"><select value={value.family || ''} onChange={event => set({ family: event.target.value })}><option value="">Todas las familias</option>{meta.families.map(item => <option key={item}>{item}</option>)}</select></Field>}
    {children}
  </div>;
}

export function NoHistory({ data, ctx }) {
  return <Empty icon={Info} title="Aún no hay historial suficiente" text={data.first
    ? `El historial empieza hace muy poco. Se necesitan al menos ${data.min_days} días de despachos o consumos para calcular promedios confiables.`
    : 'Este análisis se calcula con los despachos y consumos. Carga los meses anteriores o espera a que se acumulen las atenciones del MRP.'}>
    {ctx.can('EXISTENCIAS') && <button type="button" className="primary" onClick={() => ctx.go('stock', { open: 'history' })}><Upload size={15}/> Cargar consumos históricos</button>}
  </Empty>;
}
