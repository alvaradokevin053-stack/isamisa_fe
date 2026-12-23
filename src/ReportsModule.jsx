import { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, FileSpreadsheet, Layers, RefreshCw, TrendingDown, TrendingUp, X } from 'lucide-react';
import { api } from './api';
import { DataTable, Field, PanelTitle } from './panelUi';
import { ExportMenu } from './dashboardFilters';
import { amount, buildReport, currenciesOf, exportExcel, perCurrency, units } from './reportModel';

// Un monto por moneda en su propia línea: el símbolo nunca queda separado de su cifra.
const moneyLines = (rows, field) => rows.map(row => <span key={row.currency}>{perCurrency([row], field)}</span>);
import { copySummaryImage, downloadReportPdf, shareReport } from './reportExport';
import './dashboard.css';

export default function ReportsModule({ warehouses, setError }) {
  const [warehouse, setWarehouse] = useState(''), [period, setPeriod] = useState(''), [data, setData] = useState(null), [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState({ warehouse: '', period: '' });
  const [exporting, setExporting] = useState('');
  const [notice, setNotice] = useState('');
  async function run() {
    setBusy(true);
    try {
      const qs = new URLSearchParams();
      if (warehouse) qs.set('warehouse_id', warehouse);
      if (period) qs.set('period', period);
      setData(await api(`/api/dashboard/analysis?${qs.toString()}`));
      setApplied({ warehouse, period });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  useEffect(() => { run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function exportReport(type) {
    if (!data || exporting) return;
    setExporting(type);
    setNotice('');
    try {
      if (type === 'image') {
        // Se llama en el mismo clic: el navegador solo da el portapapeles durante la acción del usuario.
        const result = await copySummaryImage(buildReport(data, applied, warehouses));
        setNotice(result.mode === 'copied' ? 'Resumen copiado. Pégalo en el cuerpo del correo con Ctrl+V.'
          : `Se descargó la imagen ${result.name}. Insértala en el cuerpo del correo.`);
      } else if (type === 'pdf') {
        const { name } = await downloadReportPdf(await buildReport(data, applied, warehouses));
        setNotice(`PDF descargado: ${name}.`);
      } else if (type === 'share') {
        const result = await shareReport(await buildReport(data, applied, warehouses));
        if (result.mode === 'mail') setNotice(`Se descargó ${result.name} y se abrió un correo nuevo con el resumen: adjunta el PDF y envíalo.`);
        else if (result.mode === 'shared') setNotice('Reporte listo para enviar.');
      } else {
        await exportExcel(data, applied, warehouses);
        setNotice('Excel descargado.');
      }
    } catch (e) {
      setError(`No se pudo exportar el reporte: ${e.message || e}`);
    } finally {
      setExporting('');
    }
  }

  const valuations = data ? currenciesOf(data) : [];
  const biggest = list => (list?.length === 1 ? 'abajo el mayor' : `abajo los ${list?.length || 0} mayores`);
  const rows = items => items.map(x => [x.code, x.description, x.family, units(x.units), amount(x.value)]);
  return <section className="panel reports-panel">
    <div className="report-head">
      <PanelTitle title="Diferencias valorizadas" icon={FileSpreadsheet}/>
      <div className="ii-scope"><ExportMenu disabled={!data || busy} busy={exporting} onExport={exportReport}/></div>
    </div>
    {notice && <div className="ii-scope report-notice"><div className="ii-notice ii-success" role="status"><CheckCircle2 size={18} aria-hidden="true"/>
      <span>{notice}</span><button type="button" className="ii-notice-close" onClick={() => setNotice('')} aria-label="Cerrar aviso"><X size={15}/></button></div></div>}
    <div className="form-grid report-filter"><label className="field"><span>Almacén</span><select value={warehouse} onChange={e => setWarehouse(e.target.value)}><option value="">Todos</option>{warehouses.map(w => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></label><Field label="Periodo (YYYY-MM)" value={period} onChange={setPeriod} placeholder="2026-11"/><button className="primary" disabled={busy} onClick={run}><RefreshCw size={16} className={busy ? 'spin' : ''}/>{busy ? 'Consultando…' : 'Actualizar reporte'}</button></div>
    {data && <><div className="valuation-kpis report-kpis">
      <div className="value-card"><i className="kpi-icon"><ClipboardList size={18}/></i><span>Líneas contadas</span><strong>{Number(data.counted_lines || 0).toLocaleString('es-PE')}</strong><small>En las auditorías del filtro</small></div>
      <div className="value-card" data-tone="bad"><i className="kpi-icon"><TrendingDown size={18}/></i><span>Faltantes valorizados</span><strong className="report-money">{moneyLines(valuations, 'shortage_value')}</strong><small>Total del filtro · {biggest(data.top_shortages)}</small></div>
      <div className="value-card" data-tone="good"><i className="kpi-icon"><TrendingUp size={18}/></i><span>Sobrantes valorizados</span><strong className="report-money">{moneyLines(valuations, 'surplus_value')}</strong><small>Total del filtro · {biggest(data.top_surpluses)}</small></div>
    </div>
    <div className="report-columns">
      <div className="report-block" data-tone="bad"><h3><TrendingDown size={16}/> Faltantes valorizados</h3><DataTable headers={['Código', 'Descripción', 'Familia', 'Unidades', 'Valor']} rows={rows(data.top_shortages || [])}/></div>
      <div className="report-block" data-tone="good"><h3><TrendingUp size={16}/> Sobrantes valorizados</h3><DataTable headers={['Código', 'Descripción', 'Familia', 'Unidades', 'Valor']} rows={rows(data.top_surpluses || [])}/></div>
    </div>
    <div className="report-block"><h3><Layers size={16}/> Resumen por familia</h3><DataTable headers={['Familia', 'Faltante unidades', 'Faltante valor', 'Sobrante unidades', 'Sobrante valor']} rows={(data.family_summary || []).map(x => [x.family, units(x.shortage_units), amount(x.shortage_value), units(x.surplus_units), amount(x.surplus_value)])}/></div></>}
  </section>;
}
