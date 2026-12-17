import { useEffect, useRef, useState } from 'react';
import { ChartLine, Download, Maximize2, Table2 } from 'lucide-react';
import { init, use } from 'echarts/core';
import { BarChart, CustomChart, LineChart } from 'echarts/charts';
import { AriaComponent, DataZoomComponent, GridComponent, MarkLineComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { compactMoney, decimal, integer, money, percentage, plural, pp, signedMoney } from './dashboardData';
import { heat, palette, toneLabel } from './dashboardTheme';
import { Segmented, Swatch } from './dashboardUi';

use([BarChart, CustomChart, LineChart, AriaComponent, DataZoomComponent, GridComponent, MarkLineComponent, TooltipComponent, CanvasRenderer]);

const font = 'Montserrat, system-ui, sans-serif';
const textStyle = { fontFamily: font, color: palette.muted, fontSize: 11 };
const tooltip = { renderMode: 'richText', confine: true, padding: [10, 12], backgroundColor: '#fff', borderColor: palette.border,
  borderWidth: 1, textStyle: { fontFamily: font, color: palette.ink, fontSize: 12, lineHeight: 18 } };
const grid = { left: 8, right: 16, top: 26, bottom: 8, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' };
const splitLine = { lineStyle: { color: palette.grid } };
const quiet = { axisTick: { show: false }, axisLine: { show: false } };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const floor5 = value => Math.floor(value / 5) * 5;
const truncate = (text, size = 18) => (text || '').length > size ? `${text.slice(0, size - 1)}…` : text || '';
const metaLine = meta => ({ silent: true, symbol: 'none', lineStyle: { type: 'dashed', width: 1.5, color: palette.meta },
  label: { formatter: `Meta ${decimal(meta, 0)} %`, color: palette.soft, fontFamily: font, fontSize: 11, fontWeight: 600 } });
const zoomY = (rows, visible = 14) => rows > visible
  ? [{ type: 'inside', yAxisIndex: [0, 1], startValue: 0, endValue: visible - 1, zoomOnMouseWheel: false, moveOnMouseWheel: true },
     { type: 'slider', yAxisIndex: [0, 1], right: 0, width: 10, startValue: 0, endValue: visible - 1, showDetail: false, brushSelect: false }]
  : [];

// ---------- Imágenes (PNG y PDF) ----------

const loadImage = src => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = reject;
  image.src = src;
});

// Agrega la leyenda HTML sobre el gráfico para que la imagen exportada se lea sola.
async function withLegend(plotUrl, legend = []) {
  if (!legend.length) return plotUrl;
  const plot = await loadImage(plotUrl);
  const scale = 2;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = `${12 * scale}px ${font}`;
  const rows = [];
  let row = [], x = 0;
  for (const item of legend) {
    const width = (18 + ctx.measureText(item.label).width / scale + 20) * scale;
    if (x + width > plot.width && row.length) { rows.push(row); row = []; x = 0; }
    row.push(item);
    x += width;
  }
  if (row.length) rows.push(row);
  const legendHeight = rows.length * 24 * scale + 8 * scale;
  canvas.width = plot.width;
  canvas.height = plot.height + legendHeight;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = `${12 * scale}px ${font}`;
  ctx.textBaseline = 'middle';
  rows.forEach((items, line) => {
    let left = 8 * scale;
    const y = (12 + line * 24) * scale;
    for (const item of items) {
      const size = 10 * scale;
      ctx.save();
      if (item.shape === 'dash') {
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 1.5 * scale;
        ctx.setLineDash([3 * scale, 3 * scale]);
        ctx.beginPath();
        ctx.moveTo(left + size / 2, y - size * .6);
        ctx.lineTo(left + size / 2, y + size * .6);
        ctx.stroke();
      } else if (item.shape === 'dot' || item.shape === 'ring') {
        ctx.beginPath();
        ctx.arc(left + size / 2, y, size / 2, 0, Math.PI * 2);
        ctx.fillStyle = item.shape === 'ring' ? '#fff' : item.color;
        ctx.fill();
        if (item.shape === 'ring') { ctx.strokeStyle = item.color; ctx.lineWidth = 2 * scale; ctx.stroke(); }
      } else {
        ctx.fillStyle = item.color;
        ctx.fillRect(left, y - size / 2, size, size);
        if (item.bordered) {
          ctx.strokeStyle = heat.none.border;
          ctx.setLineDash([2 * scale, 2 * scale]);
          ctx.strokeRect(left, y - size / 2, size, size);
        }
      }
      ctx.restore();
      ctx.fillStyle = palette.soft;
      ctx.fillText(item.label, left + size + 6 * scale, y);
      left += size + 6 * scale + ctx.measureText(item.label).width + 20 * scale;
    }
  });
  ctx.drawImage(plot, 0, legendHeight);
  return canvas.toDataURL('image/png');
}

