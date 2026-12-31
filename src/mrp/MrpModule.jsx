import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Bell, Boxes, CheckCircle2, CircleAlert, ClipboardList, Package, Search, X } from 'lucide-react';
import { api } from '../api';
import { Dialog, Empty, Segmented, usePolling, Waiting } from '../rq/RqUi';
import { AREAS, HOME, TABS } from './mrpNav';
import { ALERTS, num, plain } from './mrpModel';
import MrpHome from './MrpHome';
import MrpRequests, { RequestDetail } from './MrpRequests';
import MrpProcess from './MrpProcess';
import MrpStock, { StockDetail } from './MrpStock';
import { MrpPlanning, MrpPurchases, MrpTransfers } from './MrpSupply';
import { MrpLog, MrpSettings } from './MrpAdmin';
import '../rq/rq.css';
import './mrp.css';

const analysis = name => lazy(() => import('./MrpAnalysis').then(module => ({ default: module[name] })));
const VIEWS = {
  home: MrpHome, requests: MrpRequests, process: MrpProcess, stock: MrpStock, planning: MrpPlanning, purchases: MrpPurchases, transfers: MrpTransfers,
  dashboard: lazy(() => import('./MrpDashboard')), abc: analysis('MrpAbc'), rotation: analysis('MrpRotation'), forecast: analysis('MrpForecast'), log: MrpLog, settings: MrpSettings,
};
let turns = 0; // cada navegación abre la pantalla desde cero, aunque sea la misma

