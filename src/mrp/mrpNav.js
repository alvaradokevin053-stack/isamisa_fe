import {
  ArrowLeftRight, Calculator, ChartPie, ClipboardList, History, House, LayoutDashboard, PackageCheck, RefreshCw, Settings2, ShoppingCart, TrendingUp, Warehouse,
} from 'lucide-react';

// Submódulos del MRP. El orden de las áreas es el del trabajo diario.
export const HOME = { key: 'home', label: 'Inicio', icon: House };
export const AREAS = [
  { key: 'requirements', label: 'Requerimientos', items: [
    { key: 'requests', label: 'Bandeja de requerimientos', short: 'Requerimientos', icon: ClipboardList, description: 'Carga, registro y aprobación de RQ.' },
    { key: 'process', label: 'Bandeja de procesamiento', short: 'Procesamiento', icon: PackageCheck, description: 'Reserva de stock y órdenes enviadas al módulo RQ.' }] },
  { key: 'supply', label: 'Abastecimiento', items: [
    { key: 'stock', label: 'Gestión de existencias', short: 'Existencias', icon: Warehouse, description: 'Stock registrado, reservado y disponible, con kardex.' },
    { key: 'planning', label: 'Planificación de abastecimiento', short: 'Planificación', icon: Calculator, description: 'Qué falta de cada producto y qué conviene hacer.' },
    { key: 'purchases', label: 'Necesidades de compra', short: 'Compras', icon: ShoppingCart, description: 'Derivación a Compras, OC y recepciones.' },
    { key: 'transfers', label: 'Transferencias internas', short: 'Transferencias', icon: ArrowLeftRight, description: 'Mueve excedentes entre almacenes antes de comprar.' }] },
  { key: 'analysis', label: 'Análisis', items: [
    { key: 'dashboard', label: 'Tablero de indicadores', short: 'Tablero', icon: LayoutDashboard, description: 'Servicio, existencias y consumo, de lo general al producto.' },
    { key: 'abc', label: 'Clasificación ABC', short: 'ABC', icon: ChartPie, description: 'Productos según su valor de consumo.' },
    { key: 'rotation', label: 'Rotación y cobertura', short: 'Rotación', icon: RefreshCw, description: 'Cuánto rota y para cuántos días alcanza.' },
    { key: 'forecast', label: 'Pronóstico de demanda', short: 'Pronóstico', icon: TrendingUp, description: 'Proyección, precisión y simulación.' }] },
  { key: 'control', label: 'Control', items: [
    { key: 'log', label: 'Histórico y trazabilidad', short: 'Histórico', icon: History, description: 'Quién hizo qué, cuándo y por qué.' },
    { key: 'settings', label: 'Configuración', short: 'Configuración', icon: Settings2, description: 'Parámetros, políticas, alertas y permisos.' }] },
];
export const TABS = AREAS.flatMap(area => area.items.map(item => ({ ...item, area: area.key })));
