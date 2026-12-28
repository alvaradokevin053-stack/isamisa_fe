import React, { useEffect, useState } from 'react';
import { ArrowLeft, Download, Eye, FileText, History, Layers, Paperclip, Search } from 'lucide-react';
import { api, apiUrl } from './api';
import { downloadAuditReconciliation } from './auditExcel';
import { auditEventDetails, createAuditPdf, formatAuditDate, isClosedAudit, loadAuditDocuments } from './auditReport';
import PlanGeneral from './PlanGeneral';
import { createPlanPdf, fileBase, scopeLabel } from './planExport';

const types = { GENERAL: 'General', PLAN: 'General por líneas', PARCIAL: 'Parcial', SELECTIVA: 'Selectiva' };

// Un plan por líneas figura como un solo inventario en cuanto cierra su primera línea; sus tomas de línea se
// consultan desde su inventario general.
function planScope(plan) {
  const total = plan.progress.lines_total - (plan.progress.lines_without_stock || 0);
  const closed = plan.progress.lines_closed ?? plan.progress.lines_done;
  return scopeLabel({ plan, scope: { lines_closed: closed, lines_total: total, complete: total > 0 && closed === total } });
}

function PlanHistoryDetail({ plan, location, onBack, onOpenAudit, setError }) {
  return <section className="audit-operation audit-history-detail plan-detail">
    <div className="audit-page-heading">
      <div>
        <button type="button" className="audit-back-link" onClick={onBack}><ArrowLeft size={15}/> Volver a Inventariado</button>
        <h2>{plan.number}</h2>
        <p>Inventario general por líneas · {location} · {plan.start_date.split('-').reverse().join('/')} – {plan.end_date.split('-').reverse().join('/')} · {plan.responsible}</p>
      </div>
    </div>
    <PlanGeneral planId={plan.id} location={location} setError={setError} onOpenAudit={onOpenAudit}/>
  </section>;
}
const pageSize = 25;
const number = new Intl.NumberFormat('es-PE');
const money = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function AuditHistoryDetail({ audit, warehouse, subwarehouse, onBack }) {
  const [documents, setDocuments] = useState(null);
  const [error, setError] = useState('');
  const [reportAction, setReportAction] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [exportingExcel, setExportingExcel] = useState(false);

  useEffect(() => {
    let active = true;
    loadAuditDocuments(audit.id).then(data => { if (active) setDocuments(data); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [audit.id]);

  useEffect(() => {
    if (!preview) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(preview);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [preview]);

  async function openPdf(action) {
    setError('');
    setReportAction(action);
    try {
      const pdf = await createAuditPdf(audit, warehouse, subwarehouse, documents);
      if (action === 'preview') setPreview(pdf.output('blob'));
      else pdf.save(`${audit.number}_informe.pdf`);
    } catch (err) {
      setError(`No se pudo generar el informe PDF: ${err.message}`);
    } finally {
      setReportAction('');
    }
  }

  async function exportExcel() {
    setError('');
    setExportingExcel(true);
    try {
      await downloadAuditReconciliation({ ...audit, closed_at: documents.summary.closed_at || audit.closed_at },
        documents.lines, warehouse, subwarehouse);
    } catch (err) {
      setError(`No se pudo generar el Excel conciliado: ${err.message}`);
    } finally {
      setExportingExcel(false);
    }
  }

  const summary = documents?.summary;
  const indicators = summary ? [['Contados', summary.counted], ['Exactos', summary.perfect_lines],
    ['Faltantes', summary.shortage_lines], ['Excedentes', summary.surplus_lines]] : [];
  const valuation = summary?.valuation?.by_currency || [];
  const linesById = new Map(documents?.lines.map(line => [line.id, line.snapshot_code]));
  const findingsById = new Map(documents?.findings.map(finding => [finding.id, finding.title]));

  return <section className="audit-operation audit-history-detail">
    <div className="audit-page-heading">
      <div>
        <button type="button" className="audit-back-link" onClick={onBack}><ArrowLeft size={15}/> Volver a Inventariado</button>
        <h2>{audit.number}</h2>
        <p>{warehouse?.name || 'Almacén'} · {subwarehouse?.name || 'Principal'} · {audit.period} · {types[audit.audit_type] || audit.audit_type} · {audit.responsible}</p>
        <p>Cierre {formatAuditDate(summary?.closed_at || audit.closed_at)}</p>
      </div>
      <div className="audit-toolbar-actions">
        <button type="button" className="secondary" disabled={Boolean(reportAction)} onClick={() => openPdf('preview')}><Eye size={16}/>{reportAction === 'preview' ? 'Preparando PDF…' : 'Ver PDF'}</button>
        <button type="button" className="primary" disabled={Boolean(reportAction)} onClick={() => openPdf('download')}><Download size={16}/>{reportAction === 'download' ? 'Generando PDF…' : 'Descargar PDF completo'}</button>
      </div>
    </div>
    {error && <div className="alert" role="alert">{error}</div>}
    {previewUrl && <section className="audit-history-section">
      <div className="audit-stage-heading"><h3>Informe de resultados</h3><button type="button" className="secondary compact-btn" onClick={() => setPreview(null)}>Cerrar vista previa</button></div>
      <iframe title={`Informe de inventario ${audit.number}`} src={previewUrl}/>
      <a className="secondary" href={previewUrl} download={`${audit.number}_informe.pdf`}><Download size={16}/> Descargar este PDF</a>
    </section>}
    {!documents && !error && <p role="status" className="muted">Consultando resultados y documentos…</p>}
    {summary && <>
      <div className="audit-kpis">
        {indicators.map(([label, value]) => <div className="audit-kpi" key={label}><span>{label}</span><strong>{number.format(value)}</strong></div>)}
        <div className="audit-kpi"><span>ERI</span><strong>{Number(summary.eri).toFixed(2)}%</strong></div>
      </div>
      <section className="audit-history-section">
        <h3>Valorización al cierre</h3>
        {valuation.length ? <div className="table-wrap audit-table audit-valuation-table"><table>
          <thead><tr><th>Moneda</th><th>Valor sistema</th><th>Valor físico</th><th>Diferencia neta</th><th>Faltantes</th><th>Excedentes</th></tr></thead>
          <tbody>{valuation.map(row => <tr key={row.currency}><td data-label="Moneda"><span className="audit-currency">{row.currency}</span></td>{['system_value', 'physical_value', 'difference_value', 'shortage_value', 'surplus_value'].map((field, index) => <td key={field} className="audit-num" data-label={['Valor sistema', 'Valor físico', 'Diferencia neta', 'Faltantes', 'Excedentes'][index]}>{row[field] == null ? '—' : money.format(row[field])}</td>)}</tr>)}</tbody>
        </table></div> : <p className="muted">No hay una valorización registrada.</p>}
      </section>
      <section className="audit-history-section">
        <div className="audit-stage-heading"><h3>Documentos y evidencias</h3><div className="audit-toolbar-actions">
          <button type="button" className="secondary" onClick={exportExcel} disabled={exportingExcel}><Download size={16}/>{exportingExcel?'Generando Excel…':'Descargar Excel conciliado'}</button>
        </div></div>
        {documents.evidence.length ? <ul className="audit-document-list">{documents.evidence.map(item => <li key={item.id}>
          <div><strong>{item.filename}</strong><small>{[linesById.get(item.audit_line_id), findingsById.get(item.finding_id), item.note].filter(Boolean).join(' · ') || 'Inventario'} · {formatAuditDate(item.created_at)}</small></div>
          <a className="secondary compact-btn" href={apiUrl(item.download_url)}><Paperclip size={14}/> Descargar</a>
        </li>)}</ul> : <p className="muted">No hay evidencias adjuntas.</p>}
      </section>
      <section className="audit-history-section"><h3>Trazabilidad</h3>
        {documents.events.length ? <div className="audit-event-list">{documents.events.map(event => <div key={event.id}>
          <span className="audit-event-dot"/><div><b>{event.action.replaceAll('_', ' ')}</b><p>{auditEventDetails(event.details)}</p>
            <small>{event.actor || audit.responsible} · {formatAuditDate(event.created_at)}</small></div>
        </div>)}</div> : <p className="muted">No hay eventos registrados.</p>}
      </section>
    </>}
  </section>;
}

export default function AuditHistory({ audits, warehouses, subwarehouses, onBack }) {
  const [filters, setFilters] = useState({ search: '', warehouse: '', subwarehouse: '', period: '', type: '' });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [plans, setPlans] = useState([]);
  const [summaries, setSummaries] = useState(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(null);

  useEffect(() => {
    let active = true;
    api('/api/audits/summaries').then(data => { if (active) setSummaries(new Map(data.map(row => [row.audit_id, row]))); })
      .catch(err => { if (active) setError(`No se pudieron consultar los indicadores: ${err.message}`); });
    api('/api/inventory-plans').then(data => { if (active) setPlans(data); })
      .catch(err => { if (active) setError(`No se pudieron consultar los planes por líneas: ${err.message}`); });
    return () => { active = false; };
  }, []);

  function changeFilter(event) {
    const { name, value } = event.target;
    setPage(1);
    setFilters(previous => ({ ...previous, [name]: value, ...(name === 'warehouse' && {subwarehouse: ''}) }));
  }

  const warehouseById = new Map(warehouses.map(warehouse => [warehouse.id, warehouse]));
  const subwarehouseById = new Map(subwarehouses.map(subwarehouse => [subwarehouse.id, subwarehouse]));

  const locationOf = row => `${warehouseById.get(row.warehouse_id)?.name || 'Almacén'}${subwarehouseById.get(row.subwarehouse_id) ? ` · ${subwarehouseById.get(row.subwarehouse_id).name}` : ''}`;

  async function downloadPdf(audit) {
    setError('');
    setDownloading(audit.key || audit.id);
    try {
      if (audit.kind === 'plan') {
        const { doc, report } = await createPlanPdf(audit.plan.id, locationOf(audit));
        doc.save(`${fileBase(report)}.pdf`);
        return;
      }
      const pdf = await createAuditPdf(audit, warehouseById.get(audit.warehouse_id), subwarehouseById.get(audit.subwarehouse_id));
      pdf.save(`${audit.number}_informe.pdf`);
    } catch (err) {
      setError(`No se pudo descargar el informe de ${audit.number}: ${err.message}`);
    } finally {
      setDownloading(null);
    }
  }

  const term = filters.search.trim().toLocaleLowerCase('es-PE');
  const planRows = plans.filter(plan => (plan.progress.lines_closed ?? plan.progress.lines_done) > 0).map(plan => ({
    kind: 'plan', key: `plan-${plan.id}`, id: plan.id, plan, number: plan.number, warehouse_id: plan.warehouse_id,
    subwarehouse_id: plan.subwarehouse_id, period: plan.start_date.slice(0, 7), audit_type: 'PLAN', responsible: plan.responsible,
    closed_at: plan.closed_at, created_at: plan.created_at, scope: planScope(plan),
    counted: plan.progress.counted, eri: plan.progress.eri
  }));
  // Las tomas de línea de un plan se consolidan en su inventario general.
  const closed = [...audits.filter(audit => isClosedAudit(audit) && !audit.plan_id), ...planRows];
  const periods = [...new Set(closed.map(audit => audit.period))].sort().reverse();
  const rows = closed.filter(audit => String(audit.number).toLocaleLowerCase('es-PE').includes(term)
    && (!filters.warehouse || String(audit.warehouse_id) === filters.warehouse)
    && (!filters.subwarehouse || String(audit.subwarehouse_id) === filters.subwarehouse)
    && (!filters.period || audit.period === filters.period)
    && (!filters.type || (audit.audit_type || 'GENERAL') === filters.type))
    .sort((a, b) => Date.parse(b.closed_at || b.created_at) - Date.parse(a.closed_at || a.created_at) || b.id - a.id);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pages);
  const offset = (currentPage - 1) * pageSize;

  if (selected) return <AuditHistoryDetail key={selected.id} audit={selected} warehouse={warehouseById.get(selected.warehouse_id)}
    subwarehouse={subwarehouseById.get(selected.subwarehouse_id)} onBack={() => setSelected(null)}/>;
  if (selectedPlan) return <PlanHistoryDetail plan={selectedPlan} location={locationOf(selectedPlan)} setError={setError}
    onBack={() => setSelectedPlan(null)} onOpenAudit={auditId => {
      const audit = audits.find(item => item.id === auditId);
      if (audit && isClosedAudit(audit)) setSelected(audit);
      else setError('Esa toma de línea sigue en curso: consúltala desde Toma de inventario.');
    }}/>;

  return <section className="audit-operation audit-history">
    <div className="audit-page-heading">
      <div className="audit-heading-main"><span className="audit-heading-icon"><History size={20}/></span><div><h2>Inventariado</h2><p>Inventarios cerrados; cada plan por líneas figura como un solo inventario general</p></div></div>
      <button type="button" className="secondary" onClick={onBack}><ArrowLeft size={15}/> Volver a tomas</button>
    </div>
    <div className="audit-history-filters">
      <label className="field"><span>N.º de inventario</span><div className="audit-history-search"><Search size={15}/><input type="search" name="search" value={filters.search} onChange={changeFilter} placeholder="Buscar código"/></div></label>
      <label className="field"><span>Almacén</span><select name="warehouse" value={filters.warehouse} onChange={changeFilter}>
        <option value="">Todos</option>{warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label className="field"><span>Subalmacén</span><select name="subwarehouse" value={filters.subwarehouse} onChange={changeFilter}>
        <option value="">Todos</option>{subwarehouses.filter(item => !filters.warehouse || String(item.warehouse_id) === filters.warehouse).map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
      </select></label>
      <label className="field"><span>Periodo</span><select name="period" value={filters.period} onChange={changeFilter}>
        <option value="">Todos</option>{periods.map(period => <option key={period}>{period}</option>)}
      </select></label>
      <label className="field"><span>Tipo de toma</span><select name="type" value={filters.type} onChange={changeFilter}>
        <option value="">Todos</option>{Object.entries(types).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
    </div>
    {error && <div className="alert" role="alert">{error}</div>}
    {rows.length ? <>
      <div className="table-wrap audit-table audit-history-table"><table>
        <thead><tr><th>N.º de inventario</th><th>Ubicación</th><th>Periodo</th><th>Fecha de cierre</th><th>Responsable</th><th>SKUs contados</th><th>ERI</th><th>Acciones</th></tr></thead>
        <tbody>{rows.slice(offset, offset + pageSize).map(audit => {
          const subwarehouse = subwarehouseById.get(audit.subwarehouse_id);
          if (audit.kind === 'plan') return <tr key={audit.key} className="audit-history-plan">
            <td data-label="N.º de inventario"><b><Layers size={14}/> {audit.number}</b><small>{audit.scope}</small></td>
            <td data-label="Ubicación">{warehouseById.get(audit.warehouse_id)?.name || '—'}<small>{subwarehouse?.name || 'Principal'}</small></td>
            <td data-label="Periodo">{audit.plan.start_date.slice(0, 7) === audit.plan.end_date.slice(0, 7) ? audit.period : `${audit.period} a ${audit.plan.end_date.slice(0, 7)}`}</td>
            <td data-label="Fecha de cierre">{audit.closed_at ? formatAuditDate(audit.closed_at) : 'En curso'}</td><td data-label="Responsable">{audit.responsible}</td>
            <td data-label="SKUs contados">{number.format(audit.counted || 0)}</td>
            <td data-label="ERI">{audit.counted ? <b className="audit-eri-value">{Number(audit.eri).toFixed(2)}%</b> : '—'}</td>
            <td className="audit-open-cell"><div className="audit-toolbar-actions">
              <button type="button" className="secondary compact-btn" onClick={() => setSelectedPlan(audit.plan)}><Eye size={15}/> Ver inventario</button>
              <button type="button" className="secondary compact-btn" aria-label={`Descargar PDF del inventario general ${audit.number}`}
                disabled={downloading !== null} onClick={() => downloadPdf(audit)}><FileText size={15}/>{downloading === audit.key ? 'Generando…' : 'PDF'}</button>
            </div></td>
          </tr>;
          const summary = summaries?.get(audit.id);
          return <tr key={audit.id}>
            <td data-label="N.º de inventario"><b>{audit.number}</b><small>{types[audit.audit_type] || 'General'}</small></td>
            <td data-label="Ubicación">{warehouseById.get(audit.warehouse_id)?.name || '—'}<small>{subwarehouse?.name || 'Principal'}</small></td>
            <td data-label="Periodo">{audit.period}</td><td data-label="Fecha de cierre">{formatAuditDate(audit.closed_at)}</td><td data-label="Responsable">{audit.responsible}</td>
            <td data-label="SKUs contados">{summary ? number.format(summary.counted) : summaries ? '0' : '—'}</td>
            <td data-label="ERI">{summary?.counted ? <b className="audit-eri-value">{Number(summary.eri).toFixed(2)}%</b> : '—'}</td>
            <td className="audit-open-cell"><div className="audit-toolbar-actions">
              <button type="button" className="secondary compact-btn" onClick={() => setSelected(audit)}><Eye size={15}/> Ver inventario</button>
              <button type="button" className="secondary compact-btn" aria-label={`Descargar PDF del inventario ${audit.number}`}
                disabled={downloading !== null} onClick={() => downloadPdf(audit)}><FileText size={15}/>{downloading === audit.id ? 'Generando…' : 'PDF'}</button>
            </div></td>
          </tr>;
        })}</tbody>
      </table></div>
      {pages > 1 && <div className="audit-toolbar-actions audit-history-pagination">
        <button type="button" className="secondary compact-btn" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Anterior</button>
        <span>Página {currentPage} de {pages}</span>
        <button type="button" className="secondary compact-btn" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Siguiente</button>
      </div>}
    </> : <div className="stock-empty">{closed.length ? 'No hay inventarios cerrados para los filtros seleccionados.' : 'Aún no hay inventarios cerrados.'}</div>}
  </section>;
}
