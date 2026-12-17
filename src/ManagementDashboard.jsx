import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Package } from 'lucide-react';
import { api, apiUrl } from './api';
import { auditStatus, defaultFilters, filterLabels, filterNames, integer, monetaryList, percentage, plural, pp, readRules,
  storeRules } from './dashboardData';
import { availableCurrencies, buildView, pickCurrency } from './dashboardModel';
import { buildAlerts, buildQuality, buildReading } from './dashboardInsights';
import { ChartCard, deviationChart, evolutionChart, heatmapChart, warehouseChart } from './dashboardCharts';
import { ExportMenu, FilterBar, RulesPopover } from './dashboardFilters';
import { ExecutiveSummary } from './dashboardSummary';
import { KpiRow } from './dashboardKpis';
import { SkuTable } from './dashboardSku';
import { OpenAudits } from './dashboardFollowUp';
import { AuditDetail, Matrix, matrixColumns, matrixRows } from './dashboardMatrix';
import { severity } from './dashboardTheme';
import './dashboard.css';

const endpoint = '/api/dashboard/management';
const emptyOptions = { warehouses: [], subwarehouses: [], periods: [], audits: [], categories: [], families: [], responsible: [], statuses: [], skus: [] };
const stamp = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' });
const secondary = ['audit_id', 'responsible', 'status', 'category', 'sku', 'outcome'];
// Cambiar alguno de estos filtros invalida la auditoría elegida.
const scopeKeys = ['warehouse_id', 'subwarehouse_id', 'period', 'period_from', 'period_to', 'status', 'responsible', 'family', 'category', 'sku'];

// Carga el endpoint con una pausa corta entre cambios y lo refresca cada minuto mientras la pestaña está visible.
// Convierte «98.3 %», «−1.2 pp», «−S/ 1,352.00» o «—» en un valor de celda numérico (o vacío) con su unidad.
const excelPattern = /^([+\-−]?)\s*(S\/|US\$)?\s*([\d,]+(?:\.\d+)?)\s*(%|pp)?$/;
function excelCell(text) {
  if (text == null || text === '—' || text === '') return { value: null, unit: '' };
  const match = String(text).trim().match(excelPattern);
  if (!match) return { value: text, unit: '' };
  const [, sign, currency, digits, suffix] = match;
  const value = Number(digits.replaceAll(',', '')) * (sign === '-' || sign === '−' ? -1 : 1);
  return { value, unit: currency || suffix || '' };
}

function useDashboard(filters, reload, onSynced) {
  const syncedRef = useRef(onSynced);
  syncedRef.current = onSynced;
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value != null)).toString();
  const [result, setResult] = useState({ data: null, key: null });
  const [failure, setFailure] = useState({ message: '', key: null });
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let controller;
    let active = true;
    async function load() {
      if (controller) return;
      controller = new AbortController();
      try {
        const data = await api(`${endpoint}?${query}`, { signal: controller.signal });
        if (active) {
          setResult({ data, key: query });
          setFailure({ message: '', key: null });
          syncedRef.current?.();
        }
      } catch (error) {
        if (active && error.name !== 'AbortError') setFailure({ message: error.message, key: query });
      } finally {
        controller = null;
        if (active) setBusy(false);
      }
    }
    setBusy(true);
    const debounce = setTimeout(load, 140);
    const timer = setInterval(() => { if (!document.hidden) load(); }, 60000);
    return () => { active = false; clearTimeout(debounce); clearInterval(timer); controller?.abort(); };
  }, [query, reload]);
  return { data: result.data, loading: busy || (result.key !== query && failure.key !== query),
    ready: result.key === query && failure.key !== query, error: failure.key === query ? failure.message : '' };
}

function ProductFocus({ product, canViewPhotos }) {
  const [photo, setPhoto] = useState(null);
  useEffect(() => {
    if (!canViewPhotos) return undefined;
    const controller = new AbortController();
    api(`/api/products/${product.product_id}/photos`, { signal: controller.signal })
      .then(photos => setPhoto(photos.find(row => row.is_primary) || photos[0] || null)).catch(() => {});
    return () => controller.abort();
  }, [product.product_id, canViewPhotos]);
  return <section className="ii-card ii-product" aria-label={`SKU ${product.code}`}>
    {photo ? <img src={apiUrl(`/api/product-photos/${photo.id}/file`)} alt={product.description}/>
      : <span aria-hidden="true"><Package size={28}/></span>}
    <div>
      <h3>{product.code} · {product.description}</h3>
      <p>{product.family} · con diferencias en {integer(product.differences ?? product.shortages + product.surpluses)} de {plural(product.audits, 'auditoría cerrada', 'auditorías cerradas')} ({percentage(product.recurrence)} de reincidencia).</p>
    </div>
  </section>;
}