async function downloadImage(image, filename, title, context = []) {
  const [plot, logo] = await Promise.all([loadImage(image), loadImage('/grupo-isamisa-logo.png')]);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(plot.width, 860);
  const ctx = canvas.getContext('2d');
  ctx.font = `19px ${font}`;
  const lines = [];
  for (const item of context) {
    let line = '';
    for (const word of item.split(' ')) {
      if (line && ctx.measureText(`${line} ${word}`).width > canvas.width - 60) { lines.push(line); line = ''; }
      line += (line ? ' ' : '') + word;
    }
    if (line) lines.push(line);
  }
  const heading = 112 + lines.length * 27;
  canvas.height = plot.height + heading + 24;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(logo, 30, 22, 134, 134 * logo.height / logo.width);
  ctx.font = `bold 25px ${font}`;
  ctx.fillStyle = palette.navy;
  ctx.fillText(title, 30, 98, canvas.width - 60);
  ctx.fillStyle = palette.muted;
  ctx.font = `19px ${font}`;
  lines.forEach((line, index) => ctx.fillText(line, 30, 130 + index * 27));
  ctx.drawImage(plot, (canvas.width - plot.width) / 2, heading);
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = filename;
  link.click();
}

// ---------- Tarjeta de gráfico ----------

function ChartTable({ table, height }) {
  return <div className="ii-table-scroll ii-chart-table" style={{ maxHeight: height + 40 }}>
    <table className="ii-table">
      {table.caption && <caption>{table.caption}</caption>}
      <thead><tr>{table.columns.map(column => <th key={column.key} scope="col" className={column.numeric ? 'ii-num' : undefined}>{column.label}</th>)}</tr></thead>
      <tbody>{table.rows.map(row => <tr key={row.key} className={row.total ? 'ii-chart-total' : undefined}>
        {table.columns.map((column, index) => index === 0
          ? <th key={column.key} scope="row">{row.cells[column.key]}</th>
          : <td key={column.key} className={column.numeric ? 'ii-num' : undefined}>{row.cells[column.key]}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function ChartCard({ chart, onFilter, register, children, exportContext = [], reportError = () => {}, className = '' }) {
  const node = useRef(null);
  const panel = useRef(null);
  const instance = useRef(null);
  const width = useRef(0);
  const filter = useRef(onFilter);
  const latest = useRef(chart);
  const [mode, setMode] = useState('chart');
  filter.current = onFilter;
  latest.current = chart;
  const { id, title, subtitle, legend = [], option, table, height = 300, note, empty } = chart;
  const hasOption = Boolean(option);

  useEffect(() => {
    if (!hasOption || !node.current) return undefined;
    const target = node.current;
    const plot = init(target);
    instance.current = plot;
    const observer = new ResizeObserver(entries => {
      const box = entries[0]?.contentRect;
      if (box?.width) width.current = box.width;
      plot.resize();
    });
    observer.observe(target);
    plot.on('click', event => {
      const patch = event.data?.filter;
      if (patch) filter.current?.(patch);
    });
    register?.(id, title, () => withLegend(plot.getDataURL({ pixelRatio: 2, backgroundColor: '#fff' }), latest.current.legend));
    return () => {
      register?.(id);
      observer.disconnect();
      plot.dispose();
      instance.current = null;
    };
  }, [hasOption, id, title, register]);

  useEffect(() => {
    if (!option || !instance.current) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    instance.current.setOption({
      animation: !reduced, animationDuration: 380, animationDurationUpdate: 240, textStyle,
      aria: { enabled: true, label: { description: [title, subtitle].filter(Boolean).join('. ') } },
      ...option,
    }, { notMerge: true });
    instance.current.resize();
  }, [option, title, subtitle]);

  useEffect(() => {
    if (mode === 'chart') instance.current?.resize();
  }, [mode]);

  async function download() {
    try {
      const image = await withLegend(instance.current.getDataURL({ pixelRatio: 2, backgroundColor: '#fff' }), legend);
      await downloadImage(image, `isamisa-${id}.png`, title, exportContext);
    } catch {
      reportError('No se pudo descargar el gráfico en PNG.');
    }
  }
  function fullscreen() {
    const request = document.fullscreenElement ? document.exitFullscreen() : panel.current.requestFullscreen();
    request.catch(() => reportError('No se pudo abrir el gráfico en pantalla completa.'));
  }

  const tableMode = mode === 'table' && table;
  return <section className={`ii-card ii-chart ${className}`} ref={panel} aria-labelledby={`ii-chart-${id}`}>
    <header className="ii-card-head">
      <div><h3 id={`ii-chart-${id}`}>{title}</h3>{subtitle && <p>{subtitle}</p>}</div>
      {hasOption && <div className="ii-chart-actions">
        {table && <Segmented label="Vista del gráfico" value={mode} onChange={setMode} options={[
          { value: 'chart', label: 'Gráfico', icon: <ChartLine size={14} aria-hidden="true"/> },
          { value: 'table', label: 'Tabla', icon: <Table2 size={14} aria-hidden="true"/> },
        ]}/>}
        <button type="button" className="ii-button ii-icon" onClick={download} aria-label={`Descargar ${title} en PNG`} title="Descargar PNG"><Download size={16}/></button>
        {document.fullscreenEnabled && <button type="button" className="ii-button ii-icon" onClick={fullscreen}
          aria-label={`Ver ${title} en pantalla completa`} title="Pantalla completa"><Maximize2 size={16}/></button>}
      </div>}
    </header>
    {hasOption && legend.length > 0 && !tableMode && <div className="ii-legend">
      {legend.map(item => <span key={item.label}><Swatch color={item.color} shape={item.shape} bordered={item.bordered}/>{item.label}</span>)}
    </div>}
    {hasOption && children}
    {hasOption
      ? <div className="ii-chart-body">
          <div ref={node} className={`ii-chart-canvas ${tableMode ? 'ii-chart-offscreen' : ''}`} aria-hidden={tableMode ? 'true' : undefined}
            style={{ height, width: tableMode && width.current ? width.current : undefined }}/>
          {tableMode && <ChartTable table={table} height={height}/>}
        </div>
      : <p className="ii-empty">{empty}</p>}
    {hasOption && note && <p className="ii-chart-note">{note}</p>}
  </section>;
}

// ---------- Evolución del ERI ----------

export function evolutionChart(view, rules) {
  const { months, hasData, rangeLabel } = view.evolution;
  const meta = rules.meta;
  const withInitial = months.some(month => month.initial != null);
  const values = months.flatMap(month => [month.eri, withInitial ? month.initial : null]).filter(value => value != null);
  const min = clamp(floor5(Math.min(meta - 5, ...values)), 0, 95);
  const last = key => months.findLastIndex(month => month[key] != null);
  const lastEri = last('eri'), lastInitial = last('initial');
  const point = (key, index, text, position) => {
    const month = months[index];
    const label = index === (key === 'eri' ? lastEri : lastInitial)
      ? { show: true, position, formatter: `${text} ${percentage(month[key])}`, color: palette.ink, fontFamily: font, fontSize: 11, fontWeight: 600 }
      : undefined;
    return { value: month[key], filter: month.filter, label };
  };
  const tooltipText = params => {
    const month = months[params[0]?.dataIndex ?? 0];
    return [month.label, `ERI ${percentage(month.eri)}`, withInitial ? `ERI inicial ${percentage(month.initial)}` : null,
      month.audits ? plural(month.audits, 'auditoría cerrada', 'auditorías cerradas') : 'Sin auditorías cerradas'].filter(Boolean).join('\n');
  };
  const series = [{
    name: 'ERI', type: 'line', connectNulls: false, symbol: 'circle', symbolSize: 8, z: 3,
    lineStyle: { width: 2, color: palette.eri }, itemStyle: { color: palette.eri, borderColor: '#fff', borderWidth: 2 },
    data: months.map((_, index) => point('eri', index, 'ERI', 'right')),
    markLine: { ...metaLine(meta), label: { ...metaLine(meta).label, position: 'insideStartTop' }, data: [{ yAxis: meta }] },
  }];
  if (withInitial) series.push({
    name: 'ERI inicial', type: 'line', connectNulls: false, symbol: 'emptyCircle', symbolSize: 7,
    lineStyle: { width: 2, type: 'dashed', color: palette.previous }, itemStyle: { color: palette.previous, borderWidth: 2 },
    data: months.map((_, index) => point('initial', index, 'Inicial', 'right')),
  });
  return {
    id: 'evolucion',
    title: 'Evolución del ERI',
    subtitle: `Exactitud de las auditorías cerradas en cada mes, ${rangeLabel}.`,
    legend: [{ label: 'ERI', color: palette.eri, shape: 'dot' },
      ...(withInitial ? [{ label: 'ERI inicial (primer conteo)', color: palette.previous, shape: 'dash' }] : []),
      { label: `Meta ${decimal(meta, 0)} %`, color: palette.meta, shape: 'dash' }],
    height: 300,
    note: withInitial
      ? 'La línea gris discontinua es el ERI inicial: el resultado del primer conteo, antes de los reconteos. Haz clic en un mes para ver solo ese periodo.'
      : 'Haz clic en un mes para ver solo ese periodo.',
    empty: 'No hay auditorías cerradas en este periodo. Amplía el rango para ver la evolución.',
    option: hasData ? {
      grid: { ...grid, right: 92, top: 30 },
      tooltip: { ...tooltip, trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: palette.border } }, formatter: tooltipText },
      xAxis: { type: 'category', data: months.map(month => month.short), ...quiet, axisLine: { show: true, lineStyle: { color: palette.border } },
        axisLabel: { color: palette.muted, fontFamily: font, fontSize: 11 } },
      yAxis: { type: 'value', min, max: 100, interval: 5, splitLine, ...quiet,
        axisLabel: { color: palette.muted, fontFamily: font, fontSize: 11, formatter: value => `${value} %` } },
      series,
    } : null,
    table: {
      caption: 'ERI mensual de las auditorías cerradas',
      columns: [{ key: 'month', label: 'Mes' }, { key: 'eri', label: 'ERI', numeric: true },
        ...(withInitial ? [{ key: 'initial', label: 'ERI inicial', numeric: true }] : []), { key: 'audits', label: 'Auditorías cerradas', numeric: true }],
      rows: months.map(month => ({ key: month.key, cells: { month: month.label, eri: percentage(month.eri),
        initial: percentage(month.initial), audits: integer(month.audits) } })),
    },
  };
}

// ---------- ERI por almacén (pesas) ----------

function deltaRich(delta) {
  if (delta == null) return '';
  const rounded = Math.round(delta * 10) / 10;
  const style = rounded > 0 ? 'good' : rounded < 0 ? 'bad' : 'flat';
  return `{${style}|${pp(delta)}}`;
}

export function warehouseChart(view, rules) {
  const meta = rules.meta;
  const noun = view.byLocation ? 'ubicación' : 'almacén';
  const rows = view.warehouses.filter(row => row.current != null);
  const values = rows.flatMap(row => [row.current, row.previous]).filter(value => value != null);
  const min = clamp(Math.min(view.eri.scaleMin ?? 85, floor5(Math.min(rules.critico, ...values))), 0, 95);
  const height = clamp(Math.min(rows.length, 14) * 36 + 64, 220, 560);
  function renderItem(params, api) {
    const index = api.value(0);
    const current = api.coord([api.value(1), index]);
    const hasPrevious = !Number.isNaN(api.value(2));
    const previous = hasPrevious ? api.coord([api.value(2), index]) : null;
    const children = [];
    if (previous) {
      children.push({ type: 'line', shape: { x1: previous[0], y1: previous[1], x2: current[0], y2: current[1] },
        style: { stroke: palette.previous, lineWidth: 2 } });
      children.push({ type: 'circle', shape: { cx: previous[0], cy: previous[1], r: 5 },
        style: { fill: '#fff', stroke: palette.previous, lineWidth: 2 } });
    }
    children.push({ type: 'circle', shape: { cx: current[0], cy: current[1], r: 6 },
      style: { fill: palette.eri, stroke: '#fff', lineWidth: 2 } });
    return { type: 'group', children };
  }
  const tip = row => [row.name, `Actual ${percentage(row.current)}`, `Anterior ${percentage(row.previous)}`,
    row.delta != null ? `Variación ${pp(row.delta)}` : 'Sin cierre anterior para comparar',
    row.partial ? 'Calculada con las ubicaciones que tienen un cierre anterior.' : null,
    row.preliminary ? 'Incluye auditorías en curso: resultado preliminar.' : null].filter(Boolean).join('\n');
  return {
    id: 'eri-almacen',
    title: view.byLocation ? 'ERI por ubicación' : 'ERI por almacén',
    subtitle: `Última auditoría de cada ${noun} frente a su cierre anterior. Los resultados más bajos van primero.`,
    legend: [{ label: 'Cierre anterior', color: palette.previous, shape: 'ring' }, { label: 'Actual', color: palette.eri, shape: 'dot' },
      { label: `Meta ${decimal(meta, 0)} %`, color: palette.meta, shape: 'dash' }],
    height,
    note: `El punto azul es el resultado actual y el círculo gris, el del cierre anterior. Haz clic en una fila para filtrar todo el dashboard por ese ${noun}.`,
    empty: 'Todavía no hay auditorías con líneas contadas en esta selección.',
    option: rows.length ? {
      grid: { ...grid, top: 28, right: rows.length > 14 ? 20 : 8 },
      tooltip: { ...tooltip, trigger: 'item', formatter: params => tip(rows[params.dataIndex] || {}) },
      xAxis: { type: 'value', min, max: 100, interval: 5, splitLine, ...quiet,
        axisLabel: { color: palette.muted, fontFamily: font, fontSize: 11, formatter: value => `${value} %` } },
      yAxis: [
        { type: 'category', inverse: true, data: rows.map(row => row.name), ...quiet,
          axisLabel: { color: palette.ink, fontFamily: font, fontSize: 12, formatter: value => truncate(value, 18) } },
        { type: 'category', inverse: true, position: 'right', data: rows.map(row => row.key), ...quiet,
          axisLabel: { fontFamily: font, fontSize: 12, formatter: (_, index) => `{v|${percentage(rows[index].current)}} ${deltaRich(rows[index].delta)}`,
            rich: { v: { color: palette.ink, fontWeight: 600, fontFamily: font, fontSize: 12 },
              good: { color: palette.goodText, fontWeight: 600, fontFamily: font, fontSize: 11 },
              bad: { color: palette.badText, fontWeight: 600, fontFamily: font, fontSize: 11 },
              flat: { color: palette.muted, fontWeight: 600, fontFamily: font, fontSize: 11 } } } },
      ],
      dataZoom: zoomY(rows.length),
      series: [
        { type: 'custom', renderItem, encode: { x: [1, 2], y: 0 }, clip: true,
          data: rows.map((row, index) => ({ value: [index, row.current, row.previous ?? NaN], filter: row.filter })) },
        { type: 'line', data: [], silent: true, markLine: { ...metaLine(meta), label: { ...metaLine(meta).label, position: 'start', distance: 6 }, data: [{ xAxis: meta }] } },
      ],
    } : null,
    table: {
      caption: `ERI actual y del cierre anterior por ${noun}`,
      columns: [{ key: 'name', label: view.byLocation ? 'Ubicación' : 'Almacén' }, { key: 'current', label: 'Actual', numeric: true },
        { key: 'previous', label: 'Cierre anterior', numeric: true }, { key: 'delta', label: 'Variación', numeric: true }, { key: 'tone', label: 'Estado' }],
      rows: view.warehouses.map(row => ({ key: row.key, cells: { name: row.preliminary ? `${row.name} (preliminar)` : row.name,
        current: percentage(row.current), previous: percentage(row.previous), delta: pp(row.delta), tone: toneLabel[row.tone] || '—' } })),
    },
  };
}

// ---------- Mapa de calor ----------

export function heatmapChart(view, rules) {
  const { columns, rows } = view.heatmap;
  const hasData = rows.some(row => row.cells.some(cell => cell.eri != null));
  const noun = view.byLocation ? 'ubicación' : 'almacén';
  const cells = rows.flatMap((row, y) => row.cells.map((cell, x) => ({ row, cell, x, y })));
  const height = clamp(rows.length * 34 + 70, 180, 620);
  function renderItem(params, api) {
    const item = cells[params.dataIndex];
    const center = api.coord([item.x, item.y]);
    const size = api.size([1, 1]);
    const width = Math.max(size[0] - 4, 2), tall = Math.max(size[1] - 4, 2);
    const shape = { x: center[0] - width / 2, y: center[1] - tall / 2, width, height: tall, r: 4 };
    if (item.cell.eri == null) {
      return { type: 'rect', shape, style: { fill: heat.none.fill, stroke: heat.none.border, lineWidth: 1, lineDash: [3, 3] } };
    }
    const colors = heat[item.cell.tone] || heat.good;
    return { type: 'group', children: [
      { type: 'rect', shape, style: { fill: colors.fill } },
      ...(width >= 30 ? [{ type: 'text', style: { x: center[0], y: center[1], text: decimal(item.cell.eri, 1), align: 'center', verticalAlign: 'middle',
        fill: colors.text, font: `600 11px ${font}` } }] : []),
    ] };
  }
  const tip = params => {
    const { row, cell } = cells[params.dataIndex];
    const column = columns.find(entry => entry.key === cell.key);
    if (cell.eri == null) return `${row.name} · ${column?.label}\nSin auditoría cerrada`;
    return [`${row.name} · ${column?.label}`, `ERI ${percentage(cell.eri)}`,
      plural(cell.audits, 'auditoría cerrada', 'auditorías cerradas'), toneLabel[cell.tone]].join('\n');
  };
  const range = (from, to) => `${decimal(from, 0)}–${decimal(to, 0)}`;
  return {
    id: 'mapa-calor',
    title: 'Mapa de calor del ERI',
    subtitle: `ERI mensual de cada ${noun} según sus auditorías cerradas. Mientras más intenso el rojo, más lejos estuvo de la meta.`,
    legend: [
      { label: `En meta ≥ ${decimal(rules.meta, 0)}`, color: heat.good.fill, shape: 'square' },
      { label: `Bajo la meta ${range(rules.alerta, rules.meta)}`, color: heat.warning.fill, shape: 'square' },
      { label: `En alerta ${range(rules.critico, rules.alerta)}`, color: heat.serious.fill, shape: 'square' },
      { label: `Crítico < ${decimal(rules.critico, 0)}`, color: heat.critical.fill, shape: 'square' },
      { label: 'Sin auditoría', color: heat.none.fill, shape: 'square', bordered: true },
    ],
    height,
    note: 'Valores en %. Haz clic en una celda para ver ese mes y ese ' + noun + '.',
    empty: 'No hay auditorías cerradas en este periodo para armar el mapa.',
    option: hasData ? {
      grid: { ...grid, top: 8, right: 8 },
      tooltip: { ...tooltip, trigger: 'item', formatter: tip },
      xAxis: { type: 'category', position: 'top', data: columns.map(column => column.short), ...quiet, splitLine: { show: false },
        axisLabel: { color: palette.muted, fontFamily: font, fontSize: 11 } },
      yAxis: { type: 'category', inverse: true, data: rows.map(row => row.name), ...quiet, splitLine: { show: false },
        axisLabel: { color: palette.ink, fontFamily: font, fontSize: 12, formatter: value => truncate(value, 18) } },
      series: [{ type: 'custom', renderItem, encode: { x: 0, y: 1 },
        data: cells.map(({ cell, x, y }) => ({ value: [x, y, cell.eri ?? NaN], filter: cell.eri == null ? null : cell.filter })) }],
    } : null,
    table: {
      caption: `ERI mensual por ${noun} (auditorías cerradas)`,
      columns: [{ key: 'name', label: view.byLocation ? 'Ubicación' : 'Almacén' }, ...columns.map(column => ({ key: column.key, label: column.short, numeric: true }))],
      rows: rows.map(row => ({ key: row.key, cells: Object.fromEntries([['name', row.name],
        ...row.cells.map(cell => [cell.key, cell.eri == null ? '—' : decimal(cell.eri, 1)])]) })),
    },
  };
}

// ---------- Desviación valorizada (barras divergentes) ----------

export function deviationChart(kind, view) {
  const byFamily = kind === 'family';
  const rows = byFamily ? view.deviation.byFamily : view.deviation.byWarehouse;
  const { currency, symbol } = view;
  const noun = byFamily ? 'familia' : view.byLocation ? 'ubicación' : 'almacén';
  const has = rows.some(row => (row.short || 0) > 0 || (row.over || 0) > 0);
  const extent = Math.max(1, ...rows.map(row => Math.max(row.short || 0, row.over || 0))) * 1.75;
  const totalShort = rows.reduce((sum, row) => sum + (row.short || 0), 0);
  const height = clamp(Math.min(rows.length, 14) * 36 + 56, 200, 520);
  const label = position => ({ show: true, position, distance: 6, color: palette.ink, fontFamily: font, fontSize: 11, fontWeight: 600,
    formatter: params => (Math.abs(params.value) > 0 ? compactMoney(Math.abs(params.value), currency) : '') });
  const tip = params => {
    const row = rows[params[0]?.dataIndex ?? 0];
    const share = totalShort > 0 && row.short != null ? ` · ${percentage(row.short / totalShort * 100)} del total` : '';
    return [row.name, `Faltantes ${money(row.short, currency)}${share}`, `Excedentes ${money(row.over, currency)}`,
      `Neto ${signedMoney(row.net, currency)}`, row.filter ? null : 'Agrupa el resto de familias.'].filter(Boolean).join('\n');
  };
  const totals = view.deviation.totals;
  return {
    id: byFamily ? 'desviacion-familia' : 'desviacion-almacen',
    title: byFamily ? 'Desviación valorizada por familia' : `Desviación valorizada por ${noun}`,
    subtitle: byFamily
      ? `Las familias con más faltantes, en ${symbol}. El resto se agrupa en «Otras familias».`
      : `Faltantes a la izquierda y excedentes a la derecha, en ${symbol}. Ordenado de mayor a menor faltante.`,
    legend: [{ label: 'Faltantes', color: palette.short }, { label: 'Excedentes', color: palette.over }],
    height,
    note: byFamily
      ? 'Montos de la última auditoría de cada ubicación. Haz clic en una familia para filtrar el dashboard.'
      : 'Montos de la última auditoría de cada ubicación. El neto resta los faltantes a los excedentes.',
    empty: `No hay diferencias valorizadas en ${symbol} para esta selección.`,
    option: has ? {
      grid: { ...grid, top: 8, right: 8 },
      tooltip: { ...tooltip, trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(11,46,77,.05)' } }, formatter: tip },
      xAxis: { type: 'value', min: -extent, max: extent, splitNumber: 4, splitLine, ...quiet,
        axisLabel: { color: palette.muted, fontFamily: font, fontSize: 11, showMinLabel: false, showMaxLabel: false, formatter: value => compactMoney(Math.abs(value), currency) } },
      yAxis: [
        { type: 'category', inverse: true, data: rows.map(row => row.name), ...quiet,
          axisLabel: { color: palette.ink, fontFamily: font, fontSize: 12, formatter: value => truncate(value, 18) } },
        { type: 'category', inverse: true, position: 'right', data: rows.map(row => row.key), ...quiet,
          axisLabel: { fontFamily: font, fontSize: 11, formatter: (_, index) => {
            const net = rows[index]?.net;
            if (net == null) return '';
            return `{l|Neto} {${net < 0 ? 'bad' : 'ink'}|${net < 0 ? '−' : ''}${compactMoney(Math.abs(net), currency)}}`;
          }, rich: { l: { color: palette.muted, fontFamily: font, fontSize: 11 },
            bad: { color: palette.badText, fontWeight: 600, fontFamily: font, fontSize: 11 },
            ink: { color: palette.ink, fontWeight: 600, fontFamily: font, fontSize: 11 } } } },
      ],
      dataZoom: zoomY(rows.length),
      series: [
        { name: 'Faltantes', type: 'bar', stack: 'dev', barMaxWidth: 18, label: label('left'),
          itemStyle: { color: palette.short, borderRadius: [4, 0, 0, 4], borderColor: '#fff', borderWidth: 1 },
          data: rows.map(row => ({ value: -(row.short || 0), filter: row.filter })) },
        { name: 'Excedentes', type: 'bar', stack: 'dev', barMaxWidth: 18, label: label('right'),
          itemStyle: { color: palette.over, borderRadius: [0, 4, 4, 0], borderColor: '#fff', borderWidth: 1 },
          data: rows.map(row => ({ value: row.over || 0, filter: row.filter })) },
      ],
    } : null,
    table: {
      caption: `Faltantes, excedentes y neto por ${noun} en ${symbol}`,
      columns: [{ key: 'name', label: byFamily ? 'Familia' : view.byLocation ? 'Ubicación' : 'Almacén' },
        { key: 'short', label: 'Faltantes', numeric: true }, { key: 'over', label: 'Excedentes', numeric: true }, { key: 'net', label: 'Neto', numeric: true }],
      rows: [...rows.map(row => ({ key: row.key, cells: { name: row.name, short: money(row.short, currency), over: money(row.over, currency),
        net: signedMoney(row.net, currency) } })),
      ...(totals?.short != null ? [{ key: '__total', total: true, cells: { name: 'Total', short: money(totals.short, currency),
        over: money(totals.over, currency), net: signedMoney(totals.net, currency) } }] : [])],
    },
  };
}
