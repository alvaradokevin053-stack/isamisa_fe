# Dashboard 360°

El dashboard se abre desde **Dashboard 360°**. Está pensado para gerencia: primero responde si el inventario cumple la meta de exactitud, luego dónde está el problema y cuánto cuesta, y al final qué auditorías requieren seguimiento. La vista inicial consolida todos los almacenes de los últimos 12 meses.

## Estructura de la página

1. **Filtros.** Una fila de desplegables: **Ubicación** (árbol General › almacén › ubicación con buscador, contadores por estado y el ERI de cada almacén; ordenado de peor a mejor), **Periodo** (atajos y rango personalizado), **Línea** (con buscador), moneda y **Más filtros** (auditoría, auditor, estado, categoría, SKU y resultado). Con una ubicación elegida, el selector consulta aparte la vista general para seguir mostrando el ERI de todos los almacenes. Los gráficos también filtran con un clic.
2. **Indicadores.** ERI (barra de 0 a 100 % con la meta, burbuja con el valor, línea punteada hasta la meta y el cierre anterior), resultado del conteo, avance, faltantes, excedentes, desviación neta y auditorías en curso. Al pasar el cursor (o enfocar con el teclado) cada tarjeta abre un panel con su desglose.
3. **Control por almacén.** Tabla con el total de la selección y cada almacén (o cada ubicación dentro del almacén elegido): ERI con barra de 0 a 100 %, variación, registros contados, faltantes, excedentes, neto, stock y estado. Se ordena por ERI, faltantes o neto. Una auditoría abierta con menos avance que el mínimo de **Reglas** se muestra «En curso» y no se califica.
4. **Exactitud.** Evolución mensual del ERI, ERI por almacén frente a su cierre anterior y mapa de calor mensual.
5. **Impacto económico.** Faltantes y excedentes por almacén y por línea en barras que empiezan en cero, con el neto a la derecha; tabla de SKU que explican la desviación (Pareto con reincidencia).
6. **Seguimiento.** Decisiones pendientes, auditorías en curso con su etapa y días sin avance, y la matriz de desempeño por ubicación.

Los porcentajes pequeños no se redondean a engaño: 0.52 % se muestra como 0.52 %, no como 1 %. Cada gráfico se puede ver como tabla, descargar como PNG o abrir en pantalla completa. **Exportar** genera un reporte PDF y un Excel con todas las hojas del dashboard.

## Fuentes y reglas de cálculo

- El ERI divide los registros exactos entre los registros contados. El resumen usa la última auditoría con registros de cada ubicación y la compara con su cierre anterior del mismo tipo. La evolución y el mapa de calor usan solo auditorías cerradas.
- El ERI inicial necesita el primer conteo registrado en la bitácora. Si falta para algún registro contado, el dashboard lo indica en **Calidad de datos** en lugar de mostrar un valor parcial.
- Los montos se muestran en la moneda elegida (S/ o US$) sin conversión. El stock vigente proviene de la base activa de cada almacén o subalmacén en Data maestras.
- La meta (98 %), los umbrales de alerta (95 %) y crítico (90 %), y las reglas de reincidencia, alto valor y días sin avance se ajustan en **Reglas**. Se guardan en el navegador de cada usuario.

## Archivos principales

| Archivo | Contenido |
|---|---|
| `src/ManagementDashboard.jsx` | Carga de datos, filtros en cascada, distribución de la página y exportaciones. |
| `src/dashboardData.js` | Formatos, periodos, ubicaciones, reglas y agregación del histórico. |
| `src/dashboardModel.js` | `buildView`: arma el modelo que consumen todas las secciones. |
| `src/dashboardInsights.js` | Alertas, lectura del periodo, calidad de datos y lectura del mapa de calor. |
| `src/dashboardScope.jsx` | Barra de filtros: selector de ubicación en árbol, periodo, línea y más filtros. |
| `src/dashboardFilters.jsx` | Piezas de filtro compartidas, popover de reglas y menú de exportación. |
| `src/dashboardControl.jsx` | Tabla de control por almacén y ubicación, y el árbol del selector de ubicación. |
| `src/dashboardOverview.jsx` | Indicadores con panel de detalle, reloj y decisiones pendientes. |
| `src/dashboardSummary.jsx` | Resumen ejecutivo. |
| `src/dashboardCharts.jsx` | Tarjeta de gráfico (vista tabla, PNG, pantalla completa) y los gráficos ECharts. |
| `src/dashboardKpis.jsx`, `src/dashboardSku.jsx` | Indicadores económicos y tabla de SKU. |
| `src/dashboardFollowUp.jsx`, `src/dashboardMatrix.jsx` | Auditorías en curso, matriz y detalle de auditoría. |
| `src/dashboardTheme.js`, `src/dashboardUi.jsx` | Colores, estados y componentes pequeños compartidos. |
| `src/dashboardExport.js` | Reporte PDF y libros de Excel. |
| `src/dashboard.css` | Estilos del dashboard. La fuente Montserrat se sirve desde `public/fonts`. |

En el backend, `app/dashboard.py` implementa `GET /api/dashboard/management` y `tests/test_inventory_flow.py` cubre permisos, cálculo ponderado, filtros, monedas, concentración de desviaciones y última actividad de cada auditoría.
