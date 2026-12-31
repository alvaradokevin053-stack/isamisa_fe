import React, { useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import { api } from '../api';
import { Dialog, Empty, Field, InfoGrid, Kpi, Section, Segmented } from '../rq/RqUi';
import { Badge, Chart, DataTable, Loaded, NoHistory, Notice, ScopeFilters, axis, safe, tip, useLoad } from './MrpUi';
import { ABC, DAYS, ROTATION, compact, date, days, money, num, pct, query } from './mrpModel';

export const INK = '#17263a', BLUE = '#2563EB', ORANGE = '#EA580C', TEAL = '#0D9488';
const grid = { left: 8, right: 16, top: 34, bottom: 6, containLabel: true };
const legend = { top: 0, left: 0, itemWidth: 12, itemHeight: 8, textStyle: { color: '#546478', fontSize: 11 } };
const LEVEL = { ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' };

// Pareto en un solo eje (0–100 %): barras = aporte del producto; línea = acumulado.
export function paretoOption(rows, limits) {
  const top = rows.slice(0, 40);
  return { grid, legend, tooltip: tip({ trigger: 'axis', formatter: ([first]) => { const row = top[first.dataIndex]; return `<b>${safe(row.code)}</b> ${safe(row.description)}<br/>Clase ${row.abc} · ${money(row.value)}<br/>Aporta ${pct(row.share)} · acumulado ${pct(row.cumulative)}`; } }),
    xAxis: { type: 'category', data: top.map(row => row.code), axisLabel: { ...axis.label, rotate: 45, hideOverlap: true }, axisTick: { show: false } }, yAxis: { type: 'value', max: 100, axisLabel: { ...axis.label, formatter: '{value} %' }, splitLine: axis.line },
    series: [{ name: 'Aporte', type: 'bar', barMaxWidth: 22, color: ABC.B.color, data: top.map(row => ({ value: row.share, itemStyle: { color: ABC[row.abc].color, borderRadius: [4, 4, 0, 0] } })) },
      { name: 'Acumulado', type: 'line', color: ORANGE, symbolSize: 5, lineStyle: { width: 2 }, data: top.map(row => row.cumulative), markLine: limits && { silent: true, symbol: 'none', lineStyle: { color: '#94A3B8', type: 'dashed' }, label: { color: '#546478', fontSize: 10, position: 'insideEndTop', formatter: '{b}' }, data: [{ name: `A ${limits[0]} %`, yAxis: limits[0] }, { name: `B ${limits[1]} %`, yAxis: limits[1] }] } }] };
}

export const abcOption = (classes, field = 'value') => ({ legend: { ...legend, top: undefined, bottom: 0, left: 'center' }, tooltip: tip({ formatter: item => `<b>Clase ${item.name}</b><br/>${field === 'value' ? money(item.value) : `${num(item.value, 0)} SKU`} (${num(item.percent, 1)} %)` }),
  series: [{ type: 'pie', radius: ['44%', '66%'], center: ['50%', '45%'], itemStyle: { borderColor: '#fff', borderWidth: 2 }, label: { color: INK, fontSize: 12, formatter: '{b}\n{d} %' }, data: classes.filter(item => item[field] > 0).map(item => ({ name: item.abc, value: item[field], itemStyle: { color: ABC[item.abc].color } })) }] });

// ---------------------------------------------------------------- ABC
export function MrpAbc({ ctx }) {
  const [scope, setScope] = useState({ days: ctx.meta.settings.analysis_days });
  const [show, setShow] = useState('');
  const state = useLoad(`/api/mrp/abc${query(scope)}`, ctx.version, ctx.fail);
  const pareto = useMemo(() => state.data && paretoOption(state.data.rows, state.data.limits), [state.data]);
  const donut = useMemo(() => state.data && abcOption(state.data.classes), [state.data]);
  const evolution = useMemo(() => state.data && { grid, legend, tooltip: tip({ trigger: 'axis', valueFormatter: pct }), xAxis: { type: 'category', data: state.data.evolution.map(row => row.month), axisLabel: axis.label }, yAxis: { type: 'value', max: 100, axisLabel: { ...axis.label, formatter: '{value} %' }, splitLine: axis.line },
    series: ['A', 'B', 'C'].map(key => ({ name: `Clase ${key}`, type: 'bar', stack: 'x', barMaxWidth: 34, color: ABC[key].color, itemStyle: { borderColor: '#fff', borderWidth: 1 }, data: state.data.evolution.map(row => { const total = row.A + row.B + row.C; return total ? Math.round(1000 * row[key] / total) / 10 : 0; }) })) }, [state.data]);
  const pivot = useMemo(() => { const out = new Map(); for (const row of state.data?.rows || []) { const key = row.line || 'Sin línea'; const slot = out.get(key) || { id: key, line: key, A: 0, B: 0, C: 0, value: 0, stock_value: 0 }; slot[row.abc] += row.value; slot.value += row.value; slot.stock_value += row.stock_value || 0; out.set(key, slot); } return [...out.values()].sort((a, b) => b.value - a.value); }, [state.data]);
  return <div className="rq-stack">
    <ScopeFilters meta={ctx.meta} value={scope} onChange={setScope}><Field label="Período"><select value={scope.days} onChange={event => setScope(old => ({ ...old, days: Number(event.target.value) }))}>{[...new Set([30, 60, 90, 180, 365, ctx.meta.settings.analysis_days])].sort((a, b) => a - b).map(value => <option key={value} value={value}>Últimos {value} días</option>)}</select></Field>
      {state.data?.dests.length > 0 && <Field label="Destino"><select value={scope.dest || ''} onChange={event => setScope(old => ({ ...old, dest: event.target.value }))}><option value="">Todos los destinos</option>{state.data.dests.map(item => <option key={item}>{item}</option>)}</select></Field>}</ScopeFilters>
    <Loaded state={state}>{data => (data.days === null || !data.rows.length ? (data.days === null ? <NoHistory data={data} ctx={ctx}/> : <Empty title="Sin consumos con estos filtros"/>) : <>
      <div className="rq-kpis">{data.classes.map(item => <Kpi key={item.abc} label={`Clase ${item.abc}`} value={`${num(item.skus, 0)} SKU`} hint={`${pct(item.share)} del consumo · ${compact(item.value)}`} color={ABC[item.abc].color} active={show === item.abc} onClick={() => setShow(old => (old === item.abc ? '' : item.abc))}/>)}</div>
      {data.without_cost > 0 && <Notice tone="warning">{num(data.without_cost, 0)} productos consumidos no tienen costo y no entran en la clasificación.</Notice>}
      <div className="rq-columns wide-left"><Section title="Curva de Pareto" subtitle={`${Math.min(40, data.rows.length)} productos de mayor consumo · ${data.days} días analizados`}><Chart option={pareto} height={310} label="Curva de Pareto del valor de consumo" onPick={item => ctx.openSku(data.rows[item.dataIndex].code)}/></Section>
        <Section title="Participación en el consumo"><Chart option={donut} height={310} label="Participación de cada clase ABC" onPick={item => setShow(item.name)}/></Section></div>
      <div className="rq-columns">{data.evolution.length > 1 && <Section title="Evolución mensual" subtitle="Parte de los SKU consumidos cada mes según su clase"><Chart option={evolution} height={250} label="Evolución mensual de los SKU por clase ABC"/></Section>}
        <Section title="Resumen por línea"><DataTable name="abc_por_linea" rows={pivot} search={false} columns={[{ key: 'line', label: 'Línea' }, ...['A', 'B', 'C'].map(key => ({ key, label: `Consumo ${key}`, num: true, format: compact })), { key: 'value', label: 'Consumo', num: true, format: compact }, { key: 'stock_value', label: 'Existencias', num: true, format: compact }]}/></Section>
        {data.warehouses.length > 1 && <Section title="Clases por almacén" subtitle="Cantidad de SKU"><DataTable name="abc_por_almacen" rows={data.warehouses} rowKey="warehouse" search={false} columns={[{ key: 'warehouse', label: 'Almacén' }, ...['A', 'B', 'C'].map(key => ({ key, label: `Clase ${key}`, num: true }))]}/></Section>}</div>
      <DataTable name="clasificacion_abc" rowKey="code" rows={show ? data.rows.filter(row => row.abc === show) : data.rows} groups={['abc', 'line']} onRow={row => ctx.openSku(row.code)} columns={[{ key: 'code', label: 'Código SKU', render: row => <b>{row.code}</b> }, { key: 'description', label: 'Descripción', wide: true }, { key: 'abc', label: 'ABC', render: row => <Badge meta={ABC[row.abc]}/> }, { key: 'criticality', label: 'Criticidad', value: row => LEVEL[row.criticality] }, { key: 'line', label: 'Línea' }, { key: 'unit', label: 'U.M.' }, { key: 'qty', label: 'Consumo', num: true }, { key: 'value', label: 'Valor consumido', num: true, sum: true, format: money }, { key: 'share', label: 'Participación', num: true, sum: true, format: pct }, { key: 'cumulative', label: 'Acumulado', num: true, format: pct }, { key: 'stock_value', label: 'Valor en existencias', num: true, sum: true, format: money }]}/>
    </>)}</Loaded></div>;
}

// ---------------------------------------------------------------- rotación y cobertura
// En el eje X va el valor consumido: con stock estimado, las vueltas al año son solo la inversa de la cobertura.
export const scatterOption = rows => ({ grid: { ...grid, top: 40, bottom: 26, right: 26 }, legend, tooltip: tip({ formatter: item => { const row = item.data.row; return `<b>${safe(row.code)}</b> ${safe(row.description)}<br/>Rotación: ${num(row.turns, 1)} vueltas al año<br/>Cobertura: ${days(row.coverage)}<br/>Consumo: ${money(row.used_value)}`; } }),
  xAxis: { type: 'log', logBase: 10, name: 'Consumo del período (S/)', nameLocation: 'middle', nameGap: 26, nameTextStyle: axis.label, axisLabel: { ...axis.label, formatter: value => num(value, 1) }, splitLine: axis.line }, yAxis: { type: 'log', logBase: 10, name: 'Días de cobertura', nameTextStyle: { ...axis.label, align: 'left' }, nameGap: 8, axisLabel: { ...axis.label, formatter: value => num(value, 1) }, splitLine: axis.line },
  series: Object.entries(DAYS).map(([key, item]) => ({ name: item.label, type: 'scatter', color: item.color, symbol: { CRITICO: 'triangle', PREVENTIVO: 'diamond', ADECUADO: 'circle', ALTA: 'rect' }[key], symbolSize: 10, itemStyle: { opacity: .75, borderColor: '#fff', borderWidth: 1 }, data: rows.filter(row => row.coverage_class === key && row.used_value > 0).map(row => ({ value: [Math.max(1, row.used_value), Math.max(.1, row.coverage)], row })) })) });

export function MrpRotation({ ctx }) {
  const [scope, setScope] = useState({});
  const [tab, setTab] = useState('products');
  const [show, setShow] = useState('');
  const state = useLoad(`/api/mrp/rotation${query(scope)}`, ctx.version, ctx.fail);
  const data = state.data;
  const chart = useMemo(() => data?.rows && scatterOption(data.rows.filter(row => row.daily && row.turns !== null).sort((a, b) => b.used_value - a.used_value).slice(0, 400)), [data]);
  const rows = useMemo(() => (data?.rows || []).filter(row => !show || row.rotation === show || row.coverage_class === show.slice(2)), [data, show]);
  const pick = key => setShow(old => (old === key ? '' : key));
  return <div className="rq-stack"><ScopeFilters meta={ctx.meta} value={scope} onChange={setScope}/>
    <Loaded state={state}>{() => (data.days === null ? <NoHistory data={data} ctx={ctx}/> : <>
      <Segmented label="Vista" value={tab} onChange={setTab} options={[['products', 'Por producto'], ['supply', 'Abastecimiento por sede', data.supply.filter(row => row.status === 'RIESGO').length]]}/>
      {tab === 'products' ? <>
        <div className="rq-kpis">{Object.entries(ROTATION).map(([key, item]) => <Kpi key={key} label={item.label} color={item.color} value={num(data.rows.filter(row => row.rotation === key).length, 0)} active={show === key} onClick={() => pick(key)}/>)}{Object.entries(DAYS).map(([key, item]) => <Kpi key={key} label={key === 'ALTA' ? item.label : `Cobertura: ${item.label.toLowerCase()}`} color={item.color} value={num(data.rows.filter(row => row.coverage_class === key).length, 0)} active={show === `c-${key}`} onClick={() => pick(`c-${key}`)}/>)}</div>
        <Section title="Rotación y cobertura" subtitle="Cada punto es un producto. Abajo a la derecha: mucho consumo y stock para pocos días."><Chart option={chart} height={330} label="Dispersión de rotación y cobertura por producto" onPick={item => ctx.openSku(item.data.row.code)}/></Section>
        <DataTable name="rotacion_cobertura" rowKey="code" rows={rows} groups={['rotation', 'coverage_class', 'line']} onRow={row => ctx.openSku(row.code)} columns={[{ key: 'code', label: 'Código SKU', render: row => <b>{row.code}</b> }, { key: 'description', label: 'Descripción', wide: true }, { key: 'line', label: 'Línea' }, { key: 'unit', label: 'U.M.' }, { key: 'rotation', label: 'Rotación', value: row => ROTATION[row.rotation]?.label, render: row => <Badge meta={ROTATION[row.rotation]}/> },
          { key: 'coverage_class', label: 'Nivel de cobertura', value: row => DAYS[row.coverage_class]?.label, render: row => <Badge meta={DAYS[row.coverage_class]}/> }, { key: 'coverage', label: 'Cobertura (días)', num: true }, { key: 'available', label: 'Disponible', num: true }, { key: 'daily', label: 'Consumo diario', num: true }, { key: 'weekly', label: 'Semanal', num: true }, { key: 'monthly', label: 'Mensual', num: true }, { key: 'turns', label: 'Vueltas al año', num: true, render: row => <>{num(row.turns, 1)}{row.turns_estimated && row.turns !== null && <small title="Calculado con el stock actual porque no hay stocks anteriores">Estimado</small>}</> },
          { key: 'dispatches', label: 'Despachos', num: true }, { key: 'avg_dispatch', label: 'Promedio por despacho', num: true }, { key: 'gap', label: 'Días entre despachos', num: true }, { key: 'last', label: 'Último movimiento', format: date }, { key: 'idle', label: 'Días sin movimiento', num: true }, { key: 'depletion', label: 'Se agota', format: date }, { key: 'next_supply', label: 'Próximo abastecimiento', format: date }, { key: 'value', label: 'Valor en existencias', num: true, sum: true, format: money }]}/></>
        : <><Notice>Compara lo que se envía a cada sede con lo que consume. Si el envío alcanza para menos días que el intervalo entre envíos, la sede queda sin stock. Cuando no hay consumo propio registrado, se estima con lo enviado.</Notice>
          <DataTable name="abastecimiento_por_sede" rows={data.supply} groups={['dest', 'status']} empty="Aún no hay envíos repetidos a una misma sede." initialSort={{ key: 'risk_days', down: true }} columns={[{ key: 'dest', label: 'Sede' }, { key: 'code', label: 'Código SKU', render: row => <b>{row.code}</b> }, { key: 'description', label: 'Descripción', wide: true }, { key: 'status', label: 'Situación', value: row => (row.status === 'RIESGO' ? 'Riesgo de quiebre' : 'Cubierto'), render: row => <Badge meta={row.status === 'RIESGO' ? { label: 'Riesgo de quiebre', color: '#DC2626' } : { label: 'Cubierto', color: '#16A34A' }}/> }, { key: 'risk_days', label: 'Días sin cobertura', num: true }, { key: 'avg_dispatch', label: 'Envío promedio', num: true }, { key: 'daily', label: 'Consumo diario', num: true, render: row => <>{num(row.daily)}{row.estimated && <small>Estimado</small>}</> }, { key: 'cover', label: 'Alcanza (días)', num: true }, { key: 'gap', label: 'Se envía cada (días)', num: true }, { key: 'dispatches', label: 'Envíos', num: true }, { key: 'last_qty', label: 'Último envío', num: true }, { key: 'last', label: 'Fecha último envío', format: date }, { key: 'runs_out', label: 'Se agota', format: date }]}/></>}
    </>)}</Loaded></div>;
}

// ---------------------------------------------------------------- pronóstico
const TREND = { CRECE: { label: 'Creciente', color: '#2563EB' }, DISMINUYE: { label: 'Decreciente', color: '#EA580C' }, ESTABLE: { label: 'Estable', color: '#64748B' } };

export function forecastOption(actual, labels, result, format = num) {
  const all = [...actual.map(item => item.label), ...labels], n = actual.length;
  const last = result && actual.length ? actual[n - 1].qty : null;
  return { grid, legend, tooltip: tip({ trigger: 'axis', formatter: items => `<b>${safe(items[0].axisValue)}</b>${items.filter(item => item.value !== null && item.value !== undefined && !(item.seriesName === 'Pronóstico' && item.dataIndex < n)).map(item => `<br/>${item.marker}${item.seriesName}: <b>${format(item.value)}</b>`).join('')}` }), xAxis: { type: 'category', data: all, axisLabel: { ...axis.label, hideOverlap: true } }, yAxis: { type: 'value', min: 0, axisLabel: { ...axis.label, formatter: value => num(value, 0) }, splitLine: axis.line },
    series: [{ name: 'Consumo real', type: 'line', color: BLUE, symbolSize: 6, lineStyle: { width: 2 }, data: all.map((_, i) => actual[i]?.qty ?? null) },
      ...(result ? [{ name: 'Lo que se habría pronosticado', type: 'line', color: TEAL, symbolSize: 5, lineStyle: { width: 2, type: 'dotted' }, data: all.map((_, i) => (i >= result.first_test && i < n ? result.fitted[i - result.first_test] : null)) },
        { name: 'Pronóstico', type: 'line', color: ORANGE, symbolSize: 7, lineStyle: { width: 2, type: 'dashed' }, data: all.map((_, i) => (i === n - 1 ? last : i >= n ? result.forecast[i - n] : null)) }] : [])] };
}

export function MrpForecast({ ctx }) {
  const [scope, setScope] = useState({ grain: 'month' });
  const [code, setCode] = useState(ctx.focus.search || '');
  const state = useLoad(`/api/mrp/forecast${query(scope)}`, ctx.version, ctx.fail);
  const unit = scope.grain === 'week' ? 'semana' : 'mes';
  return <div className="rq-stack"><ScopeFilters meta={ctx.meta} value={scope} onChange={setScope}/><Segmented label="Detalle" value={scope.grain} onChange={grain => setScope(old => ({ ...old, grain }))} options={[['month', 'Mensual'], ['week', 'Semanal']]}/>
    <Loaded state={state}>{data => (!data.rows.length ? <Empty title="Aún no se puede pronosticar" text={data.periods ? `Hay ${data.periods} períodos completos y se necesitan ${data.min_periods}.${scope.grain === 'month' ? ' Prueba con el detalle semanal.' : ''}` : 'No hay consumos registrados. Carga los meses anteriores para proyectar la demanda.'}>{ctx.can('EXISTENCIAS') && <button type="button" className="primary" onClick={() => ctx.go('stock', { open: 'history' })}>Cargar consumos históricos</button>}</Empty> : <>
      <div className="rq-kpis"><Kpi label={`Demanda del próximo ${unit === 'mes' ? 'mes' : 'período'}`} value={compact(data.rows.reduce((sum, row) => sum + row.value, 0))} hint="Valorizada al costo"/><Kpi label="Productos proyectados" value={num(data.rows.length, 0)} hint={data.insufficient ? `${num(data.insufficient, 0)} sin historial suficiente` : undefined}/><Kpi label="Con alerta de abastecimiento" color="#DC2626" value={num(data.rows.filter(row => row.alert).length, 0)} hint="Se agotan antes de poder reponer"/><Kpi label="Demanda creciente" color="#2563EB" value={num(data.rows.filter(row => row.direction === 'CRECE').length, 0)}/></div>
      <Notice>Cada producto usa el método que menos se equivocó con sus propios datos. Las cantidades son sugerencias: ninguna compra se genera sin tu autorización.</Notice>
      <DataTable name="pronostico" rowKey="code" rows={data.rows} groups={['line', 'direction']} onRow={row => setCode(row.code)} columns={[{ key: 'code', label: 'Código SKU', render: row => <b>{row.code}</b> }, { key: 'description', label: 'Descripción', wide: true }, { key: 'line', more: true, label: 'Línea' }, { key: 'unit', more: true, label: 'U.M.' }, { key: 'alert', label: 'Alerta', value: row => (row.alert ? 'Quiebre próximo' : ''), render: row => row.alert && <Badge meta={{ label: 'Quiebre próximo', color: '#DC2626' }}/> }, { key: 'last', label: unit === 'mes' ? 'Último mes' : 'Última semana', num: true }, { key: 'next', label: 'Pronóstico siguiente', num: true, render: row => <b>{num(row.next)}</b> }, { key: 'next3', label: `Próximos 3 ${unit === 'mes' ? 'meses' : 'períodos'}`, num: true }, { key: 'direction', label: 'Tendencia', value: row => TREND[row.direction]?.label, render: row => <Badge meta={TREND[row.direction]}/> },
        { key: 'seasonal', label: 'Estacional', value: row => (row.seasonal === null ? 'Sin 2 años de datos' : row.seasonal ? 'Sí' : 'No') }, { key: 'wape', label: 'Error', num: true, format: pct, help: 'Diferencia promedio entre lo pronosticado y lo real' }, { key: 'bias', label: 'Sesgo', num: true, format: pct, help: 'Positivo: pronostica de más. Negativo: de menos' }, { key: 'method', label: 'Método' }, { key: 'available', label: 'Disponible', num: true }, { key: 'coming', label: 'Por llegar', num: true }, { key: 'coverage', label: 'Cobertura (días)', num: true }, { key: 'depletion', label: 'Se agota', format: date }, { key: 'suggested', label: 'Reposición sugerida', num: true }]}/>
    </>)}</Loaded>
    {code && <ForecastDetail code={code} scope={scope} ctx={ctx} onClose={() => setCode('')}/>}</div>;
}

function ForecastDetail({ code, scope, ctx, onClose }) {
  const [grain, setGrain] = useState(scope.grain);
  const [dest, setDest] = useState('');
  const state = useLoad(`/api/mrp/forecast/${encodeURIComponent(code)}${query({ warehouse_id: scope.warehouse_id, dest })}`, ctx.version, ctx.fail);
  const data = state.data, view = data?.grains[grain];
  const chart = useMemo(() => view && forecastOption(view.actual.slice(-36), view.future, view.result && { ...view.result, first_test: view.result.first_test - Math.max(0, view.actual.length - 36) }), [view]);
  return <Dialog title={`Pronóstico de ${code}`} subtitle={data?.description} size="xl" onClose={onClose}><Loaded state={state}>{() => <div className="rq-stack">
    <div className="mrp-actions"><Segmented label="Detalle" value={grain} onChange={setGrain} options={[['week', 'Semanal'], ['month', 'Mensual']]}/>{data.dests.length > 0 && <label className="mrp-group">Destino<select value={dest} onChange={event => setDest(event.target.value)}><option value="">Todos</option>{data.dests.map(item => <option key={item}>{item}</option>)}</select></label>}</div>
    {!view.result && <Notice tone="warning">{view.periods ? `Hay ${view.periods} períodos completos; se necesitan ${data.min_periods} para pronosticar.` : 'Sin consumos registrados.'}</Notice>}
    {view.result?.wape > 50 && <Notice tone="warning">Poca confiabilidad: el consumo es muy irregular y el mejor método se equivocó en promedio {pct(view.result.wape)}. Úsalo solo como referencia.</Notice>}
    {view.actual.length > 0 && <Chart option={chart} height={290} label={`Consumo real y pronóstico de ${code}`}/>}
    <InfoGrid items={[['Próximo trimestre', data.quarter === null ? 'Sin datos suficientes' : `${num(data.quarter)} ${data.unit}`], ['Consumo diario esperado', num(data.per_day, 2)], ['Disponible', num(data.outlook.available)], ['Por llegar', num(data.outlook.coming)], ['Cobertura', days(data.outlook.coverage)], ['Se agota', date(data.outlook.depletion)], ['Reposición sugerida', num(data.outlook.suggested)]]}/>
    {view.result && <div className="rq-columns"><Section title="Precisión de los métodos" subtitle={`Probados con ${view.result.tests} períodos ya conocidos`}><DataTable search={false} rowKey="method" rows={view.result.comparison} columns={[{ key: 'method', label: 'Método', render: row => (row.best ? <b>{row.method} (en uso)</b> : row.method) }, { key: 'mae', label: 'Error promedio', num: true }, { key: 'wape', label: 'Error %', num: true, format: pct }]}/></Section>
      {data.per_day > 0 && <Simulator key={`${code}${dest}`} data={data} ctx={ctx}/>}</div>}
    {grain === 'month' && view.periods > 0 && <p className="rq-note">{view.season ? `${view.season.seasonal ? 'Demanda estacional.' : 'Sin estacionalidad marcada.'} Índices: ${view.season.months.map(item => `${item.month} ${num(item.index)}`).join(' · ')}` : 'La estacionalidad se evalúa con 24 meses de historial o más.'}</p>}
  </div>}</Loaded></Dialog>;
}

function Simulator({ data, ctx }) {
  const [form, setForm] = useState({ demand_change: 0, order_qty: data.outlook.suggested || 0, arrival_days: data.outlook.lead, days: 90 });
  const [out, setOut] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (name, label, min = 0, max) => <Field label={label}><input type="number" required min={min} max={max} step={name.endsWith('days') ? 1 : 'any'} value={form[name]} onChange={event => { setForm(old => ({ ...old, [name]: event.target.value })); setOut(null); }}/></Field>;
  const chart = useMemo(() => out && { grid: { ...grid, top: 12 }, tooltip: tip({ trigger: 'axis', valueFormatter: num }), xAxis: { type: 'category', data: out.series.map(item => date(item.day)), axisLabel: { ...axis.label, hideOverlap: true } }, yAxis: { type: 'value', axisLabel: axis.label, splitLine: axis.line }, series: [{ name: 'Stock proyectado', type: 'line', step: 'end', color: BLUE, showSymbol: false, lineStyle: { width: 2 }, areaStyle: { opacity: .1 }, data: out.series.map(item => item.stock) }] }, [out]);
  async function run(event) {
    event.preventDefault(); setBusy(true);
    try { setOut(await api('/api/mrp/simulate', { method: 'POST', body: JSON.stringify({ available: data.outlook.available, daily: data.per_day, ...Object.fromEntries(Object.entries(form).map(([key, value]) => [key, Number(value)])) }) })); } catch (error) { ctx.fail(error); }
    setBusy(false);
  }
  return <Section title="Simular escenario" subtitle="Solo calcula: no registra compras."><form className="rq-form-stack" onSubmit={run}><div className="rq-grid">{field('demand_change', 'Cambio en la demanda (%)', -100, 1000)}{field('order_qty', `Compra (${data.unit})`)}{field('arrival_days', 'Llega en (días)', 0, 365)}{field('days', 'Horizonte (días)', 7, 365)}</div><button type="submit" className="secondary mrp-start" disabled={busy}><Calculator size={15}/> Simular</button></form>
    {out && <div aria-live="polite"><p className={out.stockout ? 'rq-danger-text' : 'rq-ok-text'}>{out.stockout ? `Se queda sin stock el ${date(out.stockout)}; ${num(out.unserved)} ${data.unit} sin atender.` : `El stock alcanza para los ${form.days} días.`}</p><Chart option={chart} height={190} label="Stock proyectado día a día"/></div>}</Section>;
}
