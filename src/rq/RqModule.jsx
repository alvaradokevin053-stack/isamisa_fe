import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell, CalendarClock, CheckCircle2, CircleAlert, History, Hourglass, LayoutDashboard, ListOrdered, Package, PackageCheck, Plus,
  QrCode, ScanLine, Settings2, Truck, X,
} from 'lucide-react';
import { rq } from './rqModel';
import { useActiveTabInView } from '../scrollActive';
import { Dialog, usePolling, Waiting } from './RqUi';
import RqQueue from './RqQueue';
import RqRegister from './RqRegister';
import RqPicking from './RqPicking';
import RqPacking from './RqPacking';
import RqPendings from './RqPendings';
import RqSchedule from './RqSchedule';
import RqDistribution from './RqDistribution';
import RqHistory, { RqDetail } from './RqHistory';
import RqSettings from './RqSettings';
import './rq.css';

const RqDashboard = lazy(() => import('./RqDashboard'));

export const RQ_TABS = [
  ['dashboard', 'Dashboard', LayoutDashboard, 'Indicadores, tendencias y análisis macro a micro.'],
  ['registro', 'Registro de RQ', QrCode, 'Escaneo QR, registro manual y carga masiva Excel.'],
  ['cola', 'Cola de atención', ListOrdered, 'RQ emitidos, prioridades y asignación.'],
  ['picking', 'Picking', ScanLine, 'Preparación física, ubicaciones y validación de cantidades.'],
  ['packing', 'Packing', Package, 'Embalaje, peso, evidencias e impresión de etiquetas.'],
  ['pendientes', 'Pendientes', Hourglass, 'Control y regularización de cantidades no atendidas.'],
  ['programacion', 'Programación', CalendarClock, 'Fechas, unidades y consolidación de despachos.'],
  ['distribucion', 'Distribución', Truck, 'Salida, validación de bultos y recepción.'],
  ['historico', 'Histórico', History, 'Trazabilidad, documentos y evidencias.'],
  ['configuracion', 'Configuración', Settings2, 'Permisos, SLA, alertas y parámetros.'],
];
const PREF = 'isamisa:rq:tab';

