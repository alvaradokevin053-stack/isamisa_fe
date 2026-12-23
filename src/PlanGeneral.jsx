import React, { useEffect, useState } from 'react';
import { AlertTriangle, CalendarClock, Download, Eye, FileSpreadsheet, FileText, Layers, RefreshCw, X } from 'lucide-react';
import { formatAuditDate } from './auditReport';
import { createPlanPdf, downloadPlanExcel, fileBase, lineStatusLabel, loadPlanReport, scopeLabel } from './planExport';

const pctLabel = value => value == null ? '—' : `${Number(value).toLocaleString('es-PE', { maximumFractionDigits: 1 })} %`;
const qty = value => value == null ? '—' : Number(value).toLocaleString('es-PE', { maximumFractionDigits: 4 });
const money = (value, code) => {
  if (value == null) return '—';
  try {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: code || 'PEN', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${code} ${Number(value).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
};
const signed = (value, code) => value == null ? '—' : `${value > 0 ? '+' : ''}${money(value, code)}`;
const shortDate = value => value ? new Date(value).toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
const moneyOf = (metrics, code, field) => metrics?.money?.find(row => row.currency === code)?.[field] ?? null;
const dateTime = value => value ? new Date(value).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

// Qué incluye el resultado y si todavía puede completarse.
function scopeNote({ plan, scope }) {
  const missing = scope.lines_total - scope.lines_closed;
  const lines = count => count === 1 ? '1 línea' : `${count} líneas`;
  if (scope.complete) return 'Todas las líneas con stock están cerradas: este es el inventario general de la ubicación.';
  if (plan.status === 'ANULADO') return `Plan anulado: el resultado incluye solo ${lines(scope.lines_closed)} que llegaron a cerrarse.`;
  // En evaluación o cerrado ya no quedan líneas por contar: las que faltan quedaron fuera.
  if (['EVALUACION', 'CERRADO_PARCIAL', 'CERRADO'].includes(plan.status) || plan.expired) {
    return `Cierre parcial: ${lines(missing)} ${missing === 1 ? 'quedó' : 'quedaron'} sin contar. El resultado incluye solo las líneas cerradas.`;
  }
  return `Resultado progresivo: incluye solo las líneas cerradas. Se completa al cerrar ${missing === 1 ? 'la línea que falta' : `las ${missing} líneas que faltan`}.`;
}

// Inventario general de un plan: consolida las líneas cerradas en un solo resultado y se completa a medida que
// cierran. Se usa en el detalle del plan y en Inventariado.
export default function PlanGeneral({ planId, location, onOpenAudit, setError }) {
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState(null);
  const [failed, setFailed] = useState('');

  async function load() {
    setFailed('');
    try {
      setReport(await loadPlanReport(planId));
    } catch (error) {
      setFailed(error.message);
    }
  }
  useEffect(() => { setReport(null); load(); }, [planId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function run(kind) {
    setBusy(kind);
    try {
      if (kind === 'excel') await downloadPlanExcel(planId, location);
      else {
        const { doc, report: fresh } = await createPlanPdf(planId, location);
        if (kind === 'pdf') doc.save(`${fileBase(fresh)}.pdf`);
        else setPreview(URL.createObjectURL(doc.output('blob')));
      }
    } catch (error) {
      setError(`No se pudo generar el ${kind === 'excel' ? 'Excel' : 'PDF'} del inventario general: ${error.message}`);
    } finally {
      setBusy('');
    }
  }

  if (failed) return <div className="plan-general"><p className="plan-alert serious"><AlertTriangle size={16}/>{failed}</p></div>;
  if (!report) return <div className="plan-general"><div className="audit-empty-state plan-loading"><RefreshCw size={20}/><b>Consolidando el inventario general…</b></div></div>;

  const { plan, scope, totals } = report;
  const currencies = [...new Set([...scope.values.map(row => row.currency), ...totals.money.map(row => row.currency)])];
  const tone = scope.complete ? 'complete' : ['CERRADO_PARCIAL', 'ANULADO', 'EVALUACION'].includes(plan.status) || plan.expired ? 'partial' : 'progress';

  return <div className="plan-general">
    <div className="plan-general-head">
      <div>
        <span className={`plan-general-scope ${tone}`}><Layers size={14}/>{scopeLabel(report)}</span>
        <p>{scopeNote(report)}</p>
      </div>
      <div className="audit-toolbar-actions">
        <button type="button" className="secondary" disabled={Boolean(busy)} onClick={load}><RefreshCw size={16}/> Actualizar</button>
        <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => run('excel')}><FileSpreadsheet size={16}/>{busy === 'excel' ? 'Generando…' : 'Excel'}</button>
        <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => run('preview')}><Eye size={16}/>{busy === 'preview' ? 'Preparando…' : 'Ver PDF'}</button>
        <button type="button" className="primary" disabled={Boolean(busy)} onClick={() => run('pdf')}><Download size={16}/>{busy === 'pdf' ? 'Generando…' : 'PDF'}</button>
      </div>
    </div>

    {preview && <section className="plan-general-preview">
      <div><b>Informe del inventario general</b><button type="button" className="secondary compact-btn" onClick={() => setPreview(null)}><X size={14}/> Cerrar</button></div>
      <iframe title={`Inventario general ${plan.number}`} src={preview}/>
    </section>}

    <div className="plan-kpis plan-general-kpis">
      <div className="plan-kpi plan-kpi-main">
        <small>ERI general</small>
        <strong>{pctLabel(totals.eri)}</strong>
        <em>{totals.exact} exactos de {totals.counted} contados</em>
      </div>
      <div className="plan-kpi">
        <small>Cobertura de SKU</small>
        <strong>{scope.sku_closed}<span>/{scope.sku_planned}</span></strong>
        <em>{pctLabel(scope.sku_pct)} en líneas cerradas</em>
      </div>
      <div className="plan-kpi">
        <small>Diferencias</small>
        <strong>{totals.short + totals.over}</strong>
        <em>{totals.short} faltantes · {totals.over} sobrantes</em>
      </div>
      <div className="plan-kpi">
        <small>Líneas</small>
        <strong>{scope.lines_closed}<span>/{scope.lines_total}</span></strong>
        <em>{[scope.lines_counting && `${scope.lines_counting} en conteo`, scope.lines_missing && `${scope.lines_missing} sin contar`,
          scope.lines_without_stock && `${scope.lines_without_stock} sin stock`].filter(Boolean).join(' · ') || 'todas cerradas'}</em>
      </div>
    </div>

    <section className="plan-general-section">
      <h4 className="audit-subheading">Valorizado por moneda</h4>
      <div className="table-wrap audit-table plan-general-money"><table>
        <thead><tr><th>Moneda</th><th>Programado</th><th>Cobertura</th><th>Sistema contado</th><th>Físico</th><th>Faltantes</th><th>Sobrantes</th><th>Neto</th></tr></thead>
        <tbody>{currencies.map(code => {
          const coverage = scope.values.find(row => row.currency === code);
          const net = moneyOf(totals, code, 'net');
          return <tr key={code}>
            <td data-label="Moneda"><span className="audit-currency">{code}</span></td>
            <td data-label="Programado" className="audit-num">{money(coverage?.planned, code)}</td>
            <td data-label="Cobertura" className="audit-num">{pctLabel(coverage?.pct)}</td>
            <td data-label="Sistema contado" className="audit-num">{money(moneyOf(totals, code, 'system'), code)}</td>
            <td data-label="Físico" className="audit-num">{money(moneyOf(totals, code, 'physical'), code)}</td>
            <td data-label="Faltantes" className={`audit-num${moneyOf(totals, code, 'shortage') > 0 ? ' plan-text-bad' : ''}`}>{money(moneyOf(totals, code, 'shortage'), code)}</td>
            <td data-label="Sobrantes" className="audit-num">{money(moneyOf(totals, code, 'surplus'), code)}</td>
            <td data-label="Neto" className={`audit-num${net < 0 ? ' plan-text-bad' : ''}`}><b>{signed(net, code)}</b></td>
          </tr>;
        })}</tbody>
      </table></div>
    </section>

    <section className="plan-general-section">
      <div className="plan-general-section-head">
        <h4 className="audit-subheading">Detalle por línea</h4>
        {scope.first_cutoff && <small><CalendarClock size={14}/> Cada línea se compara con la base de stock vigente al iniciarla: cortes del {shortDate(scope.first_cutoff)} al {shortDate(scope.last_cutoff)}.</small>}
      </div>
      <div className="table-wrap audit-table plan-general-lines"><table>
        <thead><tr><th>#</th><th>Línea</th><th>Estado</th><th>Toma · gestor</th><th>Corte</th><th>Contados</th><th>ERI</th><th>Neto</th><th></th></tr></thead>
        <tbody>{report.lines.map(line => <tr key={line.id} className={line.official ? undefined : 'plan-general-out'}>
          <td data-label="#"><span className="plan-order-pos">{line.position}</span></td>
          <td data-label="Línea"><b>{line.family}</b>{line.recount && <small>Reconteo</small>}</td>
          <td data-label="Estado"><span className={`plan-line-state line-${line.status.toLowerCase()}`}>{lineStatusLabel(line.status)}</span>
            {line.closed_at && line.status === 'CERRADA' && <small>{shortDate(line.closed_at)}</small>}</td>
          <td data-label="Toma · gestor">{line.audit_number || '—'}{line.gestor && <small>{line.gestor}</small>}</td>
          <td data-label="Corte">{dateTime(line.cutoff)}</td>
          <td data-label="Contados">{line.metrics ? `${line.metrics.counted}/${line.metrics.planned}` : `0/${line.sku_count}`}</td>
          <td data-label="ERI">{line.official ? <b>{pctLabel(line.metrics?.eri)}</b> : <span className="muted">—</span>}</td>
          <td data-label="Neto" className="plan-line-value">{line.official
            ? currencies.map(code => moneyOf(line.metrics, code, 'net')).some(value => value)
              ? currencies.filter(code => moneyOf(line.metrics, code, 'net')).map(code => <div key={code}>{signed(moneyOf(line.metrics, code, 'net'), code)}</div>)
              : 'Sin diferencias'
            : <span className="muted">Fuera del resultado</span>}</td>
          <td className="plan-line-actions">{line.audit_id && onOpenAudit && ['CERRADA', 'EN_CONTEO'].includes(line.status) &&
            <button type="button" className="secondary compact-btn" onClick={() => onOpenAudit(line.audit_id)}>Ver toma</button>}</td>
        </tr>)}</tbody>
      </table></div>
    </section>

    <DifferencesByCurrency groups={report.differences} empty={totals.counted ? 'Sin diferencias en las líneas cerradas.' : 'Aún no hay líneas cerradas.'}/>
    <p className="plan-general-foot"><FileText size={13}/> Generado {formatAuditDate(report.generated_at)}</p>
  </div>;
}

const groupLabel = group => group.currency || 'Sin costo';
const count = (value, one, many) => `${value} ${value === 1 ? one : many}`;

// Principales diferencias, una lista por moneda: los montos de monedas distintas no se comparan entre sí.
function DifferencesByCurrency({ groups, empty }) {
  const [selected, setSelected] = useState(null);
  const group = groups.find(item => groupLabel(item) === selected) || groups[0];
  return <section className="plan-general-section">
    <div className="plan-general-section-head">
      <h4 className="audit-subheading">Principales diferencias por moneda</h4>
      {group && group.total > group.items.length && <small>{group.items.length} de {group.total} en {groupLabel(group)}; el Excel trae todas.</small>}
    </div>
    {!group ? <p className="muted plan-general-empty">{empty}</p> : <>
      {groups.length > 1 && <div className="audit-segmented plan-diff-tabs" role="tablist" aria-label="Moneda de las diferencias">
        {groups.map(item => <button key={groupLabel(item)} type="button" role="tab" aria-selected={item === group}
          className={item === group ? 'selected' : ''} onClick={() => setSelected(groupLabel(item))}>
          {groupLabel(item)}<span>{item.total}</span></button>)}
      </div>}
      <div className="plan-diff-summary">
        <b>{groupLabel(group)}</b>
        <span>{count(group.total, 'diferencia', 'diferencias')}</span>
        {group.currency ? <>
          <span className={group.shortage ? 'plan-text-bad' : ''}>{count(group.shortages, 'faltante', 'faltantes')} · {money(group.shortage ? -group.shortage : 0, group.currency)}</span>
          <span>{count(group.surpluses, 'sobrante', 'sobrantes')} · {signed(group.surplus, group.currency)}</span>
          <span className={group.net < 0 ? 'plan-text-bad' : ''}>Neto <b>{signed(group.net, group.currency)}</b></span>
        </> : <span>{count(group.shortages, 'faltante', 'faltantes')} · {count(group.surpluses, 'sobrante', 'sobrantes')} · sin costo para valorizar</span>}
      </div>
      <div className="table-wrap audit-table plan-general-diffs"><table>
        <thead><tr><th>Código</th><th>Descripción</th><th>Línea</th><th>Sistema</th><th>Físico</th><th>Diferencia</th><th>{group.currency ? `Valorizado ${group.currency}` : 'Valorizado'}</th></tr></thead>
        <tbody>{group.items.map(item => <tr key={`${item.code}-${item.line_position}-${item.location}`}>
          <td data-label="Código"><b>{item.code}</b>{item.location && <small>{item.location}</small>}</td>
          <td data-label="Descripción">{item.description}</td>
          <td data-label="Línea">{item.line_position}. {item.line_family}</td>
          <td data-label="Sistema" className="audit-num">{qty(item.system)}</td>
          <td data-label="Físico" className="audit-num">{qty(item.physical)}</td>
          <td data-label="Diferencia" className={`audit-num${item.difference < 0 ? ' plan-text-bad' : ''}`}><b>{item.difference > 0 ? '+' : ''}{qty(item.difference)}</b> {item.unit}</td>
          <td data-label="Valorizado" className={`audit-num${item.value < 0 ? ' plan-text-bad' : ''}`}>{item.value == null ? 'Sin costo' : signed(item.value, item.currency)}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}