export default function MrpModule({ setError, initialId = null, initialTab = 'home', openRq }) {
  const [tab, setTab] = useState(VIEWS[initialTab] ? initialTab : 'home');
  const [focus, setFocus] = useState({});
  const [meta, setMeta] = useState(null);
  const [denied, setDenied] = useState('');
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState(null);
  const [alerts, setAlerts] = useState(null);
  const [alertKind, setAlertKind] = useState(null); // null: cerrado, '': todas
  const [requestId, setRequestId] = useState(initialId);
  const [sku, setSku] = useState(null);
  const top = useRef(null);

  const go = useCallback((key, params = {}) => {
    setFocus({ ...params, turn: ++turns }); setTab(key); setAlertKind(null);
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' });
  }, []);
  const notify = useCallback((message, tone = 'success') => setToast({ message, tone, id: Date.now() }), []);
  const fail = useCallback(error => { if (error?.status !== 401) setToast({ message: error?.message || String(error), tone: 'error', id: Date.now() }); }, []);
  const bump = useCallback(() => setVersion(value => value + 1), []);

  usePolling(() => {
    api('/api/mrp/meta').then(setMeta).catch(error => (error.status === 403 ? setDenied(error.message) : setError(`No se pudo cargar el MRP: ${error.message}`)));
  }, 60, [version]);
  usePolling(() => { api('/api/mrp/alerts').then(setAlerts).catch(() => {}); }, 300, [version]);
  useEffect(() => {
    if (!toast || toast.tone === 'error') return undefined;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  // En pantallas angostas las barras se deslizan: la opción activa queda a la vista.
  useEffect(() => { top.current?.querySelectorAll('.mrp-areas .active, .mrp-tabs .active').forEach(item => { const bar = item.parentElement; bar.scrollLeft = item.offsetLeft - bar.offsetLeft - (bar.clientWidth - item.offsetWidth) / 2; }); }, [tab, Boolean(meta)]);

  const actions = useMemo(() => new Set(meta?.user.actions), [meta]);
  if (denied) return <section className="panel rq-module"><Empty icon={CircleAlert} title="Sin acceso al MRP" text={denied}/></section>;
  if (!meta) return <section className="panel rq-module"><Waiting text="Cargando MRP…"/></section>;
  const ctx = { meta, version, bump, notify, fail, go, focus, alerts, showAlerts: setAlertKind, can: action => actions.has(action), openRequest: setRequestId, openRq, openSku: setSku,
    // Ejecuta una acción, avisa el resultado y refresca todos los submódulos, porque están conectados.
    run: async (promise, message) => { const out = await promise; notify(typeof message === 'function' ? message(out) : message); bump(); return out; } };
  const current = TABS.find(item => item.key === tab);
  const area = AREAS.find(item => item.key === current?.area);
  const View = VIEWS[tab];
  const load = list => list.items.reduce((sum, item) => sum + (meta.counts[item.key] || 0), 0);
  const shown = alertKind === null ? [] : alerts.rows.filter(row => !alertKind || row.kind === alertKind);
  const kinds = alerts ? Object.entries(alerts.by_kind).sort((a, b) => b[1] - a[1]) : [];

  return <section className="panel rq-module mrp-module" ref={top}>
    <header className="mrp-bar">
      <nav className="mrp-areas" aria-label="Áreas del MRP">
        <button type="button" className={tab === 'home' ? 'active' : ''} aria-current={tab === 'home' ? 'page' : undefined} onClick={() => go('home')}><HOME.icon size={16} aria-hidden="true"/>{HOME.label}</button>
        {AREAS.map(item => <button key={item.key} type="button" className={area === item ? 'active' : ''} aria-current={area === item ? 'true' : undefined} onClick={() => go(item.items[0].key)}>{item.label}{load(item) > 0 && <em>{load(item)}</em>}</button>)}
      </nav>
      <QuickSearch ctx={ctx}/>
      <button type="button" className={`mrp-bell${alerts?.high ? ' hot' : ''}`} onClick={() => setAlertKind('')} disabled={!alerts} aria-label={`Alertas: ${alerts?.total || 0}`} title="Alertas"><Bell size={18}/>{alerts?.total > 0 && <em>{alerts.total > 99 ? '99+' : alerts.total}</em>}</button>
    </header>
    {current && <div className="mrp-title" key={area.key}>
      <span className="mrp-title-icon" aria-hidden="true"><current.icon size={21}/></span>
      <div><h2>{current.label}</h2><p>{current.description}</p></div>
      <div className="mrp-tabs" role="group" aria-label={`Submódulos de ${area.label}`}>{area.items.map(item => <button key={item.key} type="button" className={item === current || item.key === tab ? 'active' : ''} aria-current={item.key === tab ? 'page' : undefined} onClick={() => go(item.key)} title={item.description}>
        <item.icon size={15} aria-hidden="true"/>{item.short}{meta.counts[item.key] > 0 && <em>{meta.counts[item.key]}</em>}</button>)}</div>
    </div>}
    <div className="mrp-main">
      {toast && <div className={`rq-toast ${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'} key={toast.id}>{toast.tone === 'error' ? <CircleAlert size={18}/> : <CheckCircle2 size={18}/>}<div><b>{toast.message}</b></div>
        <button type="button" className="icon-button" onClick={() => setToast(null)} aria-label="Cerrar mensaje"><X size={16}/></button></div>}
      {!meta.bases.length && !['home', 'stock', 'settings'].includes(tab) && <div className="mrp-pad"><div className="rq-banner warning"><Boxes size={17}/><div>Aún no hay existencias cargadas. <button type="button" className="rq-link" onClick={() => go('stock', { open: 'import' })}>Cargar existencias</button></div></div></div>}
      <div className="rq-body mrp-view" key={`${tab}${focus.turn || ''}`}><Suspense fallback={<Waiting/>}><View ctx={ctx}/></Suspense></div>
    </div>
    {alertKind !== null && <Dialog title="Alertas" subtitle={`${num(alerts.high, 0)} de atención inmediata · ${num(alerts.total, 0)} en total`} onClose={() => setAlertKind(null)} size="lg">
      {!alerts.rows.length ? <Empty icon={CheckCircle2} title="Todo en orden" text="No hay alertas activas."/> : <div className="rq-stack">
        {kinds.length > 1 && <Segmented label="Tipo de alerta" value={alertKind} onChange={setAlertKind} options={[['', 'Todas', alerts.total], ...kinds.map(([key, count]) => [key, ALERTS[key]?.short || key, count])]}/>}
        <ul className="mrp-alerts">{shown.slice(0, 200).map((alert, index) => <li key={index} className={alert.level === 'ALTA' ? 'high' : ''}>
          <button type="button" onClick={() => go(alert.tab, { search: alert.ref || alert.code })}><span><b>{alert.title}</b><small>{alert.detail}</small></span><em>{alert.level === 'ALTA' ? 'Inmediata' : 'Preventiva'}</em><ArrowRight size={15} aria-hidden="true"/></button></li>)}</ul>
        {(alertKind ? alerts.by_kind[alertKind] : alerts.total) > Math.min(shown.length, 200) && <p className="rq-note">Se muestran las {Math.min(shown.length, 200)} más importantes.</p>}</div>}
    </Dialog>}
    {requestId && <RequestDetail id={requestId} ctx={ctx} onClose={() => setRequestId(null)}/>}
    {sku && <StockDetail code={sku} ctx={ctx} onClose={() => setSku(null)}/>}
  </section>;
}

// Buscador único: abre un producto o un RQ desde cualquier pantalla.
function QuickSearch({ ctx }) {
  const [text, setText] = useState('');
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef(null), stamp = useRef(0);
  const load = () => {
    setOpen(true);
    if (Date.now() - stamp.current < 60000) return;
    stamp.current = Date.now();
    Promise.all([api('/api/products').catch(() => []), api('/api/mrp/requests?limit=3000').catch(() => ({ rows: [] }))])
      .then(([products, requests]) => setData([
        ...requests.rows.map(row => ({ kind: 'rq', id: row.id, title: row.number, detail: row.dest, line: plain(`${row.number} ${row.dest}`) })),
        ...products.map(item => ({ kind: 'sku', id: item.code, title: item.code, detail: item.description, line: plain(`${item.code} ${item.description}`) })),
      ]));
  };
  const found = useMemo(() => {
    const words = plain(text).split(/\s+/).filter(Boolean);
    if (!words.length || !data) return [];
    const out = data.filter(item => words.every(word => item.line.includes(word)));
    const exact = plain(text.trim());
    return [...out.filter(item => plain(item.title) === exact), ...out.filter(item => plain(item.title) !== exact)].slice(0, 8);
  }, [data, text]);
  useEffect(() => { setActive(0); }, [text]);
  useEffect(() => {
    const away = event => { if (!box.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, []);
  const pick = item => { if (!item) return; setOpen(false); setText(''); (item.kind === 'rq' ? ctx.openRequest : ctx.openSku)(item.id); };
  const keys = event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setActive(old => (found.length ? (old + (event.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length : 0)); }
    else if (event.key === 'Enter') { event.preventDefault(); pick(found[active]); }
    else if (event.key === 'Escape') setOpen(false);
  };
  const visible = open && text.trim();
  return <div className="mrp-quick" ref={box}>
    <label><Search size={16} aria-hidden="true"/><input type="search" value={text} placeholder="Buscar SKU, producto o RQ" aria-label="Buscar SKU, producto o RQ" role="combobox" aria-expanded={Boolean(visible)} aria-controls="mrp-quick-list" autoComplete="off"
      onFocus={load} onChange={event => { setText(event.target.value); setOpen(true); }} onKeyDown={keys}/></label>
    {visible && <ul id="mrp-quick-list" role="listbox">{found.map((item, index) => <li key={`${item.kind}${item.id}`} role="option" aria-selected={index === active}><button type="button" className={index === active ? 'active' : ''} onMouseEnter={() => setActive(index)} onClick={() => pick(item)}>
      {item.kind === 'rq' ? <ClipboardList size={16} aria-hidden="true"/> : <Package size={16} aria-hidden="true"/>}<span><b>{item.title}</b><small>{item.detail}</small></span><em>{item.kind === 'rq' ? 'RQ' : 'SKU'}</em></button></li>)}
      {!found.length && <li className="empty">{data ? `Nada coincide con «${text.trim()}».` : 'Buscando…'}</li>}</ul>}
  </div>;
}