export default function RqModule({ setError, initialId = null, openMrp }) {
  const [tab, setTabState] = useState(() => {
    const saved = sessionStorage.getItem(PREF);
    return RQ_TABS.some(([key]) => key === saved) ? saved : 'dashboard';
  });
  const [meta, setMeta] = useState(null);
  const [focus, setFocus] = useState({});
  const [detailId, setDetailId] = useState(initialId);
  const [toast, setToast] = useState(null);
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState([]);
  const [alerts, setAlerts] = useState([]);

  const setTab = useCallback((key, params = {}) => {
    setFocus(params);
    setTabState(key);
    sessionStorage.setItem(PREF, key);
  }, []);
  const notify = useCallback((message, tone = 'success') => setToast({ message, tone, id: Date.now() }), []);
  const fail = useCallback(error => {
    const message = typeof error === 'string' ? error : error?.message || 'No se pudo completar la acción.';
    if (error?.status === 401) return;
    setToast({ message, tone: 'error', id: Date.now(), errors: error?.detail?.errors });
  }, []);
  const bump = useCallback(() => setVersion(value => value + 1), []);

  useEffect(() => {
    rq('/api/rq/meta').then(setMeta).catch(error => setError(`No se pudo cargar el módulo RQ: ${error.message}`));
  }, [setError]);
  useEffect(() => {
    if (!toast || toast.tone === 'error') return undefined;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  usePolling(() => { rq('/api/rq?stage=abiertos&limit=2000').then(setOpen).catch(() => {}); }, 45, [version]);
  usePolling(() => { rq('/api/rq/alerts').then(setAlerts).catch(() => {}); }, 120, [version]);

  const counts = useMemo(() => {
    const by = status => open.filter(row => status.includes(row.status)).length;
    return {
      cola: by(['EMITIDO']), picking: by(['EN_PICKING', 'PICKING_PAUSADO']),
      packing: by(['PICKING_FINALIZADO', 'EN_PACKING', 'PACKING_PAUSADO']),
      pendientes: open.reduce((total, row) => total + (row.open_pendings ? 1 : 0), 0),
      programacion: by(['EMBALADO']), distribucion: by(['DESPACHO_PROGRAMADO', 'EN_RUTA']),
    };
  }, [open]);
  const highAlerts = alerts.filter(alert => alert.severity === 'ALTA').length;
  // Antes del retorno de carga: los hooks se llaman siempre en el mismo orden. La barra existe recién con «meta».
  const tabBar = useActiveTabInView(meta ? tab : null);

  if (!meta) return <section className="panel rq-module"><Waiting text="Cargando RQ…"/></section>;
  const reloadMeta = () => rq('/api/rq/meta').then(setMeta).catch(fail);
  const ctx = { meta, notify, fail, bump, version, openDetail: setDetailId, openMrp, go: setTab, focus, setFocus, reloadMeta };
  const current = RQ_TABS.find(([key]) => key === tab);

  return <section className="panel rq-module" data-tab={tab}>
    <header className="audit-page-heading rq-heading">
      <div className="audit-heading-main"><span className="audit-heading-icon"><PackageCheck size={20}/></span>
        <div><h2>RQ</h2></div>
      </div>
      <div className="rq-actions">
        <span className="rq-role" title="Tu perfil en este módulo">{meta.user.role_label}</span>
        <button type="button" className={`secondary rq-alert-button${highAlerts ? ' hot' : ''}`} onClick={() => setTab('configuracion', { section: 'alertas' })}
          aria-label={`${alerts.length} alertas abiertas`}><Bell size={16}/> Alertas{alerts.length > 0 && <em>{alerts.length}</em>}</button>
        <button type="button" className="primary" onClick={() => setTab('registro')}><Plus size={16}/> Registrar RQ</button>
      </div>
    </header>
    <nav ref={tabBar} className="rq-tabs" role="tablist" aria-label="Submódulos de RQ">
      {RQ_TABS.map(([key, label, Icon, description]) => <button key={key} type="button" role="tab" aria-selected={tab === key}
        className={tab === key ? 'active' : ''} onClick={() => setTab(key)} title={description}>
        <Icon size={16} aria-hidden="true"/><span>{label}</span>{counts[key] > 0 && <em>{counts[key]}</em>}
      </button>)}
    </nav>
    {toast && <div className={`rq-toast ${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'} key={toast.id}>
      {toast.tone === 'error' ? <CircleAlert size={18}/> : <CheckCircle2 size={18}/>}
      <div><b>{toast.message}</b>{toast.errors?.length > 0 && <ul>{toast.errors.slice(0, 12).map((error, index) =>
        <li key={index}>{error.row ? `Fila ${error.row}: ` : error.line ? `Línea ${error.line}: ` : ''}{error.message}</li>)}</ul>}</div>
      <button type="button" className="icon-button" onClick={() => setToast(null)} aria-label="Cerrar mensaje"><X size={16}/></button>
    </div>}
    <div className="rq-body module-enter" key={tab}>
      {tab === 'dashboard' && <Suspense fallback={<Waiting text="Cargando dashboard…"/>}><RqDashboard ctx={ctx}/></Suspense>}
      {tab === 'registro' && <RqRegister ctx={ctx}/>}
      {tab === 'cola' && <RqQueue ctx={ctx}/>}
      {tab === 'picking' && <RqPicking ctx={ctx}/>}
      {tab === 'packing' && <RqPacking ctx={ctx}/>}
      {tab === 'pendientes' && <RqPendings ctx={ctx}/>}
      {tab === 'programacion' && <RqSchedule ctx={ctx}/>}
      {tab === 'distribucion' && <RqDistribution ctx={ctx}/>}
      {tab === 'historico' && <RqHistory ctx={ctx}/>}
      {tab === 'configuracion' && <RqSettings ctx={ctx} alerts={alerts} reloadAlerts={() => rq('/api/rq/alerts').then(setAlerts).catch(fail)}/>}
    </div>
    {detailId && <Dialog title="Ficha del RQ" onClose={() => setDetailId(null)} size="xl">
      <RqDetail id={detailId} ctx={{ ...ctx, openDetail: setDetailId }} onClose={() => setDetailId(null)}/>
    </Dialog>}
  </section>;
}
