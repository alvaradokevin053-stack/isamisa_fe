import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CircleCheck, ClipboardCheck, Clock, Gauge, Info, ListChecks, Pencil, Search } from 'lucide-react';
import { api } from './api';
import { AuditKpi, FilterChips, LIST_PAGE_SIZE, PaginationControls } from './AuditControls';
import { formatAuditDate } from './auditReport';
import EvaluationCriteriaEditor from './EvaluationCriteriaEditor';
import EvaluationDetail from './EvaluationDetail';
import { leavingSave } from './useEvaluationDraft';

const TYPES = { GENERAL: 'General', PARCIAL: 'Parcial', SELECTIVA: 'Selectiva', PLAN: 'Plan por líneas', PLAN_PARCIAL: 'Plan por líneas · cierre parcial' };
const typeOf = row => TYPES[row.type] || row.type;
const stateOf = row => row.evaluation ? row.evaluation.status : 'SIN_EVALUAR';
const FILTERS = [['TODOS', 'Todos'], ['SIN_EVALUAR', 'Sin evaluar'], ['EN_PROCESO', 'En proceso'], ['FINALIZADA', 'Finalizadas']];

// Submódulo de Inventarios: la evaluación del almacén se hace con el inventario ya cerrado.
// `target` abre directamente la evaluación de una toma o de un plan (viene del botón «Evaluar almacén»).
export default function EvaluationModule({ warehouses, target, refreshToken, onOpenInventory, canSupervise, setError }) {
  const [subwarehouses, setSubwarehouses] = useState([]);
  const [data, setData] = useState(null);
  const [view, setView] = useState({ name: 'list' });
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('TODOS');
  const [page, setPage] = useState(1);
  const [opening, setOpening] = useState(null);
  const starting = useRef(false);
  const listRef = useRef(null);

  const load = useCallback(async () => {
    try { await leavingSave; setData(await api('/api/warehouse-evaluations/inventories')); }
    catch (error) { setError(error.message); setData(current => current || { items: [], waiting_plans: [] }); }
  }, [setError]);
  useEffect(() => { if (view.name === 'list') load(); }, [load, refreshToken, view.name]);
  useEffect(() => { api('/api/subwarehouses').then(setSubwarehouses).catch(error => setError(error.message)); }, [setError]);

  const locationOf = useCallback(row => {
    const warehouse = warehouses.find(item => item.id === row.warehouse_id)?.name || 'Almacén';
    const sub = subwarehouses.find(item => item.id === row.subwarehouse_id);
    return sub ? `${warehouse} · ${sub.name}` : warehouse;
  }, [warehouses, subwarehouses]);

  // Iniciar y abrir es lo mismo para el servidor: si la evaluación ya existe, devuelve esa.
  const open = useCallback(async owner => {
    if (starting.current) return;
    starting.current = true;
    setOpening(owner.audit_id ? `a${owner.audit_id}` : `p${owner.plan_id}`);
    try {
      const evaluation = await api('/api/warehouse-evaluations', { method: 'POST',
        body: JSON.stringify(owner.audit_id ? { audit_id: owner.audit_id } : { plan_id: owner.plan_id }) });
      setView({ name: 'detail', id: evaluation.id });
      window.scrollTo({ top: 0 });
    } catch (error) { setError(error.message); load(); }
    finally { starting.current = false; setOpening(null); }
  }, [load, setError]);
  useEffect(() => { if (target) open(target); }, [target, open]);

  const items = data?.items || [];
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([key]) => [key, key === 'TODOS' ? items.length : items.filter(row => stateOf(row) === key).length])), [items]);
  const visible = useMemo(() => {
    const words = search.trim().toLocaleLowerCase('es').split(/\s+/).filter(Boolean);
    return items.filter(row => (filter === 'TODOS' || stateOf(row) === filter) && words.every(word =>
      `${row.number} ${locationOf(row)} ${row.responsible} ${row.period} ${typeOf(row)}`.toLocaleLowerCase('es').includes(word)));
  }, [items, filter, search, locationOf]);
  const changePage = value => {
    setPage(value);
    if (listRef.current?.getBoundingClientRect().top < 0) listRef.current.scrollIntoView({ block: 'start' });
  };
  const back = () => { setView({ name: 'list' }); window.scrollTo({ top: 0 }); };

  let content;
  if (view.name === 'detail') content = <EvaluationDetail key={view.id} evaluationId={view.id} refreshToken={refreshToken} locationOf={locationOf} typeOf={typeOf}
    canSupervise={canSupervise} onBack={back} onOpenInventory={onOpenInventory} setError={setError}/>;
  else if (view.name === 'criteria') content = <EvaluationCriteriaEditor canEdit={canSupervise} onBack={back} setError={setError}/>;
  else {
    const done = items.filter(row => stateOf(row) === 'FINALIZADA');
    const average = done.length ? done.reduce((total, row) => total + row.evaluation.score_percent, 0) / done.length : null;
    const pages = Math.max(1, Math.ceil(visible.length / LIST_PAGE_SIZE));
    const current = Math.min(page, pages);
    content = <section className="audit-operation evaluation-home">
      <div className="audit-page-heading">
        <div className="audit-heading-main"><span className="audit-heading-icon"><ClipboardCheck size={20}/></span><div><h2>Inventarios cerrados</h2></div></div>
        <div className="audit-toolbar-actions"><button className="secondary" onClick={() => setView({ name: 'criteria' })}>{canSupervise ? <><Pencil size={16}/> Editar criterios</> : <><ListChecks size={16}/> Ver criterios</>}</button></div>
      </div>
      <div className="audit-kpis" style={{ marginTop: 16 }}>
        <AuditKpi icon={Clock} label="Sin evaluar" value={counts.SIN_EVALUAR}/>
        <AuditKpi icon={Pencil} label="En proceso" value={counts.EN_PROCESO}/>
        <AuditKpi icon={CircleCheck} label="Finalizadas" value={counts.FINALIZADA} tone="good"/>
        <AuditKpi icon={Gauge} label="Promedio" value={average == null ? '—' : `${average.toFixed(1)}%`} meter={average ?? undefined}/>
      </div>
      {data?.waiting_plans.map(plan => <div className="evaluation-note" key={plan.id} style={{ marginTop: 0, marginBottom: 12 }}><Info size={16}/>
        <span><b>{plan.number}</b> sigue en curso con {plan.closed_lines} {plan.closed_lines === 1 ? 'línea cerrada' : 'líneas cerradas'}. Aparecerá aquí al cerrar el plan, para evaluar el almacén una sola vez.</span></div>)}
      <div className="audit-history-filters" ref={listRef}>
        <div className="product-search"><Search size={16}/><input value={search} aria-label="Buscar inventario cerrado" onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Buscar número, almacén o responsable"/></div>
      </div>
      <FilterChips label="Filtrar por evaluación" filters={FILTERS} value={filter} counts={counts} onChange={value => { setFilter(value); setPage(1); }}/>
      <div className="table-wrap audit-table audit-list-table evaluation-list"><table>
        <thead><tr><th>Inventario</th><th>Ubicación</th><th>Responsable</th><th>Cierre</th><th>ERI</th><th>Evaluación</th><th></th></tr></thead>
        <tbody>{visible.slice((current - 1) * LIST_PAGE_SIZE, current * LIST_PAGE_SIZE).map(row => {
          const key = row.audit_id ? `a${row.audit_id}` : `p${row.plan_id}`;
          const state = stateOf(row);
          return <tr key={key} data-step={state === 'FINALIZADA' ? 3 : undefined}>
            <td data-label="Inventario"><div className="audit-id-cell"><span className="audit-id-icon">{state === 'FINALIZADA' ? <CircleCheck size={16}/> : <ClipboardCheck size={16}/>}</span><div><b>{row.number}</b><small>{typeOf(row)}</small></div></div></td>
            <td data-label="Ubicación">{locationOf(row)}</td>
            <td data-label="Responsable">{row.responsible}</td>
            <td data-label="Cierre">{formatAuditDate(row.closed_at)}<small>Periodo {row.period}</small></td>
            <td data-label="ERI">{row.facts.eri == null ? '—' : `${row.facts.eri.toFixed(1)}%`}</td>
            <td data-label="Evaluación">{state === 'SIN_EVALUAR' ? <span className="evaluation-state">Sin evaluar</span>
              : state === 'EN_PROCESO' ? <span className="evaluation-state is-open">En proceso · {row.evaluation.answered} de {row.evaluation.total}</span>
              : <span className="evaluation-state is-done">{row.evaluation.score_percent.toFixed(1)}%</span>}</td>
            <td className="audit-open-cell"><button className={state === 'SIN_EVALUAR' ? 'primary compact-btn' : 'secondary'} disabled={opening !== null} onClick={() => open(row)}>
              {opening === key ? 'Abriendo…' : <>{{ SIN_EVALUAR: 'Iniciar evaluación', EN_PROCESO: 'Continuar', FINALIZADA: 'Ver resultado' }[state]} <ArrowRight size={15}/></>}</button></td>
          </tr>;
        })}
        {!visible.length && <tr className="audit-empty-row"><td colSpan="7"><div className="audit-empty-state"><Search size={22}/><b>{!data ? 'Cargando inventarios…' : items.length ? 'Ningún inventario coincide con la búsqueda.' : 'Todavía no hay inventarios cerrados.'}</b></div></td></tr>}
        </tbody></table></div>
      <PaginationControls page={current} pageSize={LIST_PAGE_SIZE} totalItems={visible.length} onPageChange={changePage} hideWhenSingle numbered/>
    </section>;
  }
  return <section className="panel audit-module-shell">{content}</section>;
}
