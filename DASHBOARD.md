# Dashboard 360°

El dashboard se abre desde **Dashboard 360°**. Está pensado para gerencia: primero responde si el inventario cumple la meta de exactitud, luego dónde está el problema y cuánto cuesta, y al final qué auditorías requieren seguimiento. La vista inicial consolida todos los almacenes de los últimos 12 meses.

## Estructura de la página

1. **Filtros.** Tres filtros prioritarios (periodo, ubicación y familia) y la moneda. Auditoría, auditor, estado, categoría, SKU y resultado quedan en **Más filtros**. Los gráficos también filtran: un clic en un mes, un almacén, una celda del mapa de calor o una familia aplica ese filtro a toda la página.
2. **Resumen ejecutivo.** ERI con su variación frente al cierre anterior, posición frente a la meta, resultado del conteo, alertas priorizadas y una lectura del periodo en lenguaje natural. **Calidad de datos** explica qué datos faltan o limitan el cálculo.
3. **Exactitud.** Evolución mensual del ERI (con el ERI inicial), ERI por almacén frente a su cierre anterior y mapa de calor mensual por almacén.
4. **Impacto económico.** Faltantes, excedentes, desviación neta y stock vigente; desviación valorizada por almacén y por familia; tabla de SKU que explican la desviación (Pareto con reincidencia).
5. **Seguimiento.** Auditorías en curso con su etapa y días sin avance, y la matriz de desempeño por ubicación (plegada por defecto) con el detalle de cada auditoría.

Cada gráfico se puede ver como tabla, descargar como PNG (con leyenda y contexto de filtros) o abrir en pantalla completa. **Exportar** genera un reporte PDF y un Excel con todas las hojas del dashboard; en Excel los porcentajes y montos se guardan como números, con la unidad en el encabezado.

## Fuentes y reglas de cálculo

- El ERI divide las líneas exactas entre las líneas contadas. El resumen usa la última auditoría con líneas de cada ubicación y la compara con su cierre anterior del mismo tipo. La evolución y el mapa de calor usan solo auditorías cerradas.
- El ERI inicial necesita el primer conteo registrado en la bitácora. Si falta para alguna línea contada, el dashboard lo indica en **Calidad de datos** en lugar de mostrar un valor parcial.
- Los montos se muestran en la moneda elegida (S/ o US$) sin conversión. El stock vigente proviene de la base activa de cada almacén o subalmacén en Data maestras.
- La meta (98 %), los umbrales de alerta (95 %) y crítico (90 %), y las reglas de reincidencia, alto valor y días sin avance se ajustan en **Reglas**. Se guardan en el navegador de cada usuario.

## Archivos principales

| Archivo | Contenido |
|---|---|
| `src/ManagementDashboard.jsx` | Carga de datos, filtros en cascada, distribución de la página y exportaciones. |
| `src/dashboardData.js` | Formatos, periodos, ubicaciones, reglas y agregación del histórico. |
| `src/dashboardModel.js` | `buildView`: arma el modelo que consumen todas las secciones. |
| `src/dashboardInsights.js` | Alertas, lectura del periodo, calidad de datos y lectura del mapa de calor. |
| `src/dashboardFilters.jsx` | Barra de filtros, popover de reglas y menú de exportación. |
| `src/dashboardSummary.jsx` | Resumen ejecutivo. |
| `src/dashboardCharts.jsx` | Tarjeta de gráfico (vista tabla, PNG, pantalla completa) y los gráficos ECharts. |
| `src/dashboardKpis.jsx`, `src/dashboardSku.jsx` | Indicadores económicos y tabla de SKU. |
| `src/dashboardFollowUp.jsx`, `src/dashboardMatrix.jsx` | Auditorías en curso, matriz y detalle de auditoría. |
| `src/dashboardTheme.js`, `src/dashboardUi.jsx` | Colores, estados y componentes pequeños compartidos. |
| `src/dashboardExport.js` | Reporte PDF y libros de Excel. |
| `src/dashboard.css` | Estilos del dashboard. La fuente Montserrat se sirve desde `public/fonts`. |

En el backend, `app/dashboard.py` implementa `GET /api/dashboard/management` y `tests/test_inventory_flow.py` cubre permisos, cálculo ponderado, filtros, monedas, concentración de desviaciones y última actividad de cada auditoría.
