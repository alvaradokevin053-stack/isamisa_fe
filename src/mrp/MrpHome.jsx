import React from 'react';
import { ArrowRight, Check, ChevronRight, CircleCheck, TriangleAlert } from 'lucide-react';
import { Count, useLoad } from './MrpUi';
import { ALERTS, compact, days, num, pct } from './mrpModel';
import { AREAS } from './mrpNav';

const plural = (value, one, many) => (value === 1 ? one : many);

export default function MrpHome({ ctx }) {
  const { meta, go, alerts } = ctx;
  const { data } = useLoad('/api/mrp/dashboard', ctx.version, ctx.fail);
  const state = data?.status_now, act = data?.actions, stock = data?.inventory, counts = meta.counts;
  const supply = act && (act.COMPRAR || 0) + (act.TRANSFERIR || 0) + (act.REPONER || 0);
  const flow = [
    ['Por aprobar', counts.requests, plural(counts.requests, 'requerimiento', 'requerimientos'), () => go('requests', { status: 'PENDIENTE' })],
    ['Por procesar', state && (state.APROBADO || 0), 'aprobados sin reservar', () => go('process')],
    ['Por abastecer', supply, plural(supply, 'producto por cubrir', 'productos por cubrir'), () => go('planning')],
    ['Por llegar', counts.purchases + counts.transfers, 'compras y transferencias', () => go(counts.purchases || !counts.transfers ? 'purchases' : 'transfers')],
    ['En preparación', counts.pickings, plural(counts.pickings, 'orden en el módulo RQ', 'órdenes en el módulo RQ'), () => go('process', { tab: 'picking' })],
  ];
  const facts = data && {
    requests: [num(counts.requests, 0), 'por aprobar'], process: [num(counts.process, 0), plural(counts.process, 'RQ abierto', 'RQ abiertos')],
    stock: [compact(stock.value), 'valorizado'], planning: [num(supply, 0), 'por cubrir'], purchases: [num(counts.purchases, 0), 'en curso'], transfers: [num(counts.transfers, 0), 'en curso'],
    dashboard: data.requests.fill_rate !== null ? [pct(data.requests.fill_rate), 'de lo aprobado, entregado este mes'] : null, abc: data.abc.total > 0 ? [num(data.abc.classes.find(item => item.abc === 'A')?.skus, 0), 'productos clase A'] : null,
    rotation: data.history.days !== null ? [num(stock.near_stockout, 0), 'próximos a quiebre'] : null, forecast: data.forecast.result ? [data.forecast.result.label, ''] : null,
  };
  const tasks = Object.entries(alerts?.by_kind || {}).map(([key, count]) => ({ key, count, ...ALERTS[key] })).filter(item => item.text).sort((a, b) => a.rank - b.rank);
  const steps = [
    { done: meta.bases.length > 0, title: 'Carga las existencias', text: 'El stock del ERP por almacén.', run: () => go('stock', { open: 'import' }), show: 'EXISTENCIAS' },
    { done: meta.has_history, title: 'Carga los consumos', text: 'Con meses anteriores se calculan promedios y pronóstico.', run: () => go('stock', { open: 'history' }), show: 'EXISTENCIAS' },
    { done: data ? data.status_now && (Object.keys(data.status_now).length > 0 || data.requests.total > 0 || data.monthly.some(row => row.rq)) : true, title: 'Carga los requerimientos', text: 'Desde Excel, a mano o desde el módulo RQ.', run: () => go('requests', { open: 'import' }), show: 'REGISTRAR' },
  ];
  const starting = data && steps.some(step => !step.done);

  return <div className="mrp-home">
    <section className="mrp-flow" aria-label="Flujo de abastecimiento">
      <header><h2>Así va el abastecimiento hoy</h2><p>Del pedido a la entrega. Toca una etapa para continuar el trabajo.</p></header>
      <ol>{flow.map(([label, value, hint, run], index) => <li key={label} className={value > 0 ? 'busy' : ''} style={{ '--i': index }}><button type="button" onClick={run}>
        <span className="mrp-flow-dot" aria-hidden="true">{value === 0 ? <Check size={14}/> : index + 1}</span><b>{label}</b><strong>{value === undefined ? '…' : <Count value={value}/>}</strong><small>{value === 0 ? 'Al día' : hint}</small></button></li>)}</ol>
    </section>

    {starting && <section className="mrp-steps"><header><h3>Primeros pasos</h3><p>{steps.filter(step => step.done).length} de {steps.length} listos</p></header>
      <ol>{steps.map((step, index) => <li key={step.title} className={step.done ? 'done' : ''}><span aria-hidden="true">{step.done ? <Check size={15}/> : index + 1}</span><div><b>{step.title}</b><small>{step.text}</small></div>
        {step.done ? <em>Listo</em> : ctx.can(step.show) && <button type="button" className={index === steps.findIndex(item => !item.done) ? 'primary' : 'secondary'} onClick={step.run}>Cargar</button>}</li>)}</ol></section>}

    <section className="mrp-tasks"><header><h3>Requiere tu atención</h3>{alerts?.total > 0 && <button type="button" className="rq-link" onClick={() => ctx.showAlerts('')}>Ver las {num(alerts.total, 0)} alertas</button>}</header>
      {!alerts ? <p className="rq-note">Revisando…</p> : !tasks.length ? <p className="mrp-calm"><CircleCheck size={18} aria-hidden="true"/> Todo en orden: no hay alertas activas.</p>
        : <ul>{tasks.slice(0, 6).map((item, index) => <li key={item.key} className={item.urgent ? 'urgent' : ''} style={{ '--i': index }}><button type="button" onClick={() => (item.filter ? go(item.tab, item.filter) : ctx.showAlerts(item.key))}>
          <TriangleAlert size={17} aria-hidden="true"/><strong>{num(item.count, 0)}</strong><span>{item.text[item.count === 1 ? 0 : 1]}</span><ChevronRight size={16} aria-hidden="true"/></button></li>)}</ul>}</section>

    <div className="mrp-areas-grid">{AREAS.map(area => <section key={area.key} className={`mrp-area size-${area.items.length}`}><h3>{area.label}</h3>
      <div>{area.items.map(({ key, label, description, icon: Icon }, index) => { const fact = facts?.[key]; return <button key={key} type="button" className="mrp-card" style={{ '--i': index }} onClick={() => go(key)}>
        <span className="mrp-card-top"><i aria-hidden="true"><Icon size={20}/></i><ArrowRight size={17} aria-hidden="true"/></span>
        <b>{label}</b><small>{description}</small>
        {fact && <span className="mrp-card-fact"><strong>{fact[0]}</strong> {fact[1]}</span>}</button>; })}</div></section>)}</div>
    {stock && data.history.days !== null && <p className="rq-note">Cobertura general del inventario: {days(stock.coverage)}, según el consumo de los últimos {num(data.history.days, 0)} días.</p>}
  </div>;
}
