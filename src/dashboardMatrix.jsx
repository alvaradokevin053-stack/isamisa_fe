import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Columns3, Download, ExternalLink, X } from 'lucide-react';
import { auditStatus, closed, defaults, integer, money, monetaryList, monthLabel, percentage, plural, pp, stageOf } from './dashboardData';
import { eriTone, toneLabel } from './dashboardTheme';
import { ToneIcon, ToneLabel } from './dashboardUi';

const moneyColumns = [
  ['system','Valor sistema'],['physical','Valor físico'],['shortage','Faltantes'],
  ['surplus','Excedentes'],['absolute','Desviación absoluta'],['net','Desviación neta'],
];
const months = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const missing = '—';

// 'YYYY-MM-DD' (fecha calendario de Lima) → '07 nov 2026'.
function dayLabel(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
  return match ? `${match[3]} ${months[Number(match[2]) - 1]} ${match[1]}` : value || missing;
}

// Fecha y hora ISO (UTC) → '16 dic 2026, 09:42' en hora de Lima.
const limaClock = new Intl.DateTimeFormat('es-PE', { timeZone:'America/Lima', day:'2-digit', month:'numeric', year:'numeric',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
function dateTime(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  const part = Object.fromEntries(limaClock.formatToParts(date).map(item => [item.type, item.value]));
  return `${part.day} ${months[Number(part.month) - 1]} ${part.year}, ${part.hour}:${part.minute}`;
}

export function matrixColumns(scope, currency) {
  const metric = (label, key, format = integer) => ({ label, key, numeric:true, value:row => row.metrics[key], format });
  const monetary = (key, label) => ({ key, label:`${label} (${currency})`, numeric:true,
    value:row => row.metrics.money.find(entry => entry.currency === currency)?.[key], format:value => money(value, currency) });
  return [
    { key:'audit', label:'Auditoría', value:row => row.number },
    { key:'warehouse', label:'Almacén', value:row => scope.parents.get(row.warehouse_id) },
    { key:'subwarehouse', label:'Subalmacén', value:row => scope.children.get(row.subwarehouse_id) || 'Almacén principal' },
    { key:'date', label:'Última auditoría', value:row => row.date, format:dayLabel },
    { key:'prior', label:'ERI anterior', numeric:true, value:row => row.previous?.eri, format:value => percentage(value) },
    metric('ERI', 'eri', value => percentage(value)),
    { key:'variation', label:'Variación', numeric:true, value:row => row.variation, format:value => pp(value) },
    metric('SKU del alcance', 'sku_count'), metric('Líneas programadas', 'planned'), metric('Líneas contadas', 'counted'),
    metric('Líneas exactas', 'exact'), metric('Líneas con diferencia', 'differences'),
    ...moneyColumns.map(([key, label]) => monetary(key, label)),
    metric('Avance', 'progress', value => percentage(value)),
    { key:'status', label:'Estado', value:row => auditStatus(row.status) },
    { key:'auditor', label:'Auditor', value:row => row.responsible },
  ];
}

// Primera fila: etiquetas. `presentation` aplica los formatos de pantalla (PDF); sin él van los valores crudos (Excel).
export function matrixRows(rows, columns, presentation = false) {
  return [columns.map(column => column.label), ...rows.map(row => columns.map(column => {
    const value = column.value(row);
    return presentation && column.format ? column.format(value) : value ?? missing;
  }))];
}

const normalize = value => String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const defaultColumns = ['audit','warehouse','subwarehouse','date','eri','variation','differences','status'];
const pageSize = 10;
function formatted(column, row) {
  const value = column.value(row);
  if (column.format) return column.format(value);
  return value == null || value === '' ? missing : String(value);
}

function MatrixCell({ column, row, rules, selectLocation }) {
  const value = column.value(row);
  const label = formatted(column, row);
  if (column.key === 'eri') {
    const tone = eriTone(value, rules);
    const flagged = tone === 'critical' || tone === 'serious';
    return <span className="ii-matrix-eri" title={value == null ? 'Sin líneas contadas' : toneLabel[tone]}>
      {flagged && <ToneIcon tone={tone} size={16}/>}{label}
      {flagged && <span className="ii-sr-only"> ({toneLabel[tone].toLowerCase()})</span>}
    </span>;
  }
  if (column.key === 'variation') {
    const tone = value == null ? 'none' : value > 0 ? 'good' : value < 0 ? 'bad' : 'flat';
    return <span className="ii-matrix-delta" data-tone={tone}
      title={value == null ? 'Sin cierre anterior del mismo tipo' : undefined}>{label}</span>;
  }
  if (column.key === 'progress' && value != null) return <span className="ii-matrix-progress">
    <span aria-hidden="true"><span style={{ width:`${Math.min(100, Math.max(0, value))}%` }}/></span>{label}
  </span>;
  if ((column.key === 'warehouse' || column.key === 'subwarehouse') && selectLocation) {
    const place = column.key === 'subwarehouse' ? row.name || label : label;
    return <button type="button" className="ii-matrix-link" title={`Filtrar el dashboard por ${place}`}
      onClick={() => selectLocation(row, column.key)}>{label}</button>;
  }
  return label;
}

export function Matrix({ rows = [], columns = [], rules = defaults, open, exportVisible, selectLocation, downloading }) {
  const [expanded, setExpanded] = useState(false);
  const [visible, setVisible] = useState(defaultColumns);
  const [filters, setFilters] = useState({});
  const [sort, setSort] = useState({ key:'date', ascending:false });
  const [page, setPage] = useState(0);
  const menu = useRef(null);
  const id = useId();
  // El menú de columnas se cierra con Escape o al hacer clic fuera.
  useEffect(() => {
    if (!expanded) return undefined;
    const dismiss = event => {
      const node = menu.current;
      if (!node?.open) return;
      if (event.type === 'keydown' ? event.key !== 'Escape' : node.contains(event.target)) return;
      node.open = false;
      if (event.type === 'keydown') node.querySelector('summary')?.focus();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, [expanded]);

  const activeColumns = columns.filter(column => visible.includes(column.key));
  const sortingColumn = columns.find(column => column.key === sort.key);
  const searching = activeColumns.some(column => filters[column.key]);
  const filtered = rows.filter(row => activeColumns.every(column => !filters[column.key]
    || normalize(formatted(column, row)).includes(normalize(filters[column.key]))));
  if (sortingColumn) filtered.sort((left, right) => {
    const a = sortingColumn.value(left), b = sortingColumn.value(right);
    if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;
    const result = typeof a === 'number' ? a - b : String(a).localeCompare(String(b), 'es', { numeric:true });
    return sort.ascending ? result : -result;
  });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const pageRows = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const count = plural(rows.length, 'ubicación', 'ubicaciones');

  function toggle(key) {
    setVisible(current => current.includes(key) ? (current.length > 1 ? current.filter(column => column !== key) : current) : [...current, key]);
    setPage(0);
  }
  function sortBy(key) {
    setSort(current => ({ key, ascending:current.key === key ? !current.ascending : true }));
    setPage(0);
  }
  function search(key, value) {
    setFilters(current => ({ ...current, [key]:value }));
    setPage(0);
  }

  return <section className="ii-card ii-matrix" id="ii-matriz" aria-labelledby={`${id}-title`}>
    <header className="ii-card-head">
      <div>
        <h3 id={`${id}-title`}>Matriz de desempeño por ubicación</h3>
        <p>Última auditoría de cada ubicación frente a su cierre anterior del mismo tipo.</p>
      </div>
      <div className="ii-matrix-tools">
        {expanded ? <>
          <details className="ii-matrix-columns" ref={menu}>
            <summary className="ii-button"><Columns3 size={16} aria-hidden="true"/>Columnas</summary>
            <div className="ii-matrix-menu" role="group" aria-label="Columnas visibles">
              {columns.map(column => {
                const checked = visible.includes(column.key);
                return <label key={column.key}>
                  <input type="checkbox" checked={checked} disabled={checked && activeColumns.length === 1}
                    onChange={() => toggle(column.key)}/>{column.label}
                </label>;
              })}
              <button type="button" className="ii-link" onClick={() => { setVisible(defaultColumns); setPage(0); }}>
                Volver a las columnas iniciales
              </button>
            </div>
          </details>
          <button className="ii-button" type="button" disabled={downloading || !filtered.length}
            title="Descarga las ubicaciones filtradas con las columnas visibles"
            onClick={() => exportVisible(matrixRows(filtered, activeColumns))}><Download size={16} aria-hidden="true"/>Exportar Excel</button>
        </> : <span className="ii-matrix-count">{count}</span>}
        <button className="ii-button ii-primary ii-matrix-toggle" type="button" aria-expanded={expanded}
          aria-controls={`${id}-body`} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Ocultar la matriz' : 'Mostrar la matriz'}<ChevronDown size={16} aria-hidden="true"/>
        </button>
      </div>
    </header>
    <div className="ii-matrix-body" id={`${id}-body`} hidden={!expanded}>
      <div className="ii-table-scroll ii-matrix-scroll" tabIndex={0} role="region" aria-label="Matriz de desempeño por ubicación">
        <table className="ii-table ii-matrix-table">
          <thead><tr>
            {activeColumns.map(column => {
              const sorted = sort.key === column.key;
              return <th key={column.key} scope="col" className={column.numeric ? 'ii-num' : undefined}
                aria-sort={sorted ? (sort.ascending ? 'ascending' : 'descending') : undefined}>
                <button type="button" className="ii-matrix-sort" title={`Ordenar por ${column.label}`} onClick={() => sortBy(column.key)}>
                  {column.label}
                  {sorted && (sort.ascending ? <ArrowUp size={12} aria-hidden="true"/> : <ArrowDown size={12} aria-hidden="true"/>)}
                </button>
                <input className="ii-matrix-filter" type="search" aria-label={`Filtrar por ${column.label}`} placeholder="Filtrar"
                  maxLength={60} value={filters[column.key] || ''} onChange={event => search(column.key, event.target.value)}/>
              </th>;
            })}
            <th scope="col" className="ii-matrix-action">Detalle</th>
          </tr></thead>
          <tbody>
            {pageRows.map(row => <tr key={row.id}>
              {activeColumns.map((column, index) => {
                const Cell = index ? 'td' : 'th';
                return <Cell key={column.key} scope={index ? undefined : 'row'} className={column.numeric ? 'ii-num' : undefined}>
                  <MatrixCell column={column} row={row} rules={rules} selectLocation={selectLocation}/>
                </Cell>;
              })}
              <td className="ii-matrix-action">
                <button type="button" className="ii-button ii-matrix-view" aria-label={`Ver el detalle de la auditoría ${row.number}`}
                  onClick={() => open(row)}>Ver</button>
              </td>
            </tr>)}
            {!filtered.length && <tr className="ii-matrix-empty"><td colSpan={activeColumns.length + 1}>
              {rows.length ? <>Ninguna ubicación coincide con los filtros de la tabla.{' '}
                <button type="button" className="ii-link" onClick={() => { setFilters({}); setPage(0); }}>Limpiar los filtros de la tabla</button></>
                : 'No hay auditorías en esta selección. Amplía el periodo o quita algún filtro para ver la matriz.'}
            </td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="ii-matrix-foot">
        <span>{searching ? `${integer(filtered.length)} de ${count}` : count}{pages > 1 && ` · Página ${currentPage + 1} de ${pages}`}</span>
        {pages > 1 && <span className="ii-matrix-pages">
          <button type="button" className="ii-button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Anterior</button>
          <button type="button" className="ii-button" disabled={currentPage + 1 === pages} onClick={() => setPage(currentPage + 1)}>Siguiente</button>
        </span>}
      </footer>
    </div>
  </section>;
}

// Detalle de una auditoría en un diálogo modal. Recibe una fila de la matriz o una auditoría en curso.
export function AuditDetail({ audit, close, selectAudit, openAudit, rules = defaults }) {
  const dialog = useRef(null);
  const pressedOutside = useRef(false);
  const id = useId();
  useEffect(() => {
    const node = dialog.current;
    const opener = document.activeElement;
    if (!node.open) node.showModal();
    return () => {
      if (node.open) node.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  const metrics = audit.metrics || {};
  const eri = metrics.eri;
  const tone = eriTone(eri, rules);
  const stage = stageOf(audit.status);
  const activity = dateTime(audit.last_activity);
  const previous = audit.previous; // undefined cuando no viene de la matriz; null si no hay cierre anterior
  const preliminary = !closed(audit.status);
  const subtitle = [audit.name, audit.date && `${preliminary ? 'iniciada el' : 'cerrada el'} ${dayLabel(audit.date)}`].filter(Boolean).join(' · ');
  const facts = [
    ['Auditor', audit.responsible || missing],
    ['Estado', stage ? `Etapa ${stage.stage} de 4 · ${stage.label}` : auditStatus(audit.status)],
    ['Tipo de auditoría', audit.type || missing],
    ['Periodo', audit.period ? monthLabel(audit.period) : missing],
    ['ERI inicial', percentage(metrics.initial_eri)],
    previous === null && ['Cierre anterior', 'Sin cierre anterior del mismo tipo'],
    previous && ['ERI del cierre anterior', percentage(previous.eri)],
    previous && ['Variación', pp(audit.variation), audit.variation > 0 ? 'good' : audit.variation < 0 ? 'bad' : undefined],
    ['Líneas contadas', `${integer(metrics.counted)} de ${integer(metrics.planned)}`],
    ['Líneas con diferencia', integer(metrics.differences)],
    ['Desviación absoluta', monetaryList(metrics.money || [], 'absolute')],
    activity && ['Última actividad', activity],
  ].filter(Boolean);
  return <dialog className="ii-dialog" ref={dialog} aria-labelledby={`${id}-title`}
    onCancel={event => { event.preventDefault(); close(); }}
    onPointerDown={event => { pressedOutside.current = event.target === event.currentTarget; }}
    onClick={event => { if (pressedOutside.current && event.target === event.currentTarget) close(); }}>
    <div className="ii-dialog-body">
      <header className="ii-dialog-head">
        <div><h2 id={`${id}-title`}>{audit.number}</h2>{subtitle && <p>{subtitle}</p>}</div>
        <button type="button" className="ii-button ii-icon" aria-label="Cerrar el detalle" onClick={close}><X size={18} aria-hidden="true"/></button>
      </header>
      <div className="ii-dialog-eri">
        <div className="ii-dialog-eri-value"><span>ERI</span><strong>{percentage(eri)}</strong></div>
        <ToneLabel tone={eri == null ? 'info' : tone}>{eri == null ? 'Sin líneas contadas' : toneLabel[tone]}</ToneLabel>
        <span className="ii-dialog-target">Meta {rules.meta} %</span>
        {preliminary && <p className="ii-dialog-note">Resultado preliminar: la auditoría sigue en curso.</p>}
      </div>
      <dl>{facts.map(([label, value, valueTone]) => <div key={label}><dt>{label}</dt><dd data-tone={valueTone}>{value}</dd></div>)}</dl>
      <footer className="ii-dialog-actions">
        {selectAudit && <button className="ii-button" type="button" onClick={() => selectAudit(audit)}>Filtrar esta auditoría</button>}
        {openAudit && <button className="ii-button ii-primary" type="button" onClick={() => openAudit(audit)}>
          Abrir toma de inventario<ExternalLink size={15} aria-hidden="true"/>
        </button>}
      </footer>
    </div>
  </dialog>;
}
