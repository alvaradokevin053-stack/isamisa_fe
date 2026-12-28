import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Monitor, Package, X } from 'lucide-react';
import { api, apiUrl } from './api';
import { auditStatus, defaultFilters, filterLabels, filterNames, integer, monetaryList, percentage, plural, pp, readRules,
  storeRules } from './dashboardData';
import { availableCurrencies, buildView, pickCurrency } from './dashboardModel';
import { buildAlerts, buildReading } from './dashboardInsights';
import { ChartCard, deviationChart, evolutionChart, heatmapChart, renderChartImage, warehouseChart } from './dashboardCharts';
import { ExportMenu, RulesPopover } from './dashboardFilters';
import { DecisionList, LiveClock, OverviewKpis } from './dashboardOverview';
import { ScopeFilters } from './dashboardScope';
import { ControlTable, controlRows, locationTree } from './dashboardControl';
import { SkuTable } from './dashboardSku';
import { OpenAudits } from './dashboardFollowUp';
import { AuditDetail, Matrix, matrixColumns, matrixRows } from './dashboardMatrix';
import { eriTone, severity } from './dashboardTheme';
import { copySummaryImage, downloadReportPdf, shareReport } from './reportExport';
import './dashboard.css';

const DashboardTv = lazy(() => import('./DashboardTv'));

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
    ready: result.key === query && failure.key !== query, error: failure.key === query ? failure.message : '', failed: Boolean(failure.message) };
}

