import React, { useEffect, useRef } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, CircleAlert, Info, Minus } from 'lucide-react';
import { init, use } from 'echarts/core';
import { BarChart, HeatmapChart, LineChart } from 'echarts/charts';
import { AriaComponent, GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { hours, limaToday, num, pct } from './rqModel';

use([BarChart, HeatmapChart, LineChart, AriaComponent, GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent, CanvasRenderer]);

export const FONT = 'Montserrat, system-ui, sans-serif';
export const STAGE_COLORS = { cola: '#64748B', picking: '#2563EB', packing: '#7C3AED', embalado: '#0D9488', programado: '#CA8A04', ruta: '#EA580C' };
export const PRESETS = [['7', '7 días'], ['30', '30 días'], ['90', '90 días'], ['mes', 'Este mes']];
export const LEVEL = {
  danger: { icon: CircleAlert, label: 'Crítico' }, warning: { icon: AlertTriangle, label: 'Atención' },
  info: { icon: Info, label: 'Dato' }, success: { icon: CheckCircle2, label: 'Positivo' },
};

export function range(preset) {
  if (preset === 'mes') return { date_from: `${limaToday().slice(0, 8)}01`, date_to: limaToday() };
  return { date_from: limaToday(-(Number(preset) - 1)), date_to: limaToday() };
}
export const shortDate = iso => iso.slice(5).split('-').reverse().join('/');

export function kpiValue(kpi, value = kpi.value) {
  if (value === null || value === undefined) return 'N/D';
  if (kpi.unit === '%') return pct(value);
  if (kpi.unit === 'h') return hours(value);
  return num(value, 1);
}

export function EChart({ option, height = 240, label, className = '' }) {
  const ref = useRef(null);
  const chart = useRef(null);
  useEffect(() => {
    chart.current = init(ref.current, null, { renderer: 'canvas' });
    const observer = new ResizeObserver(() => chart.current?.resize());
    observer.observe(ref.current);
    return () => { observer.disconnect(); chart.current?.dispose(); chart.current = null; };
  }, []);
  useEffect(() => {
    chart.current?.setOption({ aria: { enabled: true, label: { description: label } }, textStyle: { fontFamily: FONT }, ...option }, true);
  }, [option, label]);
  return <div ref={ref} style={{ height }} role="img" aria-label={label} className={`rq-chart ${className}`}/>;
}

// Tendencia compacta con escala mínima (no exagera variaciones pequeñas) y línea de referencia del período anterior.
export function Sparkline({ series, width = 132, height = 34, reference = null, unit = '' }) {
  const values = series.map(point => point.value);
  const known = values.filter(value => value !== null && value !== undefined);
  if (known.length < 2) return <span className="rq-spark empty" style={{ height }}>—</span>;
  const pool = reference === null || reference === undefined ? known : [...known, reference];
  let min = Math.min(...pool), max = Math.max(...pool);
  const floor = unit === '%' ? 20 : Math.max(Math.abs(max) * 0.4, 1);
  if (max - min < floor) { const middle = (max + min) / 2; min = middle - floor / 2; max = middle + floor / 2; }
  if (unit === '%') { if (max > 100) { min -= max - 100; max = 100; } if (min < 0) { max -= min; min = 0; } }
  const spread = max - min || 1;
  const x = index => (index / (values.length - 1)) * (width - 6) + 3;
  const y = value => height - 4 - ((value - min) / spread) * (height - 8);
  let path = '', open = false;
  values.forEach((value, index) => {
    if (value === null || value === undefined) { open = false; return; }
    path += `${open ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`;
    open = true;
  });
  const last = values.findLastIndex(value => value !== null && value !== undefined);
  return <svg className="rq-spark" width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
    {reference !== null && reference !== undefined && <line x1="0" x2={width} y1={y(reference)} y2={y(reference)} className="rq-spark-ref"
      strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>}
    <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
    <circle cx={x(last)} cy={y(values[last])} r="3" fill="currentColor"/>
  </svg>;
}

export function Delta({ kpi }) {
  if (kpi.change === null || kpi.change === undefined) return <span className="rq-delta none"><Minus size={13}/> Sin base previa</span>;
  const up = kpi.change > 0;
  const Icon = Math.abs(kpi.change) < 0.05 ? Minus : up ? ArrowUpRight : ArrowDownRight;
  const word = { better: 'mejor', worse: 'peor', stable: 'estable' }[kpi.trend] || 'base baja';
  return <span className={`rq-delta ${kpi.trend || 'none'}`} title={`Período anterior: ${kpiValue(kpi, kpi.previous)} (base ${kpi.previous_base})`}>
    <Icon size={14} aria-hidden="true"/>{up ? '+' : '−'}{num(Math.abs(kpi.change), 1)} {kpi.change_unit} · {word}
  </span>;
}

export const GOAL_STATUS = {
  ahead: { label: 'Adelantado', tone: 'good' }, on_track: { label: 'En ritmo', tone: 'neutral' }, behind: { label: 'Atrasado', tone: 'bad' },
};