export default function ManagementDashboard({ refreshToken, onSynced, openAudit, canViewPhotos }) {
  const [filters, setFilters] = useState(() => defaultFilters());
  const [refresh, setRefresh] = useState(0);
  const [chosenCurrency, setCurrency] = useState('');
  const [rules, setRules] = useState(readRules);
  const [detail, setDetail] = useState(null);
  const [exporting, setExporting] = useState('');
  const [exportError, setExportError] = useState('');
  const registry = useRef(new Map());
  const { data, loading, ready, error } = useDashboard(filters, refresh + (refreshToken || 0), onSynced);
  const options = data?.options || emptyOptions;
  const names = useMemo(() => filterNames(options, filters), [options, filters]);
  const currencies = useMemo(() => data ? availableCurrencies(data) : [], [data]);
  const currency = pickCurrency(currencies, chosenCurrency);
  const view = useMemo(() => data ? buildView(data, filters, rules, currency) : null, [data, filters, rules, currency]);
  const alerts = useMemo(() => view ? buildAlerts(data, view, rules, currency) : [], [data, view, rules, currency]);
  const reading = useMemo(() => view ? buildReading(data, view, rules, currency) : '', [data, view, rules, currency]);
  const quality = useMemo(() => view ? buildQuality(data, view, rules, currency, currencies) : [], [data, view, rules, currency, currencies]);
  const charts = useMemo(() => view ? {
    evolution: evolutionChart(view, rules), warehouses: warehouseChart(view, rules), heat: heatmapChart(view, rules),
    byWarehouse: deviationChart('warehouse', view), byFamily: deviationChart('family', view),
  } : null, [view, rules]);
  const columns = useMemo(() => view ? matrixColumns(view.scope, currency) : [], [view, currency]);
  const activeProduct = data?.products.find(row => row.code === filters.sku);
  const register = useCallback((id, title, capture) => {
    if (capture) registry.current.set(id, { title, capture });
    else registry.current.delete(id);
  }, []);

  function change(patch) {
    setFilters(current => {
      const next = { ...current, ...patch };
      const changed = key => key in patch && String(patch[key] ?? '') !== String(current[key] ?? '');
      if (changed('warehouse_id') && !('subwarehouse_id' in patch)) next.subwarehouse_id = '';
      if (changed('subwarehouse_id') && next.subwarehouse_id && Number(next.subwarehouse_id) && !('warehouse_id' in patch)) {
        const sub = options.subwarehouses.find(row => row.id === Number(next.subwarehouse_id));
        if (sub) next.warehouse_id = String(sub.warehouse_id);
      }
      if (scopeKeys.some(changed) && !('audit_id' in patch)) next.audit_id = '';
      if (changed('period') && next.period && !('period_from' in patch)) { next.period_from = ''; next.period_to = ''; }
      if (changed('audit_id') && next.audit_id) {
        const audit = options.audits.find(row => row.id === Number(next.audit_id));
        if (audit) {
          next.warehouse_id = String(audit.warehouse_id);
          next.subwarehouse_id = String(audit.subwarehouse_id || 0);
        }
      }
      return next;
    });
    setExportError('');
  }
  const saveRules = value => { storeRules(value); setRules(value); };

  // ---------- Exportaciones ----------
  const metadata = () => [
    ['Emisión', stamp.format(new Date())],
    ['Periodo', view.periodLabel],
    ['Ubicación', view.locationLabel],
    ['Moneda de visualización', currency],
    ...(names.family ? [[filterLabels.family, String(names.family)]] : []),
    ...secondary.filter(key => names[key]).map(key => [filterLabels[key], String(names[key])]),
    ['Fuente', 'Auditorías de inventario y bases vigentes de Data maestras'],
  ];
  const indicators = () => {
    const current = data.current;
    return [['Indicador', 'Resultado'],
      ['ERI', percentage(view.eri.current)], ['Variación frente al cierre anterior', pp(view.eri.variation)], ['Meta', percentage(rules.meta)],
      ['ERI inicial', percentage(view.eri.initial)], ['ERI tras conciliación', percentage(view.eri.reconciled)],
      ['Líneas programadas', integer(current.planned)], ['Líneas contadas', integer(current.counted)], ['Líneas exactas', integer(current.exact)],
      ['Líneas con faltante', integer(current.short)], ['Líneas con excedente', integer(current.over)], ['Líneas pendientes', integer(current.pending)],
      ['Avance', percentage(current.progress)], ['SKU contados', integer(current.audited_skus)], ['SKU en bases vigentes', integer(data.stock.sku_count)],
      ['Stock vigente', monetaryList(data.stock.money)], ['Faltantes', monetaryList(current.money, 'shortage')],
      ['Excedentes', monetaryList(current.money, 'surplus')], ['Desviación neta', monetaryList(current.money, 'net')],
      ['Desviación absoluta', monetaryList(current.money, 'absolute')],
      ['Cobertura valorizada', current.money.filter(row => row.coverage != null).map(row => `${row.currency} ${percentage(row.coverage)}`).join(' · ') || '—']];
  };
  const alertRows = () => alerts.map(alert => [severity[alert.severity]?.label || alert.severity, alert.title, alert.detail]);
  const openRows = () => view.openAudits.map(item => [item.number, item.name, item.responsible, `${item.stage} de 4 · ${item.stageLabel}`,
    item.progress ?? '—', item.daysOpen ?? '—', item.idleDays ?? '—', auditStatus(item.status)]);
  const openHead = ['Auditoría', 'Ubicación', 'Auditor', 'Etapa', 'Avance (%)', 'Días abierta', 'Días sin avance', 'Estado'];
  const skuHead = ['#', 'SKU', 'Descripción', 'Familia', 'Tipo', `Faltante (${currency})`, `Excedente (${currency})`, `Desviación (${currency})`, '% acum.', 'Auditorías con diferencia', 'Auditorías cerradas'];
  const skuRows = rows => rows.map(row => [row.rank, row.code, row.description, row.family, row.type === 'short' ? 'Faltante' : 'Excedente',
    row.short, row.over, row.absolute, row.cumulative, row.differences ?? '—', row.audits ?? '—']);
  // Las tablas de los gráficos traen texto formateado; en Excel se guardan como números y la unidad pasa al encabezado.
  const chartSheet = chart => {
    const { columns, rows } = chart.table;
    const parsed = rows.map(row => columns.map(column => excelCell(row.cells[column.key])));
    const head = columns.map((column, index) => {
      const units = new Set(parsed.map(row => row[index].unit).filter(Boolean));
      return units.size === 1 ? `${column.label} (${[...units][0]})` : column.label;
    });
    return [head, ...parsed.map(row => row.map(cell => cell.value))];
  };

  async function exportReport(type, visibleRows) {
    if (!view || !ready || exporting) return;
    setExporting(type === 'matrix' ? 'xlsx' : type);
    setExportError('');
    try {
      const { exportWorkbook, exportDashboardPdf } = await import('./dashboardExport');
      if (type === 'pdf') {
        const images = await Promise.all(Object.values(charts).map(async chart => {
          const entry = registry.current.get(chart.id);
          const image = entry ? await entry.capture().catch(() => null) : null;
          return { title: chart.title, image };
        }));
        await exportDashboardPdf({ title: 'Dashboard 360° de inventarios', metadata: metadata(), reading, indicators: indicators(),
          alerts: alertRows(), charts: images, tables: [
            { title: `SKU que explican la desviación (${currency})`, head: skuHead, body: skuRows(view.skus.rows.slice(0, 20)) },
            { title: 'Auditorías en curso', head: openHead, body: openRows() },
            { title: 'Matriz de desempeño por ubicación', ...(rows => ({ head: rows[0], body: rows.slice(1) }))(matrixRows(view.scope.matrix, columns, true)) },
          ] });
      } else if (type === 'matrix') {
        await exportWorkbook('ISAMISA_Matriz_gerencial', metadata(), [['Matriz', visibleRows]]);
      } else {
        const history = [['Periodo', 'Fecha', 'Auditoría', 'Ubicación', 'Auditor', 'Estado', 'Programadas', 'Contadas', 'Exactas', 'Con diferencia', 'ERI (%)', 'ERI inicial (%)', 'Avance (%)'],
          ...data.history.map(row => [row.period, row.date, row.number, view.scope.name(row), row.responsible, auditStatus(row.status),
            row.metrics.planned, row.metrics.counted, row.metrics.exact, row.metrics.differences, row.metrics.eri ?? '—', row.metrics.initial_eri ?? '—', row.metrics.progress ?? '—'])];
        await exportWorkbook('ISAMISA_Dashboard_360', metadata(), [
          ['Indicadores', indicators()],
          ['Evolución ERI', chartSheet(charts.evolution)],
          ['ERI por almacén', chartSheet(charts.warehouses)],
          ['Mapa de calor', chartSheet(charts.heat)],
          ['Desviación por almacén', chartSheet(charts.byWarehouse)],
          ['Desviación por familia', chartSheet(charts.byFamily)],
          ['SKU', [skuHead, ...skuRows(view.skus.rows)]],
          ['Auditorías en curso', [openHead, ...openRows()]],
          ['Alertas', [['Severidad', 'Alerta', 'Detalle'], ...alertRows()]],
          ['Matriz', matrixRows(view.scope.matrix, columns)],
          ['Histórico', history],
        ]);
      }
    } catch (failure) {
      setExportError(`No se pudo descargar el reporte. ${failure.message || ''}`.trim());
    } finally {
      setExporting('');
    }
  }

  const exportContext = view ? [`Periodo · ${view.periodLabel}`, `Ubicación · ${view.locationLabel}`, `Moneda · ${currency}`,
    ...secondary.filter(key => names[key]).map(key => `${filterLabels[key]} · ${names[key]}`)] : [];
  const card = (chart, className, children) => <ChartCard key={chart.id} chart={chart} onFilter={change} register={register}
    exportContext={exportContext} reportError={setExportError} className={className}>{children}</ChartCard>;

  return <div className="ii-dashboard">
    <div className="ii-toolbar">
      <p aria-live="polite">{loading ? 'Actualizando datos…' : ready ? `Actualizado ${stamp.format(new Date(data.updated_at))}` : 'Datos de auditorías de inventario'}</p>
      <div className="ii-toolbar-actions">
        <RulesPopover rules={rules} onSave={saveRules}/>
        <ExportMenu disabled={!ready || loading || Boolean(exporting)} busy={exporting} onExport={type => exportReport(type)}/>
      </div>
    </div>
    <FilterBar filters={filters} options={options} names={names} onChange={change} onReset={() => { setFilters(defaultFilters()); setExportError(''); }}
      currency={currency} currencies={currencies} onCurrency={setCurrency}/>
    {(error || exportError) && <div className="ii-notice ii-error" role="alert"><AlertCircle size={18} aria-hidden="true"/>{error || exportError}</div>}
    {!view && loading && <div className="ii-card ii-empty" role="status">Cargando el dashboard…</div>}
    {view && <>
      <ExecutiveSummary view={view} alerts={alerts} reading={reading} quality={quality} rules={rules} outcome={filters.outcome} onFilter={change}/>
      {activeProduct && <ProductFocus key={activeProduct.product_id} product={activeProduct} canViewPhotos={canViewPhotos}/>}
      <section className="ii-section" aria-labelledby="ii-sec-exactitud">
        <h2 id="ii-sec-exactitud">Exactitud</h2>
        <div className="ii-grid">
          {card(charts.evolution, 'ii-span-7')}
          {card(charts.warehouses, 'ii-span-5')}
          {card(charts.heat, 'ii-span-12', view.heatmap.reading && <p className="ii-chart-reading">{view.heatmap.reading}</p>)}
        </div>
      </section>
      <section className="ii-section" aria-labelledby="ii-sec-impacto">
        <h2 id="ii-sec-impacto">Impacto económico</h2>
        <KpiRow view={view}/>
        <div className="ii-grid">
          {card(charts.byWarehouse, 'ii-span-6')}
          {card(charts.byFamily, 'ii-span-6')}
        </div>
        <SkuTable view={view} onFilter={change} activeSku={filters.sku} rules={rules}/>
      </section>
      <section className="ii-section" aria-labelledby="ii-sec-seguimiento">
        <h2 id="ii-sec-seguimiento">Seguimiento</h2>
        <OpenAudits view={view} onOpen={setDetail}/>
        <Matrix rows={view.scope.matrix} columns={columns} rules={rules} open={row => setDetail({ ...row, name: view.scope.name(row) })}
          exportVisible={rows => exportReport('matrix', rows)} downloading={Boolean(exporting) || loading}
          selectLocation={(row, key) => change({ warehouse_id: String(row.warehouse_id), subwarehouse_id: key === 'subwarehouse' ? String(row.subwarehouse_id || 0) : '' })}/>
      </section>
    </>}
    {detail && <AuditDetail key={detail.id} audit={detail} rules={rules} close={() => setDetail(null)} openAudit={openAudit}
      selectAudit={row => { change({ ...view.scope.route(row), audit_id: String(row.id) }); setDetail(null); }}/>}
  </div>;
}