// Vista de toda la empresa para el selector de ubicación. Con una ubicación elegida, la API solo trae esa
// ubicación; el selector pide aparte la vista general (mismo periodo y filtros) para mostrar el ERI de todos.
function useGeneralData(filters, data, reload) {
  const byLocation = Boolean(filters.warehouse_id || filters.subwarehouse_id);
  const general = { ...filters, warehouse_id: '', subwarehouse_id: '', audit_id: '' };
  const query = new URLSearchParams(Object.entries(general).filter(([, value]) => value !== '' && value != null)).toString();
  const [snapshot, setSnapshot] = useState({ key: null, data: null });
  const cached = useRef(snapshot);
  cached.current = snapshot;
  useEffect(() => {
    if (!byLocation) { if (data) setSnapshot({ key: query, data }); return undefined; }
    if (cached.current.key === query && !reload) return undefined;
    const controller = new AbortController();
    api(`${endpoint}?${query}`, { signal: controller.signal }).then(result => setSnapshot({ key: query, data: result })).catch(() => {});
    return () => controller.abort();
  }, [byLocation, query, data, reload]);
  return byLocation ? snapshot.data : data;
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
  const [exportNotice, setExportNotice] = useState('');
  const [tv, setTv] = useState(false);
  const { data, loading, ready, error, failed } = useDashboard(filters, refresh + (refreshToken || 0), onSynced);
  const options = data?.options || emptyOptions;
  const names = useMemo(() => filterNames(options, filters), [options, filters]);
  const currencies = useMemo(() => data ? availableCurrencies(data) : [], [data]);
  const currency = pickCurrency(currencies, chosenCurrency);
  const view = useMemo(() => data ? buildView(data, filters, rules, currency) : null, [data, filters, rules, currency]);
  const alerts = useMemo(() => view ? buildAlerts(data, view, rules, currency) : [], [data, view, rules, currency]);
  const reading = useMemo(() => view ? buildReading(data, view, rules, currency) : '', [data, view, rules, currency]);
  const charts = useMemo(() => view ? {
    evolution: evolutionChart(view, rules), warehouses: warehouseChart(view, rules), heat: heatmapChart(view, rules),
    byWarehouse: deviationChart('warehouse', view), byFamily: deviationChart('family', view),
  } : null, [view, rules]);
  const columns = useMemo(() => view ? matrixColumns(view.scope, currency) : [], [view, currency]);
  const control = useMemo(() => controlRows(data, view, rules), [data, view, rules]);
  const generalData = useGeneralData(filters, data, refresh + (refreshToken || 0));
  const tree = useMemo(() => locationTree(generalData, rules, currency), [generalData, rules, currency]);
  const activeProduct = data?.products.find(row => row.code === filters.sku);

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
      ['Registros programados', integer(current.planned)], ['Registros contados', integer(current.counted)], ['Registros exactos', integer(current.exact)],
      ['Registros con faltante', integer(current.short)], ['Registros con excedente', integer(current.over)], ['Registros pendientes', integer(current.pending)],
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
  const skuHead = ['#', 'SKU', 'Descripción', 'Línea', 'Tipo', `Faltante (${currency})`, `Excedente (${currency})`, `Desviación (${currency})`, '% acum.', 'Auditorías con diferencia', 'Auditorías cerradas'];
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

  // Reporte para correo: tarjetas de indicadores, lectura, alertas, todos los gráficos (dibujados aparte, sin depender
  // de lo que esté en pantalla) y las tablas de detalle.
  async function emailReport() {
    const current = data.current;
    const eri = view.eri.current;
    const eriState = eriTone(eri, rules);
    const coverage = current.money.filter(row => row.coverage != null).map(row => `${row.currency} ${percentage(row.coverage)}`).join(' · ');
    const lowest = value => Math.max(0, Math.floor((Math.min(value, rules.meta) - 8) / 5) * 5);
    const cards = [
      { label: 'ERI', value: percentage(eri), tone: eriState === 'none' ? 'brand' : eriState,
        foot: `Meta ${percentage(rules.meta)} · ${pp(view.eri.variation)} vs. cierre anterior`,
        meter: Number.isFinite(eri) ? { value: eri, target: rules.meta, min: lowest(eri) } : null },
      { label: 'Avance del conteo', value: percentage(current.progress), tone: 'brand',
        foot: `${integer(current.counted)} de ${integer(current.planned)} registros contados`,
        meter: Number.isFinite(current.progress) ? { value: current.progress } : null },
      { label: 'Registros exactos', value: integer(current.exact), tone: 'good', foot: `${integer(current.short)} con faltante · ${integer(current.over)} con excedente` },
      { label: 'Registros pendientes', value: integer(current.pending), tone: Number(current.pending) > 0 ? 'warning' : 'good',
        foot: `${integer(current.audited_skus)} SKU contados de ${integer(data.stock.sku_count)}` },
      { label: 'Faltantes', value: monetaryList(current.money, 'shortage'), tone: 'critical', foot: 'Diferencias valorizadas' },
      { label: 'Excedentes', value: monetaryList(current.money, 'surplus'), tone: 'over', foot: 'Diferencias valorizadas' },
      { label: 'Desviación neta', value: monetaryList(current.money, 'net'), tone: 'brand', foot: `Absoluta ${monetaryList(current.money, 'absolute')}` },
      { label: 'Stock vigente', value: monetaryList(data.stock.money), tone: 'brand', foot: coverage ? `Cobertura valorizada ${coverage}` : 'Bases vigentes' },
    ];
    const images = await Promise.all(Object.values(charts).map(async chart => ({
      title: chart.title, subtitle: chart.subtitle, image: await renderChartImage(chart).catch(() => null)
    })));
    const extra = secondary.filter(key => names[key]).map(key => `${filterLabels[key]}: ${names[key]}`);
    return {
      title: 'Dashboard 360° de inventarios', filename: 'ISAMISA_Dashboard_360', issued: new Date(), period: view.periodLabel,
      subtitle: [view.periodLabel, view.locationLabel, `Moneda ${currency}`, ...(names.family ? [`${filterLabels.family}: ${names.family}`] : []), ...extra].join(' · '),
      cards, reading,
      alerts: alerts.slice(0, 8).map(alert => ({ tone: severity[alert.severity]?.tone || 'info', level: severity[alert.severity]?.label || alert.severity,
        title: alert.title, detail: alert.detail })),
      charts: images,
      tables: [
        { title: `SKU que explican la desviación (${currency})`, head: skuHead, body: skuRows(view.skus.rows.slice(0, 20)) },
        { title: 'Auditorías en curso', head: openHead, body: openRows() },
        { title: 'Matriz de desempeño por ubicación', ...(rows => ({ head: rows[0], body: rows.slice(1) }))(matrixRows(view.scope.matrix, columns, true)) },
        { title: 'Alcance del reporte', head: ['Filtro', 'Selección'], body: metadata() },
      ],
    };
  }

  async function exportReport(type, visibleRows) {
    if (!view || !ready || exporting) return;
    setExporting(type === 'matrix' ? 'xlsx' : type);
    setExportError('');
    setExportNotice('');
    try {
      if (type === 'image') {
        // Se llama en el mismo clic: el navegador solo da el portapapeles durante la acción del usuario.
        const result = await copySummaryImage(emailReport());
        setExportNotice(result.mode === 'copied'
          ? 'Resumen copiado. Pégalo en el cuerpo del correo con Ctrl+V.'
          : `Se descargó la imagen ${result.name}. Insértala en el cuerpo del correo.`);
      } else if (type === 'pdf') {
        const { name } = await downloadReportPdf(await emailReport());
        setExportNotice(`PDF descargado: ${name}.`);
      } else if (type === 'share') {
        const result = await shareReport(await emailReport());
        if (result.mode === 'mail') setExportNotice(`Se descargó ${result.name} y se abrió un correo nuevo con el resumen: adjunta el PDF y envíalo.`);
        else if (result.mode === 'shared') setExportNotice('Reporte listo para enviar.');
      } else if (type === 'matrix') {
        const { exportWorkbook } = await import('./dashboardExport');
        await exportWorkbook('ISAMISA_Matriz_gerencial', metadata(), [['Matriz', visibleRows]]);
      } else {
        const { exportWorkbook } = await import('./dashboardExport');
        const history = [['Periodo', 'Fecha', 'Auditoría', 'Ubicación', 'Auditor', 'Estado', 'Programados', 'Contados', 'Exactos', 'Con diferencia', 'ERI (%)', 'ERI inicial (%)', 'Avance (%)'],
          ...data.history.map(row => [row.period, row.date, row.number, view.scope.name(row), row.responsible, auditStatus(row.status),
            row.metrics.planned, row.metrics.counted, row.metrics.exact, row.metrics.differences, row.metrics.eri ?? '—', row.metrics.initial_eri ?? '—', row.metrics.progress ?? '—'])];
        await exportWorkbook('ISAMISA_Dashboard_360', metadata(), [
          ['Indicadores', indicators()],
          ['Evolución ERI', chartSheet(charts.evolution)],
          ['ERI por almacén', chartSheet(charts.warehouses)],
          ['Mapa de calor', chartSheet(charts.heat)],
          ['Desviación por almacén', chartSheet(charts.byWarehouse)],
          ['Desviación por línea', chartSheet(charts.byFamily)],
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
  // En la página los gráficos van sin subtítulo ni nota; siguen en la vista tabla y las exportaciones.
  const card = (chart, className) => <ChartCard key={chart.id} chart={{ ...chart, subtitle: null, note: null }} onFilter={change}
    exportContext={exportContext} reportError={setExportError} className={className}/>;

  return <div className="ii-dashboard">
    <div className="ii-toolbar">
      <div className="ii-toolbar-time">
        <LiveClock compact/>
        <span className="ii-live" data-state={failed ? 'offline' : loading ? 'loading' : 'live'} aria-live="polite"
          title={ready ? `Datos actualizados ${stamp.format(new Date(data.updated_at))}` : undefined}>
          <i aria-hidden="true"/>{failed ? 'Sin conexión' : loading ? 'Actualizando' : 'En vivo'}
        </span>
      </div>
      <div className="ii-toolbar-actions">
        <button type="button" className="ii-button" onClick={() => setTv(true)} disabled={!view}><Monitor size={16} aria-hidden="true"/>Vista TV</button>
        <RulesPopover rules={rules} onSave={saveRules}/>
        <ExportMenu disabled={!ready || loading || Boolean(exporting)} busy={exporting} onExport={type => exportReport(type)}/>
      </div>
    </div>
    <ScopeFilters filters={filters} options={options} names={names} tree={tree} view={view} rules={rules} onChange={change}
      onReset={() => { setFilters(defaultFilters()); setExportError(''); }} currency={currency} currencies={currencies} onCurrency={setCurrency}/>
    {(error || exportError) && <div className="ii-notice ii-error" role="alert"><AlertCircle size={18} aria-hidden="true"/>{error || exportError}</div>}
    {!error && !exportError && exportNotice && <div className="ii-notice ii-success" role="status"><CheckCircle2 size={18} aria-hidden="true"/>
      <span>{exportNotice}</span><button type="button" className="ii-notice-close" onClick={() => setExportNotice('')} aria-label="Cerrar aviso"><X size={15}/></button></div>}
    {!view && loading && <div className="ii-card ii-empty" role="status">Cargando el dashboard…</div>}
    {view && <>
      <div className={`ii-dashboard-body${loading ? ' ii-refreshing' : ''}`}>
      <OverviewKpis view={view} rules={rules} totalWarehouses={options.warehouses.length}/>
      {activeProduct && <ProductFocus key={activeProduct.product_id} product={activeProduct} canViewPhotos={canViewPhotos}/>}
      <ControlTable control={control} view={view} rules={rules} onFilter={change}/>
      <section className="ii-section" aria-labelledby="ii-sec-exactitud">
        <h2 id="ii-sec-exactitud">Exactitud</h2>
        <div className="ii-grid">
          {card(charts.evolution, 'ii-span-7')}
          {card(charts.warehouses, 'ii-span-5')}
          {card(charts.heat, 'ii-span-12')}
        </div>
      </section>
      <section className="ii-section" aria-labelledby="ii-sec-impacto">
        <h2 id="ii-sec-impacto">Impacto económico</h2>
        <div className="ii-grid">
          {card(charts.byWarehouse, 'ii-span-6')}
          {card(charts.byFamily, 'ii-span-6')}
          <div className="ii-span-12 ii-cell"><SkuTable view={view} onFilter={change} activeSku={filters.sku} rules={rules}/></div>
        </div>
      </section>
      <section className="ii-section" aria-labelledby="ii-sec-seguimiento">
        <h2 id="ii-sec-seguimiento">Seguimiento</h2>
        <div className="ii-grid">
          <div className="ii-span-4 ii-cell"><DecisionList alerts={alerts} onFilter={change}/></div>
          <div className="ii-span-8 ii-cell"><OpenAudits view={view} onOpen={setDetail}/></div>
        </div>
        <Matrix rows={view.scope.matrix} columns={columns} rules={rules} open={row => setDetail({ ...row, name: view.scope.name(row) })}
          exportVisible={rows => exportReport('matrix', rows)} downloading={Boolean(exporting) || loading}
          selectLocation={(row, key) => change({ warehouse_id: String(row.warehouse_id), subwarehouse_id: key === 'subwarehouse' ? String(row.subwarehouse_id || 0) : '' })}/>
      </section>
      </div>
    </>}
    {detail && <AuditDetail key={detail.id} audit={detail} rules={rules} close={() => setDetail(null)} openAudit={openAudit}
      selectAudit={row => { change({ ...view.scope.route(row), audit_id: String(row.id) }); setDetail(null); }}/>}
    {tv && <Suspense fallback={null}><DashboardTv view={view} rules={rules} alerts={alerts}
      updatedAt={data?.updated_at} offline={failed} onExit={() => setTv(false)}/></Suspense>}
  </div>;
}
